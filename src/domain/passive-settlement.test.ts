import test from "node:test";
import assert from "node:assert/strict";
import { performPackOpenBookEffects } from "../book-engine.js";
import { ECONOMY } from "./economy-config.ts";
import {
  applyPostEventPassives,
  normalizeEventGauge,
  VILLAGER_JOURNEY_COINS,
  type TriggerJourneyResult,
} from "./event-engine.ts";
import { evaluateActiveBuffs, onPackOpenedWidgetsHook, type WidgetEngineBookState } from "./widgets-engine.ts";

type V6Book = WidgetEngineBookState & {
  schemaVersion: number;
  counters: Record<string, number>;
  freePacks: Record<string, number>;
  economy: { availableCents: number; rubySpend: number; stamps: number };
  stats: Record<string, number>;
  cardAffixes: Record<string, unknown>;
  vaults: Record<string, unknown>;
};

function v6Book(deck: string[], patch: Partial<V6Book> = {}): V6Book {
  return {
    schemaVersion: 6,
    deck,
    counters: {},
    freePacks: {},
    economy: { availableCents: 10_000, rubySpend: 0, stamps: 0 },
    stats: {},
    cardExp: {},
    cardAffixes: {},
    v5Affixes: {},
    vaults: {},
    widgets: {},
    ...patch,
  };
}

test("052 pearl payout uses the V6 slot multiplier and preserves the 400-coin remainder", () => {
  const state = v6Book(["001", "052"], { counters: { "052": 399 } });
  const opening = {
    bookState: state,
    draws: [],
    ownedBefore: new Set(),
    catalogById: new Map(),
    chargeCost: ECONOMY.pearlSpend,
    isPaid: true,
    now: 1,
  };
  const out = performPackOpenBookEffects(opening);

  assert.equal(out.instantCoins, ECONOMY.pearlCoins * 2, "001 doubles 052's 48-coin proc");
  assert.equal(state.counters["052"], 399, "only the threshold is consumed; the remainder carries");
});

test("053 beetle payout applies each source slot's multiplier, including 035 mimicry, without bypassing 8–28", () => {
  const state: WidgetEngineBookState = {
    deck: ["001", "035", "053"],
    widgets: { "035": { cardId: "035", targetCardId: "053" } },
  };
  const buffs = evaluateActiveBuffs(state, { basePages: 6, now: 1 });
  const activeDeck = buffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
  const out = onPackOpenedWidgetsHook(state, {
    draws: [{ id: "022" }],
    ownedBefore: new Set(),
    activeDeck,
    chargeCost: ECONOMY.beetleSpend,
    isPaid: true,
    pipeline: buffs.pipeline,
    now: 1,
  });

  // 035 now copies numeric effects at 50% at Lv.1.  001's ×2 reaches both
  // 053 sources, so the mimic lands back at ×1 while the physical 053 stays
  // at ×2: 10 + 20.  The 8–28 per-proc cap is still the same cap.
  assert.equal(out.bonusCoins, 30);
  assert.equal(state.widgets?.["053"]?.custom?.beetlePoints, 0);
  assert.equal(state.widgets?.["035"]?.custom?.beetlePoints, 0);
});

test("263 villager payout uses effective slot units and remains compatible with unscaled callers", () => {
  const state: WidgetEngineBookState = {
    deck: ["022", "074", "035", "263"],
    widgets: { "035": { cardId: "035", targetCardId: "263" } },
  };
  const buffs = evaluateActiveBuffs(state, { basePages: 6, now: 1 });
  const activeDeck = buffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
  const scaled: TriggerJourneyResult = {
    kind: "fortune" as const,
    title: "",
    narration: "",
    rewardText: "",
    coinsDelta: 0,
    luckDelta: 0,
    freePacks: {},
    grantedCards: [],
    gate: { allowed: true, tierBlocked: 0, battleSpellCount: 0, reason: null },
    gauge: normalizeEventGauge(null),
  };
  applyPostEventPassives(
    state,
    scaled,
    {
      activeDeck,
      villagerCount: buffs.villagerCount,
      villagerCoinUnits: buffs.villagerCoinUnits,
    },
  );

  assert.equal(buffs.villagerCount, 2, "035 still counts as a second villager source");
  assert.equal(buffs.villagerCoinUnits, 1.505, "074 amplifies only its immediate right 035 source (+1% at Lv.1), after 035's 50% copy scale");
  assert.equal(scaled.coinsDelta, Math.round(VILLAGER_JOURNEY_COINS * 1.505));

  const legacy = { ...scaled, coinsDelta: 0 };
  applyPostEventPassives(state, legacy, { activeDeck, villagerCount: 2 });
  assert.equal(legacy.coinsDelta, VILLAGER_JOURNEY_COINS * 2);
});
