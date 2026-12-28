/* ============================================================================
 * GREED ISLAND v2 — Card Registry Architectural Contract Gate
 *
 * Permanently enforces invariants across EVERY registered card in `src/cards/`:
 *   1. Catalog & registry integrity (valid IDs, zero duplicates, tag parity)
 *   2. Single-source derivation parity (`WIDGET_MANIFESTS`, `LEVEL_STATS`,
 *      `SHORT_ACCRUAL_INTERVAL_MS`, `SHORT_YIELD_CARD_IDS`, `SCALABLE_PRIMARY`,
 *      `VAULT_IDS` / `instrumentFor`, `PASSIVE_DECK_CARD_IDS` mutual exclusion)
 *   3. Universal charge-accrual invariants tested over EVERY registered card:
 *      - partial loading progress preserved on claim (`hitCap === false`)
 *      - clean anchor reset on full-cap claim (`hitCap === true`)
 *      - preview coins === actual claim coins (exact formula parity!)
 *      - 099 Panda delegate claims cleanly & preserves partial progress
 *      - 051 Dragon recognizes and refreshes the card when empty
 *   4. Sanctuary duration single-source parity (`SANCTUARY_DURATIONS_MS` === `SANCTUARY_BASE_MS`)
 *   5. P1 invariants: `applyAffixEquip` haste checkpointing & `applyOfflineProduction` coverage
 * ============================================================================ */

import test from "node:test";
import assert from "node:assert/strict";
import {
  SANCTUARY_DURATIONS_MS,
  cardRegistry,
  sanctuaryBoostMs,
} from "../index.ts";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "../../domain/cards-catalog.ts";
import { LEVEL_STATS } from "../../domain/card-level-values.ts";
import {
  PASSIVE_DECK_CARD_IDS,
  SHORT_YIELD_CARD_IDS,
  TIMED_YIELD_CARD_IDS,
  getCardTagIds,
} from "../../domain/card-tags.ts";
import { SHORT_ACCRUAL_INTERVAL_MS } from "../../domain/book-presets.ts";
import {
  PASSIVE_PRIMARY_EFFECTS,
  SANCTUARY_BASE_MS,
  WIDGET_MANIFESTS,
  applyOfflineProduction,
  evaluateWidgetViews,
  interactWithWidget,
  supportsPrimaryBoost,
  type WidgetEngineBookState,
} from "../../domain/widgets-engine.ts";
import { instrumentFor } from "../../widgets/widget-presentation.ts";
import { createEmptyBookState } from "../../book-engine.js";
import { applyAffixEquip } from "../../adventure-actions.js";

const MIN = 60_000;
const BANNED_COPY = /晶脆|开库底金|开库倍率|开库|戒尼|3\s*分钟换组|当日猎人关键词|在岗|产宝|零递归|掉包券|吃倍率|重播|锁足|首拍/;

test("[Card Contract 1] Every registered card matches catalog, tags, manifests, level stats, and presentation tables 1:1", () => {
  const all = cardRegistry.all();
  assert.ok(all.length >= 23, `expected at least 23 migrated cards (7 treasury + 10 eggs + 6 sanctuaries), got ${all.length}`);

  for (const def of all) {
    const cat = CARD_CATALOG_BY_ID.get(def.id);
    assert.ok(cat, `registered card ${def.id} missing from data/cards.json`);

    // Tags must stay 1:1 with card-tags.ts
    const expectedTags = [...def.tags].sort();
    const liveTags = [...getCardTagIds(def.id)].sort();
    assert.deepEqual(liveTags, expectedTags, `card ${def.id} tags drifted between CardDefinition and card-tags.ts`);

    // Scalable primary flag matches widgets-engine
    assert.equal(supportsPrimaryBoost(def.id), def.scalablePrimary, `card ${def.id} scalablePrimary drift`);

    // Level stat parity
    if (def.levelStat) {
      assert.deepEqual(LEVEL_STATS[def.id], def.levelStat, `card ${def.id} LEVEL_STATS drift`);
    }

    // Widget manifest parity & mutual exclusion with passives
    if (def.widget) {
      assert.deepEqual(WIDGET_MANIFESTS[def.id], def.widget, `card ${def.id} WIDGET_MANIFESTS drift`);
      assert.equal(PASSIVE_DECK_CARD_IDS.has(def.id), false, `widget ${def.id} must not be in PASSIVE_DECK_CARD_IDS`);
      assert.equal(Boolean(PASSIVE_PRIMARY_EFFECTS[def.id]), false, `widget ${def.id} must not be in PASSIVE_PRIMARY_EFFECTS`);
      assert.equal(BANNED_COPY.test(def.widget.effectLine), false, `widget ${def.id} effectLine has banned legacy copy`);
    }

    // Charge-accrual metadata parity
    if (def.chargeAccrual) {
      assert.equal(SHORT_ACCRUAL_INTERVAL_MS[def.id], def.chargeAccrual.intervalMs, `card ${def.id} SHORT_ACCRUAL_INTERVAL_MS drift`);
      if (def.chargeAccrual.shortYield) {
        assert.equal(SHORT_YIELD_CARD_IDS.has(def.id), true, `card ${def.id} missing from SHORT_YIELD_CARD_IDS`);
        assert.equal(TIMED_YIELD_CARD_IDS.has(def.id), true, `card ${def.id} missing from TIMED_YIELD_CARD_IDS`);
      }
      if (def.presentation) {
        const view = evaluateWidgetViews(
          { deck: [def.id], widgets: { [def.id]: { cardId: def.id, charges: 1, accrualAt: 1_750_000_000_000 } } },
          { now: 1_750_000_000_000 },
        ).find((v) => v.cardId === def.id);
        assert.ok(view, `card ${def.id} produced no WidgetRuntimeView`);
        assert.equal(instrumentFor(view), def.presentation.instrument, `card ${def.id} instrument drift`);
      }
    }
  }
});

