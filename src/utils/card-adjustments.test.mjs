import test from "node:test";
import assert from "node:assert/strict";
import {
  CARD_ADJUSTMENT_RELEASES,
  getOwnedCardAdjustments,
  normalizeCardAdjustments,
} from "../card-adjustments.js";

test("the approved card rows keep the concrete before and after values", () => {
  const byId = new Map(CARD_ADJUSTMENT_RELEASES.map((release) => [release.id, release]));

  assert.deepEqual(byId.get("2026-12-25-card-263").values.after, {
    journeySupply: 8,
    healing: 25,
  });
  assert.deepEqual(byId.get("2026-12-14-card-263").values.after, {
    journeySupply: 6,
    healing: 25,
  });
  assert.deepEqual(byId.get("2026-12-14-card-076").values.after, {
    claim: 30,
    journeyGain: 18,
    claimAddsJourneyGain: false,
  });
  assert.deepEqual(byId.get("2026-12-14-card-066").values.after, {
    bottles: 1,
    pagesPerBottle: 1,
    permanent: true,
    uniqueTarget: true,
    maxPagesPerSave: 3,
  });
  assert.equal(byId.get("2026-12-14-card-074").values.after.friendCountMax, 8);
  assert.deepEqual(byId.get("2026-12-14-card-077").values.after, {
    paidPackOnly: true,
    rarePackVoucherMaxWithAlt: 1,
  });
  assert.equal(byId.get("2026-12-14-card-056").values.after.finalPayoutMax, 90);
  assert.deepEqual(byId.get("2026-12-14-card-081").values.after, {
    globalCoinAuraMaxPercent: 100,
    gemPreserved: true,
  });
});

test("system rows expose the approved global limits and stay out of owner notices", () => {
  const byId = new Map(CARD_ADJUSTMENT_RELEASES.map((release) => [release.id, release]));

  assert.deepEqual(byId.get("2026-12-14-system-deck").values.after, {
    deckMax: 48,
    pageMax: 14,
  });
  assert.deepEqual(byId.get("2026-12-14-system-gauge").values.after.thresholds, [100, 130, 170, 220]);
  assert.deepEqual(byId.get("2026-12-14-system-packs").values.after.thresholds, [350, 700]);
  assert.deepEqual(byId.get("2026-12-14-system-full-art").values.after, {
    guaranteesUndiscoveredAlt: true,
    normalOwnedCanDraw: true,
    completionKeepsCoinsAndTickets: true,
  });
  assert.deepEqual(byId.get("2026-12-14-system-growth").values.after, {
    fullArtXp: 3,
    normalDuplicateRule: "unchanged",
    level4: 8,
    level5: 18,
    existingLevelsPreserved: true,
  });

  const owned = getOwnedCardAdjustments(CARD_ADJUSTMENT_RELEASES, new Set(["263", "081"]));
  assert.deepEqual(owned.map((release) => release.id), [
    "2026-12-14-card-263",
    "2026-12-14-card-081",
  ]);
  assert.ok(owned.every((release) => release.kind === "card"));
  assert.deepEqual(owned[0].changes.map((change) => change.cardId), ["263"]);
});

test("owner filtering normalizes id types and excludes historical-only rows", () => {
  const releases = [
    { id: "current", kind: "card", cardIds: ["263"], popupEligible: true, changes: [{ cardId: "263" }] },
    { id: "legacy", kind: "card", cardIds: ["263"], popupEligible: false, changes: [{ cardId: "263" }] },
    { id: "historical", kind: "card", cardIds: ["263"], historicalOnly: true, changes: [{ cardId: "263" }] },
    { id: "system", kind: "system", cardIds: [], changes: [{ before: "x", after: "y" }] },
    { id: "singular", kind: "card", cardId: 81, popupEligible: true, changes: [{ cardId: 81 }] },
  ];

  assert.deepEqual(getOwnedCardAdjustments(releases, [263, "081"]).map((r) => r.id), [
    "current",
    "singular",
  ]);
  assert.deepEqual(getOwnedCardAdjustments(releases, "263").map((r) => r.id), ["current"]);
  assert.deepEqual(getOwnedCardAdjustments(releases, null), []);
});

test("normalization leaves the source array untouched and returns string card ids", () => {
  const source = [{ id: "r", kind: "card", cardId: 263 }];
  const normalized = normalizeCardAdjustments(source);

  assert.deepEqual(normalized, [{
    id: "r",
    kind: "card",
    cardId: 263,
    cardIds: ["263"],
    changes: [{ cardId: "263", before: "", after: "", values: undefined }],
  }]);
  assert.deepEqual(source, [{ id: "r", kind: "card", cardId: 263 }]);
});
