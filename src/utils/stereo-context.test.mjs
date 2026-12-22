import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { playStereoMotion } from "../stereo-motion/player.js";

function stage(t) {
  const canvases = ["far", "mid", "near"].map(() => Object.assign(new EventTarget(), { width: 448, height: 645 }));
  const root = Object.assign(new EventTarget(), {
    dataset: {}, clientWidth: 150, querySelectorAll: () => canvases,
  });
  const pending = new Map();
  let sequence = 0;
  const globals = {
    document: Object.assign(new EventTarget(), { hidden: false }),
    window: { matchMedia: () => Object.assign(new EventTarget(), { matches: false }) },
    requestAnimationFrame: (fn) => (pending.set(++sequence, fn), sequence),
    cancelAnimationFrame: (id) => pending.delete(id),
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => (original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]));
  }
  const tick = (now) => {
    for (const [id, fn] of [...pending]) {
      pending.delete(id);
      fn(now);
    }
  };
  return { root, canvases, pending, tick };
}

test("a dropped canvas hands the card back to its still print", async (t) => {
  const { root, canvases, pending, tick } = stage(t);
  let lost = 0;
  let live;
  playStereoMotion(root, "017", false, async () => ({ createPainter: () => () => {} }), (on) => { live = on; }, undefined, {
    onContextLost: () => { lost += 1; },
  });
  await settle();
  tick(16);
  assert.equal(root.dataset.liveArt, "017");
  assert.equal(live, true);
  canvases[1].dispatchEvent(new Event("contextlost"));
  assert.equal(root.dataset.liveArt, undefined, "the original <img> planes show again");
  assert.equal(live, false);
  assert.equal(pending.size, 0, "nothing repaints at the wrong scale");
  assert.ok(canvases.every((canvas) => canvas.width === 0));
  canvases[2].dispatchEvent(new Event("contextlost"));
  assert.equal(lost, 1);
});

test("the moving art reports its frame gaps in bounded windows", async (t) => {
  const { root, tick } = stage(t);
  const windows = [];
  const dispose = playStereoMotion(root, "017", false, async () => ({ createPainter: () => () => {} }), undefined, undefined, {
    onFrames: (gaps) => windows.push(gaps),
  });
  await settle();
  for (let i = 1; i <= 100; i += 1) tick(i * 16);
  assert.equal(windows.length, 1);
  assert.equal(windows[0].length, 90);
  assert.ok(windows[0].every((gap) => gap === 16));
  for (let i = 1; i <= 12; i += 1) tick(1600 + i * 150);
  assert.equal(windows.length, 2, "a slow device reports after about 1.5 s, not after 90 frames");
  dispose();
});
