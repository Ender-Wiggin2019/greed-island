import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { setImmediate as settle } from "node:timers/promises";
import { playStereoMotion } from "../stereo-motion/player.js";
import { getParallaxCardAsset, getParallaxRaritySpec } from "./parallax-cards.ts";
import { hasStereoUnlock, REGISTERED_STEREO_CARD_IDS, stereoProgress } from "./stereo-collection.js";
import { STEREO_ACTIONS, stereoAction, stereoBadge, stereoFinishName } from "./stereo-motion.js";

test("animated finishes share their existing stereo ID, tier and progress", () => {
  const ids = Object.keys(STEREO_ACTIONS);
  assert.deepEqual(ids.sort(), [...REGISTERED_STEREO_CARD_IDS].sort());
  for (const id of ids) {
    const asset = getParallaxCardAsset(id);
    assert.ok(asset && hasStereoUnlock([id], id));
    const spec = getParallaxRaritySpec(asset.rarity);
    assert.match(spec.code, /^(?:SS?|[ABD]|限定)★$/);
    assert.equal(stereoBadge(id, spec), spec.code + " 立体动画全幅");
    assert.equal(stereoProgress([id, id]).current, 1);
  }
  assert.equal(stereoProgress([...REGISTERED_STEREO_CARD_IDS, ...ids]).total, REGISTERED_STEREO_CARD_IDS.length);
  assert.equal(stereoFinishName("unregistered"), "立体全幅");
  assert.equal(stereoAction("toString"), null);
});

test("every stereo card has its own scene in the lazy-loaded art bundle", async () => {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../stereo-motion/paint.js", import.meta.url))],
    bundle: true,
    platform: "browser",
    loader: { ".svg": "text" },
    format: "iife",
    globalName: "motion",
    write: false,
  });
  const scenes = runInNewContext(bundle.outputFiles[0].text + "\nmotion.scenes;", { Path2D: class {} });
  assert.deepEqual(Object.keys(scenes).sort(), [...REGISTERED_STEREO_CARD_IDS].sort());
  assert.equal(new Set(Object.values(scenes)).size, REGISTERED_STEREO_CARD_IDS.length);
  for (const scene of Object.values(scenes)) assert.equal(typeof scene, "function");
});

function stage(t) {
  const root = Object.assign(new EventTarget(), {
    dataset: {},
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 250, height: 360 }),
  });
  const media = Object.assign(new EventTarget(), { matches: false });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const pending = new Map();
  let sequence = 0;
  const globals = {
    document: doc,
    window: { matchMedia: () => media },
    requestAnimationFrame: fn => (pending.set(++sequence, fn), sequence),
    cancelAnimationFrame: id => pending.delete(id),
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
  function tick(now) {
    for (const [id, fn] of [...pending]) {
      pending.delete(id);
      fn(now);
    }
  }
  function send(type, values) {
    root.dispatchEvent(Object.assign(new Event(type), {
      button: 0, isPrimary: true, pointerId: 1, pointerType: "touch", clientX: 60, clientY: 80, ...values,
    }));
  }
  return { root, doc, media, pending, tick, send };
}

test("an offscreen or reduced-motion print never starts the renderer, and hiding the page stops it", async t => {
  const { root, media, doc, pending, tick } = stage(t);
  let loads = 0;
  media.matches = true;
  const dispose = playStereoMotion(root, "008", false, async () => {
    loads++;
    return { createPainter: () => () => {} };
  });
  await settle();
  assert.equal(loads, 0);
  doc.hidden = true;
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  assert.equal(loads, 0);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  await settle();
  tick(10);
  assert.equal(root.dataset.liveArt, "008");
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(pending.size, 0);
  assert.equal(root.dataset.liveArt, undefined);
  dispose();
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(pending.size, 0);
  assert.equal(loads, 1);
});

test("taps and keyboard activate details, while a drag and an opening do not", async t => {
  const { root, send, tick } = stage(t);
  let sample;
  for (const interactive of [false, true]) {
    const dispose = playStereoMotion(root, "081", interactive, async () => ({
      createPainter: () => state => { sample = { ...state }; },
    }));
    await settle();
    send("pointerdown");
    send("pointerup", { clientX: 130 });
    tick(1);
    assert.ok(sample.burst > 1);
    send("pointerdown");
    send("pointerup");
    tick(51);
    assert.equal(sample.burst < 1, interactive);
    if (interactive) {
      assert.deepEqual([Math.round(sample.u), Math.round(sample.v)], [50, 60]);
      send("keydown", { key: "Enter" });
      tick(101);
      assert.deepEqual([sample.u, sample.v], [125, 180]);
    }
    dispose();
  }
});

test("either comparison surface steers the same scene and a returning drag never fires a tap", async t => {
  const { root, tick, pending } = stage(t);
  const reference = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 100, top: 40, width: 500, height: 720 }),
  });
  const point = (type, clientX) => reference.dispatchEvent(Object.assign(new Event(type), {
    button: 0, isPrimary: true, pointerId: 4, pointerType: "touch", clientX, clientY: 400,
  }));
  let sample;
  const dispose = playStereoMotion(root, "008", true, async () => ({
    createPainter: () => state => { sample = { ...state }; },
  }), undefined, reference);
  await settle();
  tick(1);
  point("pointerdown", 225);
  point("pointermove", 300);
  tick(101);
  tick(201);
  assert.ok(sample.t > 0 && sample.t < 0.13, "idle animation eases down while dragging");
  assert.ok(sample.burst > 99.19, "tap clock still advances at normal speed");
  point("pointermove", 225);
  point("pointerup", 225);
  tick(301);
  assert.ok(sample.burst > 99);
  point("pointerdown", 225);
  point("pointerup", 225);
  tick(401);
  assert.equal(sample.burst, 0.1);
  assert.deepEqual([sample.u, sample.v, sample.over], [62.5, 180, false]);
  dispose();
  assert.equal(pending.size, 0);
});

test("failed painting or unmount during a decode leaves the original stereo print intact", async t => {
  const { root, tick, pending } = stage(t);
  const broken = playStereoMotion(root, "012", true, async () => ({
    createPainter: () => () => { throw new Error("Canvas unavailable"); },
  }));
  await settle();
  tick(1);
  assert.equal(root.dataset.liveArt, undefined);
  assert.equal(pending.size, 0);
  broken();
  let finish;
  const dispose = playStereoMotion(root, "012", true, async () => ({
    createPainter: () => new Promise(resolve => { finish = resolve; }),
  }));
  await settle();
  dispose();
  finish(() => {});
  await settle();
  assert.equal(pending.size, 0);
});
