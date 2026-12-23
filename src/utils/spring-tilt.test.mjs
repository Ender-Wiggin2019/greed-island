import assert from "node:assert/strict";
import test from "node:test";
import { idleLight, LEAN_SHIMMER_MS } from "./useSpringTilt.js";

const card = { autoShimmer: true, baseOpacity: 0.7, shimmerUntil: 1000 + LEAN_SHIMMER_MS };

test("a phone card greets once and then rests; full effects keep shimmering", () => {
  const lean = { ...card, lean: true };
  assert.ok(idleLight(lean, 1000), "greets when it opens");
  assert.ok(idleLight(lean, 1000 + LEAN_SHIMMER_MS - 1));
  assert.equal(idleLight(lean, 1000 + LEAN_SHIMMER_MS), null, "then the frame loop can sleep");
  assert.ok(idleLight({ ...card, lean: false }, 60_000));
  assert.equal(idleLight({ lean: true }, 0), null);
});

test("a stage card and a pack never rest, whatever the tier", () => {
  assert.ok(idleLight({ showcase: true, lean: true }, 60_000));
  assert.ok(idleLight({ idleWobble: true, lean: true }, 60_000));
});

test("the greeting barely turns the card and never dims its foil", () => {
  for (let now = 0; now < 9000; now += 250) {
    const light = idleLight({ ...card, lean: false }, now);
    assert.equal(light.tilt, 0.1);
    assert.ok(light.opacity >= card.baseOpacity);
    assert.ok(light.x >= 16 && light.x <= 84 && light.y >= 26 && light.y <= 74);
  }
});
