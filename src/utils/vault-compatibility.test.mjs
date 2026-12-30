import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { applyAdventureAction, buildBookSession, prepareBookState } from "../adventure-actions.js";

const CATALOG = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const catalogById = new Map(CATALOG.map((card) => [card.id, card]));
const NOW = 1_800_000_000_000;
const MIN = 60_000;

function owns(...ids) {
  return Object.fromEntries(ids.map((id) => [`${id}|normal`, 1]));
}

function book(collection, overrides = {}) {
  return prepareBookState({
    bookVersion: 2,
    rulesVersion: 4,
    schemaVersion: 6,
    deck: [],
    cardAffixes: {},
    unlockedPacks: ["relic"],
    freePacks: {},
    tutorial: { step: "done" },
    ...overrides,
  }, { collection, catalogById, now: NOW }).bookState;
}

function ctx(bookState, collection, now = NOW) {
  return { bookState, collection, catalogById, coins: 0, luck: 0, now, random: () => 0.99 };
}

test("legacy aliases claim 022 accrualLedger once without paying the old vault mirror", () => {
  const collection = owns("022");
  const state = book(collection, {
    deck: ["022"],
    vaults: { "022": { anchor: NOW, banked: 2, stored: 0 } },
    widgets: {
      "022": {
        cardId: "022",
        charges: 0,
        accrualAt: NOW,
        accrualLedger: { version: 1, units: 2.5, coins: 40 },
      },
    },
  });

  const first = applyAdventureAction("vaults/claim", {}, ctx(state, collection));
  assert.equal(first.coinDelta, 32, "only the modern ledger value is paid");
  assert.equal(first.response.claimedCharges, 2, "legacy charge count reports consumed whole units");
  assert.match(first.response.text, /领取.*2 份产出/);
  assert.deepEqual(first.response.harvest.vaults.map((v) => v.cardId), ["022"]);
  assert.deepEqual(state.widgets["022"].accrualLedger, { version: 1, units: 0.5, coins: 8 });
  assert.equal(state.vaults["022"].banked, 0, "the old mirror cannot pay the same units");

  const second = applyAdventureAction("pocket/claim", {}, ctx(state, collection));
  assert.equal(second.coinDelta, 0, "the fractional remainder is not rounded into a second payout");
  assert.equal(second.response.claimed, false);
  assert.deepEqual(state.widgets["022"].accrualLedger, { version: 1, units: 0.5, coins: 8 });
});

test("022 without a modern widget value retains old vault behavior", () => {
  const collection = owns("022");
  const state = book(collection, {
    deck: ["022"],
    vaults: { "022": { anchor: NOW, banked: 2, stored: 0 } },
  });

  const result = applyAdventureAction("vaults/claim", {}, ctx(state, collection));
  assert.equal(result.coinDelta, 20);
  assert.deepEqual(result.response.harvest.vaults, [{ cardId: "022", name: "四次元腹袋", amount: 20 }]);
});

test("legacy aliases settle 006 stagedValue instead of old wine units", () => {
  const collection = owns("006");
  const state = book(collection, {
    deck: ["006"],
    vaults: { "006": { anchor: NOW, banked: 6, stored: 0 } },
    widgets: {
      "006": {
        cardId: "006",
        charges: 6,
        accrualAt: NOW,
        custom: { stagedValue: { version: 1, units: 6, coins: 160, fraction: 0, weightedFraction: 0 } },
      },
    },
  });

  const result = applyAdventureAction("pocket/claim", {}, ctx(state, collection));
  assert.equal(result.coinDelta, 160, "the staged workbench value wins over the old 170-coin wine ladder");
  assert.equal(state.widgets["006"].custom?.stagedValue, undefined);
  assert.equal(state.vaults["006"].banked, 0);
  assert.equal(applyAdventureAction("vaults/claim", {}, ctx(state, collection)).coinDelta, 0);
});

