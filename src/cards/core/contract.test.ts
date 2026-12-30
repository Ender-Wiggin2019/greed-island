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
import {
  CARD_GROWTH_SPECS,
  CURVE_FIXED_1,
  CURVE_SS_3,
  EGG_HATCH_EXP,
  MASTER_EGG_IDS,
  SS_THREE_TIER_IDS,
  buildCardGrowthLadder,
  computeCardLevelById,
  formatCardEffectLine,
  formatCardLevelValue,
  resolveCardLevelValue,
} from "./growth-curves.ts";
import {
  ENDGAME_TEN_PACKS,
  RESERVED_EVENT_CARD_IDS,
  canRollAltForCard,
  cardInPackPool,
  findLadderPack,
  refreshPackUnlocks,
} from "../../pack-ladder.js";
import { drawPack } from "../../game-rules.js";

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

test("[Card Contract 5 / Phase B] Zero-Dead-Level CI Gate: all 114 cards have strictly advancing levels, valid curves, and clean copy", () => {
  const specs = Object.values(CARD_GROWTH_SPECS);
  assert.equal(specs.length, 114, `expected 114 deckable SS-D growth specs, got ${specs.length}`);

  const ssSet = new Set(SS_THREE_TIER_IDS);
  const eggSet = new Set(MASTER_EGG_IDS);
  const fixedSet = new Set(["012", "014", "015"]);
  assert.equal(ssSet.size, SS_THREE_TIER_IDS.length);
  assert.equal(ssSet.has("017"), false);
  assert.equal(eggSet.size, 9);

  for (const spec of specs) {
    const cat = CARD_CATALOG_BY_ID.get(spec.id);
    assert.ok(cat, `growth spec ${spec.id} missing from data/cards.json`);
    assert.equal(spec.values.length, spec.maxLevel, `${spec.id} values length must equal maxLevel`);
    assert.equal(spec.thresholds.length, spec.maxLevel, `${spec.id} thresholds length must equal maxLevel`);

    if (ssSet.has(spec.id)) {
      assert.equal(spec.maxLevel, 3, `SS card ${spec.id} must be Lv.1..Lv.3`);
      assert.deepEqual([...spec.thresholds], [...CURVE_SS_3], `SS card ${spec.id} must use [0,8,24]`);
      assert.equal(spec.maxExp, 24);
    } else if (spec.id === "039") {
      assert.equal(spec.maxLevel, 5, "039 Politician Egg must be Lv.1..Lv.5 (+2..+4 pages)");
      assert.deepEqual([...spec.values], [2, 2.5, 3, 3.5, 4]);
      assert.equal(resolveCardLevelValue("039", 6), 4, "039 must stay hard-capped at +4 pages even past maxLevel");
    } else if (fixedSet.has(spec.id)) {
      assert.equal(spec.maxLevel, 1, `fixed-effect card ${spec.id} must be Lv.1 only`);
      assert.deepEqual([...spec.thresholds], [...CURVE_FIXED_1], `fixed-effect card ${spec.id} must use [0]`);
      assert.equal(spec.maxExp, 0, `fixed-effect card ${spec.id} must not accrue new EXP`);
    } else {
      assert.equal(spec.maxLevel, 7, `non-SS card ${spec.id} must be Lv.1..Lv.7`);
    }

    if (eggSet.has(spec.id)) {
      assert.equal(spec.hatchExp, EGG_HATCH_EXP, `Master Egg ${spec.id} must have hatchExp=24`);
      assert.equal(spec.maxExp, 78, `Master Egg ${spec.id} maxExp must be 24+54=78`);
      // Unhatched -> Awake Lv.1 -> Lv.Max transitions cleanly
      assert.equal(computeCardLevelById(spec.id, 23, { hatched: false }).isEggUnhatched, true);
      assert.equal(computeCardLevelById(spec.id, 24, { hatched: true }).level, 1);
      assert.equal(computeCardLevelById(spec.id, 24 + spec.thresholds[1], { hatched: true }).level, 2);
      assert.equal(computeCardLevelById(spec.id, 78, { hatched: true }).level, spec.maxLevel);
    }

    const ladder = buildCardGrowthLadder(spec.id);
    const expectedLadderLength = spec.id === "000" ? 1 : spec.maxLevel;
    assert.equal(ladder.length, expectedLadderLength, `${spec.id} ladder length mismatch`);
    if (spec.id === "000") continue;

    // Zero-Dead-Level check: EVERY adjacent Lv.k -> Lv.(k+1) MUST strictly change value, formatted text, or effect!
    for (let lv = 1; lv < spec.maxLevel; lv += 1) {
      const vPrev = spec.values[lv - 1];
      const vNext = spec.values[lv];
      const fmtPrev = formatCardLevelValue(spec.id, lv);
      const fmtNext = formatCardLevelValue(spec.id, lv + 1);
      const linePrev = formatCardEffectLine(spec.id, lv) ?? "";
      const lineNext = formatCardEffectLine(spec.id, lv + 1) ?? "";
      const capPrev = spec.consumableCaps?.[lv - 1];
      const capNext = spec.consumableCaps?.[lv];
      const isMaxStepUnlock: boolean = lv + 1 === spec.maxLevel && Boolean(spec.maxLevelUnlock);

      const changed: boolean =
        vPrev !== vNext ||
        fmtPrev !== fmtNext ||
        linePrev !== lineNext ||
        capPrev !== capNext ||
        isMaxStepUnlock;
      assert.equal(
        changed,
        true,
        `Dead level detected on card ${spec.id} (${cat.name}) at Lv.${lv} -> Lv.${lv + 1}: value=${vPrev}->${vNext}`,
      );
      assert.equal(BANNED_COPY.test(lineNext), false, `card ${spec.id} Lv.${lv + 1} effectLine has banned copy: ${lineNext}`);
    }
  }
});

