import test from "node:test";
import assert from "node:assert/strict";
import { chooseOpeningArtSize, getOpeningArtSize, prefersLightRendering } from "./opening-render.js";

const receipt = count => ({ pack: { id: "spell" }, cards: Array.from({ length: count }, (_, i) => ({ id: String(i) })) });

test("small fans use one eager thumb per art only when peak scale and export fit", () => {
  assert.equal(chooseOpeningArtSize(receipt(3), 360, 3), "thumb");
  assert.equal(chooseOpeningArtSize({ ...receipt(10), pack: { id: "trade_ten" } }, 390, 3), "thumb");
  for (const count of [1, 2, 4]) assert.equal(chooseOpeningArtSize(receipt(count), 360, 2), "display");
  for (const [w, d] of [[1200,1],[420,3],[360,4],[360,undefined]]) {
    assert.equal(chooseOpeningArtSize(receipt(3), w, d), "display");
  }
  const spill = receipt(3);
  spill.cards[2].extra = true;
  assert.equal(chooseOpeningArtSize(spill, 360, 3), "display");
  assert.equal(chooseOpeningArtSize({ ...receipt(3), pack:{id:"stereo_art"} }, 360, 3), "display");
});

test("the preloader and the same receipt's reveal agree across rotation", (t) => {
  const prior = globalThis.window;
  t.after(() => { if (prior === undefined) delete globalThis.window; else globalThis.window = prior; });
  globalThis.window = { innerWidth: 360, devicePixelRatio: 3 };
  const draw = receipt(3);
  assert.equal(getOpeningArtSize(draw), "thumb");
  globalThis.window.innerWidth = 800;
  assert.equal(getOpeningArtSize({...draw, stageKey: "confirmed"}), "thumb");
  assert.equal(getOpeningArtSize(receipt(3)), "display");
});

test("optional device signals work independently and do not require Chromium", () => {
  assert.equal(prefersLightRendering({}, {}), false);
  assert.equal(prefersLightRendering({}, {deviceMemory: 4}), true);
  assert.equal(prefersLightRendering({}, {hardwareConcurrency: 4}), true);
  assert.equal(prefersLightRendering({}, {connection: {saveData:true}}), true);
  assert.equal(prefersLightRendering({matchMedia: () => ({matches:true})}, {}), true);
});