test("legacy aliases settle 008 stagedValue once and keep the seed fish", () => {
  const collection = owns("008");
  const state = book(collection, {
    deck: ["008"],
    vaults: { "008": { anchor: NOW, banked: 5, stored: 0 } },
    widgets: {
      "008": {
        cardId: "008",
        charges: 0,
        accrualAt: NOW,
        custom: {
          fishCount: 24,
          stagedValue: { version: 1, units: 22, coins: 154, fraction: 0, weightedFraction: 0 },
        },
      },
    },
  });

  const result = applyAdventureAction("vaults/claim", {}, ctx(state, collection));
  assert.equal(result.coinDelta, 154);
  assert.equal(state.widgets["008"].custom?.stagedValue, undefined);
  assert.equal(state.widgets["008"].custom?.fishCount, 2);
  assert.equal(state.vaults["008"].banked, 0);
  assert.equal(applyAdventureAction("pocket/claim", {}, ctx(state, collection)).coinDelta, 0);
});

test("legacy harvest records one non-refund source for 056, never the aggregate", () => {
  const collection = owns("022", "056");
  const state = book(collection, {
    deck: ["022", "056"],
    vaults: { "022": { anchor: NOW, banked: 2, stored: 0 } },
  });

  const harvest = applyAdventureAction("vaults/claim", {}, ctx(state, collection));
  assert.equal(harvest.coinDelta, 20);
  assert.equal(state.stats.lastBigCoinGain, 20);

  const photo = applyAdventureAction("widgets/interact", { cardId: "056", action: "primary" }, ctx(state, collection, NOW + MIN));
  assert.equal(photo.coinDelta, 10);
  assert.equal(state.stats.lastBigCoinGain, 0);
});

test("a running V6 clock pays the current workbench quote even before the first rebind", () => {
  const collection = owns("022", "001", "056");
  const state = book(collection, {
    deck: ["001", "022", "056"],
    vaults: { "022": { anchor: NOW, banked: 0, stored: 0 } },
    widgets: { "022": { cardId: "022", accrualAt: NOW } },
    stats: { lastHarvest: 1_000_000 },
  });
  for (const minutes of [5, 10]) {
    const context = ctx(state, collection, NOW + minutes * MIN);
    const claim = applyAdventureAction("pocket/claim", {}, context);
    assert.equal(claim.coinDelta, 32);
    assert.equal(claim.response.claimedCharges, 1);
    assert.equal(state.stats.lastHarvest, 32);
    assert.equal(state.stats.lastBigCoinGain, 32);
    assert.equal(applyAdventureAction("vaults/claim", {}, context).coinDelta, 0);
  }
  assert.equal(state.stats.harvestCoinsTotal, 64);
  assert.equal(state.stats.widgetCoinsTotal, 64);
});

test("the aliases drain stored 009 and 046 once without a modern fruit voucher", () => {
  const collection = owns("009", "046", "056");
  const state = book(collection, {
    deck: ["009", "046", "056"],
    vaults: { "009": { anchor: NOW, banked: 6 }, "046": { anchor: NOW, banked: 2 } },
    widgets: {
      "009": { cardId: "009", accrualAt: NOW, accrualLedger: { version: 1, units: 6, coins: 84 } },
      "046": { cardId: "046", accrualAt: NOW, accrualLedger: { version: 1, units: 2, coins: 48 } },
    },
  });
  const claim = applyAdventureAction("vaults/claim", {}, ctx(state, collection));
  assert.equal(claim.coinDelta, 132);
  assert.deepEqual(claim.response.harvest.freePacksGranted, {});
  assert.equal(state.freePacks.relic, undefined);
  assert.equal(state.stats.lastBigCoinGain, 84);
  assert.equal(state.stats.maxSingleHarvestCoins, 84);
  assert.equal(applyAdventureAction("pocket/claim", {}, ctx(state, collection)).coinDelta, 0);
  for (const cardId of ["009", "046"]) {
    assert.equal(state.widgets[cardId].accrualLedger, undefined);
    assert.throws(() => applyAdventureAction("widgets/interact", { cardId, action: "primary" }, ctx(state, collection)), { code: "NO_CHARGES" });
  }
});