test("[Card Contract 2] Every charge-accrual card preserves partial remainder, resets cleanly at cap, matches preview coins, and works with 099 & 051", () => {
  const t0 = 1_750_000_000_000;

  for (const def of cardRegistry.all()) {
    if (!def.chargeAccrual) continue;
    const interval = def.chargeAccrual.intervalMs;
    const partialMs = Math.floor(interval * 0.8);

    // A. Claim below cap preserves partial remainder AND previewCoins === coinsDelta
    const partialState: WidgetEngineBookState = {
      deck: [def.id],
      widgets: { [def.id]: { cardId: def.id, charges: 0, accrualAt: t0 } },
    };
    const tPartial = t0 + interval + partialMs;
    const viewBefore = evaluateWidgetViews(partialState, { now: tPartial, ownedCardIds: [def.id] }).find((v) => v.cardId === def.id);
    assert.equal(viewBefore?.ready, true, `${def.id} should be ready after 1.8 cycles`);
    const claimRes = interactWithWidget(partialState, { cardId: def.id, action: "primary" }, {
      now: tPartial,
      ownedCardIds: [def.id],
      random: () => 0.99,
    });
    assert.ok(claimRes.coinsDelta > 0, `${def.id} must yield > 0 coins`);
    assert.equal(claimRes.coinsDelta, viewBefore?.previewCoins, `${def.id} claim coins must equal previewCoins`);
    assert.equal(
      partialState.widgets?.[def.id]?.accrualAt,
      tPartial - partialMs,
      `${def.id} must preserve ${partialMs}ms partial remainder on claim`,
    );

    // B. Claim at full cap resets anchor cleanly to now
    const maxCap = def.chargeAccrual.soloBaseCap ?? def.chargeAccrual.baseCap;
    const fullState: WidgetEngineBookState = {
      deck: [def.id],
      widgets: { [def.id]: { cardId: def.id, charges: 0, accrualAt: t0 } },
    };
    const tFull = t0 + (maxCap + 1) * interval + 15_000;
    interactWithWidget(fullState, { cardId: def.id, action: "primary" }, {
      now: tFull,
      ownedCardIds: [def.id],
      random: () => 0.99,
    });
    assert.equal(fullState.widgets?.[def.id]?.accrualAt, tFull, `${def.id} full-cap claim must reset anchor to now`);

    // C. 099 Panda delegate claims cleanly and preserves partial remainder
    if (def.chargeAccrual.pandaClaimable) {
      const pandaState: WidgetEngineBookState = {
        deck: ["099", def.id],
        widgets: {
          "099": { cardId: "099", cooldownUntil: 0 },
          [def.id]: { cardId: def.id, charges: 0, accrualAt: t0 },
        },
      };
      const pandaRes = interactWithWidget(pandaState, { cardId: "099", action: "primary" }, {
        now: tPartial,
        ownedCardIds: ["099", def.id],
        random: () => 0.99,
      });
      assert.ok((pandaRes.meta?.claimedIds as string[] | undefined)?.includes(def.id), `099 must claim ${def.id}`);
      assert.equal(
        pandaState.widgets?.[def.id]?.accrualAt,
        tPartial - partialMs,
        `099 delegate claiming ${def.id} must preserve partial remainder`,
      );
    }

    // D. 051 Dragon refreshes an empty charge-accrual card immediately
    const dragonState: WidgetEngineBookState = {
      deck: ["051", def.id],
      widgets: {
        "051": { cardId: "051", cooldownUntil: 0 },
        [def.id]: { cardId: def.id, charges: 0, accrualAt: t0 },
      },
    };
    const dragonRes = interactWithWidget(dragonState, { cardId: "051", action: "primary" }, {
      now: t0 + 10_000,
      ownedCardIds: ["051", def.id],
      random: () => 0.99,
    });
    assert.equal(dragonRes.ok, true);
    const afterDragonView = evaluateWidgetViews(dragonState, { now: t0 + 10_000, ownedCardIds: ["051", def.id] }).find((v) => v.cardId === def.id);
    assert.equal(afterDragonView?.ready, true, `051 Dragon must refresh empty ${def.id} to ready`);
  }
});

