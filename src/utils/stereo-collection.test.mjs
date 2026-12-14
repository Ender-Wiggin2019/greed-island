import assert from "node:assert/strict";
import test from "node:test";
import {
  PARALLAX_CARD_ASSETS,
} from "./parallax-cards.ts";
import {
  REGISTERED_STEREO_CARD_IDS,
  hasStereoUnlock,
  isRegisteredStereoCard,
  stereoProgress,
} from "./stereo-collection.js";

test("the official stereo set follows every registered parallax asset", () => {
  assert.deepEqual(
    REGISTERED_STEREO_CARD_IDS,
    PARALLAX_CARD_ASSETS.map(({ cardId }) => cardId),
  );
  assert.equal(new Set(REGISTERED_STEREO_CARD_IDS).size, REGISTERED_STEREO_CARD_IDS.length);
});

test("stereo progress is durable, distinct, and ignores unregistered IDs", () => {
  const first = REGISTERED_STEREO_CARD_IDS[0];
  const second = REGISTERED_STEREO_CARD_IDS[1];
  const progress = stereoProgress(new Set([first, first, second, "not-registered"]));
  assert.deepEqual(progress, { current: 2, total: REGISTERED_STEREO_CARD_IDS.length });
  assert.equal(hasStereoUnlock(new Set([first]), first), true);
  assert.equal(hasStereoUnlock(new Set([first]), "not-registered"), false);
  assert.equal(isRegisteredStereoCard("not-registered"), false);
});