test("the old claim buttons cannot turn two 300-coin sources into a 600-coin achievement", () => {
  for (const action of ["vaults/claim", "pocket/claim"]) {
    const deck = ["022", "046", "056"];
    const collection = owns(...deck);
    const state = book(collection, {
      deck,
      widgets: Object.fromEntries(["022", "046"].map(id => [id, {
        cardId: id, accrualAt: NOW, accrualLedger: { version: 1, units: 2, coins: 300 },
      }])),
    });
    const claim = applyAdventureAction(action, {}, ctx(state, collection));
    assert.equal(claim.coinDelta, 600);
    assert.equal(state.stats.lastHarvest, 600);
    assert.equal(state.stats.bestHarvest, 300);
    assert.equal(state.stats.maxSingleHarvestCoins, 300);
    assert.equal(state.stats.lastBigCoinGain, 300);
    assert.equal(state.unlockedPacks.includes("rare_ten"), false);
  }
});

test("a migrated 089 pile and the tax on new purchases survive either claim order", () => {
  for (const oldFirst of [false, true]) {
    const collection = owns("089", "056");
    const state = book(collection, {
      deck: ["089", "056"], economy: { availableCents: 10000 },
      widgets: { "089": { cardId: "089", custom: { taxPaid: 100 } } },
      vaults: { "089": { anchor: NOW, stored: 20 } },
    });
    const old = () => applyAdventureAction("vaults/claim", {}, ctx(state, collection)).coinDelta;
    const live = () => applyAdventureAction("widgets/interact", { cardId: "089", action: "primary" }, ctx(state, collection)).coinDelta;
    if (oldFirst) {
      assert.equal(old(), 20);
      assert.equal(state.widgets["089"].custom.taxPaid, 100);
      assert.equal(live(), 16);
    } else {
      assert.equal(live(), 16);
      assert.equal(state.vaults["089"].stored, 20);
      assert.equal(old(), 20);
    }
    assert.equal(old(), 0);
    assert.equal(state.economy.availableCents, 6400);
    assert.equal(state.stats.bestHarvest, 0);
    assert.equal(state.stats.lastBigCoinGain || 0, 0);
    assert.equal(state.widgets["089"].custom.taxPaid, 0);
  }
});

test("old silver and tax balances pay in order, preserve unpaid coins and never consume modern silver", () => {
  const deck = ["098", "089", "056"];
  const collection = owns(...deck);
  const state = book(collection, {
    schemaVersion: 5, deck, cardExp: { "098": 24 }, economy: { availableCents: 1200 },
    vaults: { "098": { anchor: NOW, stored: 270 }, "089": { anchor: NOW, stored: 50 } },
    widgets: { "098": { cardId: "098", custom: { silver: 115 } } },
  });
  const claim = () => applyAdventureAction("vaults/claim", {}, ctx(state, collection)).coinDelta;
  const preview = () => buildBookSession(ctx(state, collection)).adventure.harvestPreview.expectedCoins;
  assert.equal(preview(), 12);
  assert.equal(claim(), 12);
  assert.equal(state.vaults["098"].stored, 258);
  assert.equal(state.vaults["089"].stored, 50);
  assert.equal(preview(), 0);
  assert.equal(claim(), 0);
  state.economy.availableCents = 27000;
  assert.equal(preview(), 270);
  assert.equal(claim(), 270);
  assert.equal(state.vaults["098"].stored, 0);
  assert.equal(state.vaults["089"].stored, 38);
  state.economy.availableCents = 5000;
  assert.equal(preview(), 38);
  assert.equal(claim(), 38);
  assert.equal(claim(), 0);
  assert.equal(state.stats.lastBigCoinGain || 0, 0);
  assert.equal(state.stats.bestHarvest, 0);
  assert.equal(state.widgets["098"].custom.silver, 115);
});
