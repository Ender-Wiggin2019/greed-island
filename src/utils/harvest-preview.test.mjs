import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG_BY_ID } from "../domain/cards-catalog.ts";
import { createEmptyBookState, evaluateBookDeck } from "../book-engine.js";
import { buildBookSession } from "../adventure-actions.js";
import { buildHarvestPreview } from "../domain/harvest-preview.ts";
import { interactWithWidget } from "../domain/widgets-engine.ts";

const NOW = 1_750_000_000_000;
const MIN = 60_000;

function makeState(cardId, patch = {}) {
  const state = {
    ...createEmptyBookState(),
    schemaVersion: 6,
    deck: [cardId],
    widgets: {},
    vaults: {},
    ...patch,
  };
  state.widgets[cardId] = {
    cardId,
    charges: ["022", "009", "046"].includes(cardId) ? 1 : 0,
    accrualAt: NOW,
    custom: {},
    ...(patch.widgets?.[cardId] || {}),
  };
  state.vaults[cardId] = {
    banked: 1,
    stored: 0,
    anchor: NOW,
    packs: 0,
    ...(patch.vaults?.[cardId] || {}),
  };
  return state;
}

function preview(state, owned = state.deck) {
  return buildHarvestPreview({
    bookState: state,
    ownedCardIds: new Set(owned),
    catalogById: CARD_CATALOG_BY_ID,
    now: NOW,
  });
}

test("full storage quotes price the entire batch once, including earlier layouts and fractional work", () => {
  const cases = [
    // 16 × 1.3 = 20.8 per charge. Three collected together yield 62, not 63.
    ["022", ["048", "022"], { charges: 0 }, 62],
    ["022", ["022"], { charges: 0, accrualLedger: { version: 1, units: 1.5, coins: 48 } }, 72],
    // The stored stage remains at 28; later rungs use the current ladder, and
    // the half-completed next rung keeps its old double-rate provenance.
    ["006", ["006"], { charges: 1, accrualAt: NOW - 2 * MIN,
      custom: { stagedValue: { version: 1, units: 1, coins: 28, fraction: 0.5, weightedFraction: 1 } } }, 115],
    ["008", ["008"], { accrualAt: NOW - 2 * MIN, custom: { fishCount: 4,
      stagedValue: { version: 1, units: 2, coins: 28, fraction: 0.5, weightedFraction: 7 } } }, 175],
  ];
  for (const [id, deck, patch, expected] of cases) {
    const state = makeState(id, { deck, widgets: { [id]: patch } });
    const tag = deck.join(" ");
    const before = structuredClone(state);
    const vault = preview(state).vaults.find((item) => item.cardId === id);
    assert.equal(vault.maxAmount, expected, tag);
    if (id === "022") {
      const collection = Object.fromEntries(deck.map((key) => [key + "|normal", 1]));
      const session = buildBookSession({ bookState: state, collection, catalogById: CARD_CATALOG_BY_ID, now: NOW });
      assert.equal(session.pocket.maxCoins, expected, tag);
    }
    assert.deepEqual(state, before, tag);
    const later = { now: NOW + 180 * MIN, basePages: 3, ownedCardIds: new Set(deck), random: () => 0.99 };
    const full = buildHarvestPreview({ bookState: state, ...later, catalogById: CARD_CATALOG_BY_ID });
    const atCap = full.vaults.find((item) => item.cardId === id);
    assert.equal(atCap.maxAmount, expected, tag);
    assert.equal(atCap.amount, expected, tag);
    const receipt = interactWithWidget(state, { cardId: id, action: id === "008" ? "pond_harvest" : "primary" }, later);
    assert.equal(receipt.coinsDelta, expected, tag);
  }
});

test("v6 compatibility preview uses the live quote for all five migrated producers", () => {
  const cases = [
    ["022", 16],
    ["006", 9],
    ["008", 14],
    ["009", 50],
    ["046", 24],
  ];
  for (const [cardId, expected] of cases) {
    const patch = cardId === "006"
      ? { widgets: { [cardId]: { accrualAt: NOW - 7 * MIN } } }
      : cardId === "008"
        ? { widgets: { [cardId]: { custom: { fishCount: 4 } } } }
        : {};
    const state = makeState(cardId, patch);
    const before = structuredClone(state);
    const view = preview(state);
    const vault = view.vaults.find((item) => item.cardId === cardId);
    assert.equal(vault?.amount, expected, cardId);
    assert.equal(view.harvestPreview.expectedCoins, expected, cardId);
    assert.equal(view.harvestReady, true, cardId);
    const session = buildBookSession({
      bookState: state,
      collection: { [`${cardId}|normal`]: 1 },
      catalogById: CARD_CATALOG_BY_ID,
      now: NOW,
    });
    assert.equal(session.bookEval.harvestPreview.expectedCoins, expected, `${cardId} bookEval`);
    assert.equal(session.adventure.harvestPreview.expectedCoins, expected, `${cardId} adventure`);
    assert.deepEqual(state, before, `${cardId} preview must be read-only`);
  }
});