test("[Card Contract 3] Sanctuary durations & Egg definitions share one canonical source of truth with 092 30% boost and zero pre-hatch spoilers", () => {
  assert.deepEqual(SANCTUARY_BASE_MS, SANCTUARY_DURATIONS_MS);
  for (const [id, ms] of Object.entries(SANCTUARY_DURATIONS_MS)) {
    assert.equal(sanctuaryBoostMs(id, 0.3), Math.round(ms * 0.3), `092 30% boost for ${id} must derive from SANCTUARY_DURATIONS_MS`);
  }
  const eggs = cardRegistry.all().filter((d) => d.eggIncubation);
  assert.equal(eggs.length, 10);
  for (const egg of eggs) {
    assert.equal(egg.eggIncubation!.hazyOmens.length, 3);
    if (egg.eggIncubation!.isMasterEgg) {
      assert.ok(egg.eggIncubation!.awakeBuff, `Master Egg ${egg.id} must declare awakeBuff`);
      assert.equal(BANNED_COPY.test(egg.eggIncubation!.awakeBuff!.detail), false, `Master Egg ${egg.id} awakeBuff has banned copy`);
      assert.equal(/%|\+\d|×\d/.test(egg.widget!.effectLine), false, `Master Egg ${egg.id} pre-hatch effectLine must never spoil buff numbers`);
    }
  }
});

test("[Card Contract 4 / P1] applyAffixEquip checkpoints haste speed changes and applyOfflineProduction accelerates 003/023/059/673", () => {
  const t0 = 1_750_000_000_000;

  // Equipping SS haste (+35%) after 4m on 022 (5m base) must NOT retroactively pop a charge!
  const book = {
    ...createEmptyBookState(),
    schemaVersion: 6,
    deck: ["022"],
    v5Affixes: {
      "022": {
        unlocked: [{ id: "haste", rank: "SS" }],
        equipped: [],
      },
    },
    widgets: {
      "022": { cardId: "022", charges: 0, accrualAt: t0, cooldownUntil: 0 },
    },
  };
  const tSwap = t0 + 4 * MIN; // 80% of 5m = 0 charges yet
  applyAffixEquip(
    book as never,
    { cardId: "022", equipped: ["haste"] },
    { collection: { "022|normal": 1 }, catalog: [...CARD_CATALOG], catalogById: CARD_CATALOG_BY_ID, now: tSwap } as never,
  );
  const viewAtSwap = evaluateWidgetViews(book as never, { now: tSwap, ownedCardIds: ["022"] }).find((v) => v.cardId === "022");
  assert.equal(viewAtSwap?.charges, 0, "equipping haste at 4m must preserve 80% progress without retroactively popping 1 charge");
  assert.ok((viewAtSwap?.etaMs ?? 0) > 40_000 && (viewAtSwap?.etaMs ?? 0) < 50_000, `remaining 20% of 3m42s should be ~44s, got ${viewAtSwap?.etaMs}ms`);

  // applyOfflineProduction with 026 accelerates 003, 023, 059, and 673
  const offState: WidgetEngineBookState = {
    deck: ["026", "003", "023", "059", "673"],
    widgets: {
      "003": { cardId: "003", accrualAt: t0 },
      "023": { cardId: "023", accrualAt: t0 },
      "059": { cardId: "059", accrualAt: t0, custom: { storedMin: 0 } },
      "673": { cardId: "673", charges: 0, accrualAt: t0 },
    },
  };
  applyOfflineProduction(offState, { offlineSince: t0, offlineUntil: t0 + 10 * MIN }, { now: t0 + 10 * MIN, basePages: 6 });
  assert.ok((offState.widgets?.["003"]?.accrualAt ?? t0) < t0, "026 offline must accelerate 003");
  assert.ok((offState.widgets?.["023"]?.accrualAt ?? t0) < t0, "026 offline must accelerate 023");
  assert.ok((offState.widgets?.["059"]?.accrualAt ?? t0) < t0, "026 offline must accelerate 059");
  assert.ok((offState.widgets?.["673"]?.charges ?? 0) >= 2, "026 offline must accelerate 673");
});
