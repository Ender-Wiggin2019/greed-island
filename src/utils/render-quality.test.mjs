import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AUTO_MEMORY_MS, createRenderQuality, deviceRenderQuality, judgeFrames } from "./render-quality.js";

const frames = (gap, ms = 1200) => Array.from({ length: Math.round(ms / gap) }, () => gap);

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), data };
}

test("phones and constrained devices never start at full effects", () => {
  const view = (innerWidth, innerHeight, coarse = false) => ({
    innerWidth, innerHeight, matchMedia: (query) => ({ matches: coarse && query.includes("coarse") }),
  });
  const strong = { deviceMemory: 8, hardwareConcurrency: 8 };
  assert.equal(deviceRenderQuality(view(1440, 900), strong), "high");
  assert.equal(deviceRenderQuality(view(1440, 560), strong), "high", "a short desktop window is not a phone");
  assert.equal(deviceRenderQuality(view(360, 800, true), strong), "balanced");
  assert.equal(deviceRenderQuality(view(800, 360, true), strong), "balanced", "a phone held sideways");
  assert.equal(deviceRenderQuality(view(1440, 900), { ...strong, deviceMemory: 4 }), "balanced");
  assert.equal(deviceRenderQuality(view(360, 800, true), { ...strong, deviceMemory: 2 }), "low");
  // Safari reports no memory at all; two cores alone must not flatten it.
  assert.equal(deviceRenderQuality(view(390, 844, true), { hardwareConcurrency: 2 }), "balanced");
  assert.equal(deviceRenderQuality({ innerWidth: 0, screen: { width: 360, height: 800 } }, strong), "balanced");
  assert.equal(deviceRenderQuality(undefined, undefined), "high");
});

test("jank is judged by time spent in long frames", () => {
  assert.equal(judgeFrames(frames(16.7)).verdict, "ok");
  assert.equal(judgeFrames(frames(33.3)).verdict, "ok", "a 30 fps battery saver is steady");
  assert.equal(judgeFrames([...frames(16.7, 1000), 90]).verdict, "ok", "one hitch");
  assert.equal(judgeFrames([...frames(16.7, 400), 350, 420]).verdict, "ok", "two decode stalls");
  assert.equal(judgeFrames([...frames(16.7, 600), ...frames(80, 640)]).verdict, "poor");
  assert.equal(judgeFrames([...frames(16.7, 500), ...frames(180, 720)]).verdict, "bad");
  assert.equal(judgeFrames(frames(16.7, 200)).verdict, "unknown");
  assert.equal(judgeFrames([...frames(16.7), 9000]).verdict, "ok", "the page was suspended");
  assert.equal(judgeFrames(null).verdict, "unknown");
});

test("auto steps down after repeated slow flips, once per tier, and remembers it", () => {
  const storage = memoryStorage();
  let clock = 1000;
  const options = { storage, device: () => "balanced", now: () => clock };
  const quality = createRenderQuality(options);
  let notified = 0;
  quality.subscribe(() => { notified += 1; });
  quality.reportFrames(frames(80), "opening");
  assert.equal(quality.get(), "balanced", "one slow flip is not enough");
  quality.reportFrames(frames(16.7), "opening");
  quality.reportFrames(frames(80), "opening");
  assert.equal(quality.get(), "balanced", "a smooth flip in between forgives it");
  quality.reportFrames(frames(16.7), "stereo");
  quality.reportFrames(frames(80), "opening");
  assert.equal(quality.get(), "low", "smooth idle art does not excuse slow flips");
  assert.equal(notified, 1);
  assert.equal(quality.status().lowered.reason, "opening");
  assert.equal(quality.status().lowered.p95, 80);
  quality.reportFrames(frames(300), "opening");
  assert.equal(quality.get(), "low");
  assert.equal(createRenderQuality(options).get(), "low", "the next visit starts there");
  clock += AUTO_MEMORY_MS;
  assert.equal(createRenderQuality(options).get(), "balanced", "and tries again after a month");
});

test("a very slow flip steps down at once, one tier at a time", () => {
  const quality = createRenderQuality({ storage: null, device: () => "high" });
  quality.reportFrames(frames(200), "opening", "high");
  assert.equal(quality.get(), "balanced");
  quality.reportFrames(frames(200), "opening", "high");
  assert.equal(quality.get(), "balanced", "the old tier says nothing about the new one");
  quality.reportFrames(frames(200), "opening", "balanced");
  assert.equal(quality.get(), "low");
});

test("lost canvases lower the tier; a single WebGL loss does not", () => {
  const quality = createRenderQuality({ storage: null, device: () => "high" });
  quality.reportContextLost("webgl");
  assert.equal(quality.get(), "high");
  quality.reportContextLost("webgl");
  assert.equal(quality.get(), "balanced");
  quality.reportContextLost("stereo");
  assert.equal(quality.get(), "low");
  assert.equal(quality.status().lowered.reason, "stereo-lost");
});

test("the player's choice wins, persists, and 自动 starts afresh", () => {
  const storage = memoryStorage();
  const options = { storage, device: () => "balanced" };
  const quality = createRenderQuality(options);
  quality.setPreference("high");
  assert.equal(quality.get(), "high");
  quality.reportFrames(frames(300), "opening");
  quality.reportContextLost("stereo");
  assert.equal(quality.get(), "high", "a manual tier is never overridden");
  assert.equal(createRenderQuality(options).get(), "high");
  quality.setPreference("auto");
  quality.reportFrames(frames(300), "opening");
  assert.equal(quality.get(), "low");
  quality.setPreference("low");
  quality.setPreference("auto");
  assert.equal(quality.get(), "balanced");
  assert.equal(quality.status().lowered, null);
  quality.setPreference("nonsense");
  assert.equal(quality.getPreference(), "auto");
});

test("damaged or blocked storage falls back to auto", () => {
  const key = "greed-island:render-quality:v2";
  for (const saved of ["{", "null", "[]", '"high"', '{"preference":"ultra","lowered":{"to":"none"}}']) {
    const quality = createRenderQuality({ storage: memoryStorage({ [key]: saved }), device: () => "balanced" });
    assert.equal(quality.getPreference(), "auto", saved);
    assert.equal(quality.get(), "balanced", saved);
  }
  const blocked = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  const quality = createRenderQuality({ storage: blocked, device: () => "high" });
  quality.setPreference("low");
  assert.equal(quality.get(), "low");
});

// Chromium below 108 (still common as Huawei and Xiaomi system browsers)
// drops a declaration with an unknown unit. The fan then falls back to its
// multi-card width and one card covers the whole screen, cut off by the stage.
test("every dvh size keeps a vh fallback in front of it", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const missing = [];
  let checked = 0;
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (!String(file).endsWith(".css")) continue;
    const css = fs.readFileSync(path.join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of css.matchAll(/([\w-]+)\s*:\s*([^;{}]*\d[dsl]v[hw]\b[^;{}]*)/g)) {
      const [, property, value] = match;
      checked += 1;
      const fallback = `${property}:${value.replace(/(\d)[dsl](v[hw])\b/g, "$1$2")};`;
      const flat = (text) => text.replace(/\s+/g, "");
      if (!flat(css.slice(0, match.index)).endsWith(flat(fallback))) missing.push(`${file} ${property}: ${value.trim()}`);
    }
  }
  assert.ok(checked > 50);
  assert.deepEqual(missing, []);
});