test("tutorial 022 and old schemas keep the legacy +10 source", () => {
  const tutorial = makeState("022", { tutorial: { step: "harvest" } });
  const tutorialView = preview(tutorial);
  assert.equal(tutorialView.vaults.find((item) => item.cardId === "022")?.amount, 10);
  assert.equal(tutorialView.harvestPreview.expectedCoins, 10);

  const session = buildBookSession({
    bookState: tutorial,
    collection: { "022|normal": 1 },
    catalogById: CARD_CATALOG_BY_ID,
    now: NOW,
  });
  assert.equal(session.pocket.claimableCoins, 10);
  assert.equal(session.bookEval.harvestPreview.expectedCoins, 10);
  assert.equal(session.adventure.harvestPreview.expectedCoins, 10);

  const legacy = makeState("022", { schemaVersion: 5 });
  const legacyView = preview(legacy);
  assert.deepEqual(legacyView.modernCardIds, []);
  assert.equal(legacyView.harvestPreview.expectedCoins, 10);
});

test("modern-only and mixed legacy sources stay claimable without double combo", () => {
  const modernOnly = makeState("022");
  delete modernOnly.vaults["022"];
  const modernView = preview(modernOnly);
  assert.equal(modernView.vaults.find((item) => item.cardId === "022")?.amount, 16);
  assert.equal(modernView.harvestReady, true);

  const mixed = {
    ...createEmptyBookState(),
    schemaVersion: 6,
    deck: ["022", "089"],
    widgets: { "022": { cardId: "022", charges: 1, accrualAt: NOW, custom: {} } },
    vaults: {
      "022": { banked: 1, stored: 0, anchor: NOW, packs: 0 },
      "089": { banked: 0, stored: 20, anchor: NOW, packs: 0 },
    },
  };
  const mixedView = preview(mixed, ["022", "089"]);
  const legacyOnlyState = structuredClone(mixed);
  legacyOnlyState.vaults["022"].banked = 0;
  const legacyOnly = evaluateBookDeck({
    bookState: legacyOnlyState,
    ownedCardIds: new Set(["022", "089"]),
    catalogById: CARD_CATALOG_BY_ID,
    now: NOW,
  });
  assert.equal(mixedView.vaults.find((item) => item.cardId === "022")?.amount, 16);
  assert.equal(mixedView.vaults.find((item) => item.cardId === "089")?.amount, 20);
  assert.equal(mixedView.harvestPreview.expectedCoins, 16 + legacyOnly.harvestPreview.expectedCoins);
});

test("fish seed, partial charge and forced double remain deterministic", () => {
  const partial = makeState("022", { widgets: { "022": { charges: 0, accrualAt: NOW - 150_000 } } });
  const partialView = preview(partial);
  const partialVault = partialView.vaults.find((item) => item.cardId === "022");
  assert.equal(partialVault?.amount, 0);
  assert.equal(partialVault?.ready, false);
  assert.equal(partialView.harvestReady, false);

  const pondSeed = makeState("008", { widgets: { "008": { accrualAt: NOW, custom: { fishCount: 2 } } } });
  const pondView = preview(pondSeed);
  assert.equal(pondView.vaults.find((item) => item.cardId === "008")?.amount, 0);
  assert.equal(pondView.harvestReady, false);

  const vigor = makeState("022", {
    widgets: { "022": { charges: 1, accrualAt: NOW } },
    activeOverlays: [{
      id: "vigor-preview",
      cardId: "068",
      kind: "vigor_double_trigger",
      label: "精力爆发",
      detail: "双倍触发",
      accent: "coral",
      expiresAt: NOW + 600_000,
      value: 1,
    }],
  });
  const vigorView = preview(vigor);
  assert.equal(vigorView.vaults.find((item) => item.cardId === "022")?.amount, 32);
  assert.equal(vigorView.harvestPreview.expectedCoins, 32);
});