test("[Card Contract 6 / Phase B] Golden Burst, Endgame 10-Pull Packs, and Reserved Event Card Per-Variant Unlock", () => {
  const t0 = 1_760_000_000_000;

  // 1) High-Harvest Golden Burst (>= 1000 coins) + Record-Break (>= +25% over prev best >= 500 -> free rare voucher)
  // Collect the same five charges on either side of the actual 1,000-coin threshold.
  // A maxed cushion plus three support foils should still unlock a Golden Burst.
  const burstState: WidgetEngineBookState = {
    deck: ["001", "035", "081", "030", "048", "022", "049", "099"],
    cushionTargetId: "022",
    cardExp: { "001": 24, "035": 64, "081": 24, "048": 54, "022": 54, "049": 54, "099": 64 },
    stats: { maxSingleHarvestCoins: 700 },
    widgets: {
      "035": { cardId: "035", targetCardId: "001" },
      "022": { cardId: "022", charges: 5, accrualAt: t0 },
    },
  };
  const claimContext = {
    now: t0, basePages: 10, ownedCardIds: burstState.deck!,
    altCardIds: ["022"], random: () => 0.99,
  };
  const standard = interactWithWidget(
    structuredClone(burstState), { cardId: "022", action: "primary" }, claimContext,
  );
  assert.equal(standard.coinsDelta, 813);
  assert.ok(!standard.burstReward?.triggered);
  assert.equal(standard.freePacks.rare ?? 0, 0);
  burstState.cardExp!["030"] = 54;
  const burstRes = interactWithWidget(
    burstState,
    { cardId: "022", action: "primary" },
    { ...claimContext, altCardIds: ["022", "001", "035", "048"] },
  );
  assert.equal(burstRes.coinsDelta, 1028);
  assert.ok(burstRes.coinsDelta >= 1000, `expected >= 1000 coins for Golden Burst, got ${burstRes.coinsDelta}`);
  assert.equal(burstRes.burstReward?.triggered, true);
  assert.equal(burstRes.burstReward?.bonusRareVoucher, true);
  assert.equal(burstRes.luckDelta, 15);
  assert.equal(burstRes.burstReward?.eventProgressDelta, 20);
  assert.ok(burstRes.eventProgressDelta >= 20);
  assert.equal(burstRes.freePacks.rare, 1);
  assert.equal(burstState.stats?.maxSingleHarvestCoins, burstRes.coinsDelta);

  // 2) Endgame 10-Pull Packs unlock via EITHER single-harvest coins OR maxCardMult, gifting 1 free pack once
  const egBook: Record<string, unknown> = { unlockedPacks: ["relic"], freePacks: {}, pendingUnlocks: [], stats: {} };
  assert.equal(ENDGAME_TEN_PACKS.length, 3);
  const newly1 = refreshPackUnlocks(egBook, { bestHarvest: 500 });
  assert.ok(newly1.includes("rare_ten"));
  assert.equal((egBook.freePacks as Record<string, number>).rare_ten, 1);
  assert.deepEqual(refreshPackUnlocks(egBook, { maxCardMult: 15.99 }), []);
  const newly2 = refreshPackUnlocks(egBook, { maxCardMult: 16 });
  assert.ok(newly2.includes("full_art_ten"));
  assert.equal((egBook.freePacks as Record<string, number>).full_art_ten, 1);
  assert.deepEqual(refreshPackUnlocks(egBook, { maxCardMult: 23.99 }), []);
  const newly3 = refreshPackUnlocks(egBook, { bestHarvest: 8000 });
  assert.ok(newly3.includes("stereo_ten"));
  assert.equal((egBook.freePacks as Record<string, number>).stereo_ten, 1);
  // Idempotent: never double-gifts on re-check
  assert.deepEqual(refreshPackUnlocks(egBook, { bestHarvest: 99999, maxCardMult: 120 }), []);
  assert.equal((egBook.freePacks as Record<string, number>).rare_ten, 1);

  // Draw verification for rare_ten (10 cards, guaranteed >= 1 S/SS)
  const rareTen = findLadderPack("rare_ten");
  assert.ok(rareTen);
  const rareDraws = drawPack([...CARD_CATALOG], rareTen, () => 0.01, 0.22, { luck: 0 });
  assert.ok(Array.isArray(rareDraws));
  assert.equal(rareDraws.length, 10);
  assert.ok(
    rareDraws.some((d) => ["S", "SS"].includes(String(CARD_CATALOG_BY_ID.get(d.id)?.rank || ""))),
    "rare_ten must guarantee at least 1 S or SS card",
  );

  // 3) Reserved Event Cards unlock into regular pools once recorded, while Full-Art & Stereo stay variant-gated!
  assert.equal(RESERVED_EVENT_CARD_IDS.has("002"), true);
  const card002 = CARD_CATALOG_BY_ID.get("002")!;
  const rarePack = findLadderPack("rare")!;
  const fullArtPack = findLadderPack("full_art")!;
  const stereoPack = findLadderPack("stereo_art")!;
  const only002 = new Set(["002"]) as never;
  const emptySet = new Set<string>() as never;

  // Before unlocking 002: blocked from all pools
  assert.equal(cardInPackPool(card002, rarePack, { recordedCardIds: emptySet }), false);
  assert.equal(cardInPackPool(card002, fullArtPack, { recordedCardIds: emptySet, unlockedAltIds: emptySet }), false);
  assert.equal(canRollAltForCard("002", emptySet), false);

  // After unlocking normal 002 only: enters rare pool (normal copies), but Full-Art & Stereo STILL gated!
  assert.equal(cardInPackPool(card002, rarePack, { recordedCardIds: only002 }), true);
  assert.equal(cardInPackPool(card002, fullArtPack, { recordedCardIds: only002, unlockedAltIds: emptySet }), false);
  assert.equal(cardInPackPool(card002, stereoPack, { recordedCardIds: only002, unlockedAltIds: only002, unlockedStereoIds: emptySet }), false);
  assert.equal(canRollAltForCard("002", emptySet), false);

  // After unlocking 002 Full-Art: enters full_art pool & can roll alt variant
  assert.equal(cardInPackPool(card002, fullArtPack, { recordedCardIds: only002, unlockedAltIds: only002 }), true);
  assert.equal(canRollAltForCard("002", only002), true);
});
