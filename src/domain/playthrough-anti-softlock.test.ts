import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  applyAdventureAction,
  applyCollectionDelta,
  applyDeckSave,
  prepareBookState,
} from "../adventure-actions.js";
import {
  MAIN_STORY_EVENTS,
  advanceEventProgress,
  incrementStoryPackCounter,
} from "./event-engine.ts";
import {
  CONSUMABLE_SPECS,
  onConsumableCardDrawn,
} from "./consumables.ts";
import { evaluateBookPipeline } from "./book-pipeline.ts";
import { PACK_LADDER_IDS } from "../pack-ladder.js";
import {
  DUPLICATE_ALT_COPIES,
  DUPLICATE_NORMAL_COPIES,
  computeCardLevelFromExp,
  overflowCoinRefundByRank,
} from "./cards-catalog.ts";
import { getCardGrowthSpec } from "../cards/core/growth-curves.ts";

const catalogById = new Map(catalog.map((c) => [String(c.id), c]));
const REGULAR_CARDS = catalog.filter((c) => c.type !== "gm");
const SLOT_CARDS = REGULAR_CARDS.filter((c) => c.type === "slot");
const SPELL_CARDS = REGULAR_CARDS.filter((c) => c.type === "spell");
const MAX_022_EXP = getCardGrowthSpec("022")?.maxExp ?? 54;

// Untyped JS module helpers (adventure-actions.js)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const prepBook = prepareBookState as unknown as (raw: unknown, opts: Record<string, unknown>) => { bookState: any };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const runAdvAction = applyAdventureAction as unknown as (route: string, body: Record<string, unknown>, ctx: Record<string, unknown>) => any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const saveDeck = applyDeckSave as unknown as (bookState: any, deck: string[], opts: Record<string, unknown>) => any;
const applyColDelta = applyCollectionDelta as unknown as (col: Record<string, number>, delta: unknown[]) => Record<string, number>;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ownedSetOf(
  collection: Record<string, number>,
  bookState: Record<string, unknown>,
): Set<string> {
  const s = new Set<string>();
  for (const [key, copies] of Object.entries(collection)) {
    if (copies > 0) {
      const [cid] = key.split("|");
      if (catalogById.get(cid)?.type !== "gm") s.add(cid);
    }
  }
  for (const id of (bookState.catalogUnlocked as string[]) || []) {
    if (catalogById.get(String(id))?.type !== "gm") s.add(String(id));
  }
  return s;
}

function altSetOf(
  collection: Record<string, number>,
  bookState: Record<string, unknown>,
): Set<string> {
  const s = new Set<string>();
  for (const [key, copies] of Object.entries(collection)) {
    if (copies > 0 && key.endsWith("|alt")) {
      s.add(key.slice(0, -4));
    }
  }
  for (const id of (bookState.catalogAltUnlocked as string[]) || []) s.add(String(id));
  return s;
}

test("Layer-3 Anti-Softlock Playthrough Bot: 100 seeds complete all 8 Main Story chapters & unlock all 8 packs with ZERO softlocks", () => {
  const SEEDS = 100;
  let totalEventsTriggered = 0;
  let totalDuelsResolved = 0;
  let totalConsumablesDepleted = 0;
  let totalZeroWalletRecoveries = 0;

  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const rng = mulberry32(seed * 7919 + 1337);
    let now = 1_760_000_000_000 + seed * 60_000;
    let coins = 100;
    let luck = 0;
    let paidPacksCount = 0;
    let collection: Record<string, number> = { "022|normal": 1 };
    const { bookState } = prepBook(null, { collection, catalog, catalogById, now });
    // Place starter 022 via real applyDeckSave so widget accrual timer initializes cleanly
    saveDeck(bookState, ["022"], { collection, catalog, catalogById, now });

    const runAction = (route: string, body: Record<string, unknown>) => {
      const res = runAdvAction(route, body, {
        bookState,
        collection,
        coins,
        luck,
        paidPacksCount,
        catalog,
        catalogById,
        now,
        random: rng,
      });
      coins += res.coinDelta;
      luck = res.nextLuck;
      collection = applyColDelta(collection, res.collectionDelta);
      assert.ok(Number.isFinite(coins) && coins >= 0, `Seed ${seed}: Negative or invalid coins (${coins}) after ${route}`);
      return res;
    };

    const addPulledCard = (cardId: string, variant: "normal" | "alt") => {
      const key = `${cardId}|${variant}`;
      const ownedBefore = (collection[`${cardId}|normal`] || 0) + (collection[`${cardId}|alt`] || 0) > 0;
      collection[key] = (collection[key] || 0) + 1;

      if (!bookState.catalogUnlocked.includes(cardId)) bookState.catalogUnlocked.push(cardId);
      if (variant === "alt" && !bookState.catalogAltUnlocked.includes(cardId)) {
        bookState.catalogAltUnlocked.push(cardId);
      }
      if (CONSUMABLE_SPECS[cardId]) {
        onConsumableCardDrawn(bookState, cardId);
      }
      if (ownedBefore && catalogById.get(cardId)?.type !== "spell") {
        const prevExp = Number(bookState.cardExp[cardId]) || 0;
        const beforeLv = computeCardLevelFromExp(prevExp, 5, false);
        const gain = variant === "alt" ? DUPLICATE_ALT_COPIES : DUPLICATE_NORMAL_COPIES;
        if (beforeLv.maxed) {
          coins += overflowCoinRefundByRank(catalogById.get(cardId)?.rank);
        } else {
          bookState.cardExp[cardId] = prevExp + gain;
        }
      }
    };

    for (let step = 0; step < 320; step += 1) {
      now += 45 * 60 * 1000;

      // Adversarial Stress Test #1 (step 5): drain wallet to 0 -> prove 022 Toraemon rescues economy!
      if (step === 5) {
        coins = 0;
        const rescue = runAction("widgets/interact", { cardId: "022", action: "claim" });
        assert.ok(rescue.coinDelta > 0 && coins > 0, `Seed ${seed}: 022 Toraemon failed to rescue 0-coin wallet!`);
        totalZeroWalletRecoveries += 1;
      }

      // Periodically claim 022 Toraemon for steady base income
      if (coins < 45) {
        try {
          runAction("widgets/interact", { cardId: "022", action: "claim" });
        } catch (err) {
          if ((err as { code?: string })?.code !== "NO_CHARGES") throw err;
        }
      }

      // Open booster pack when affordable
      if (coins >= 20) {
        coins -= 20;
        paidPacksCount += 1;
        incrementStoryPackCounter(bookState);

        const ownedIds = ownedSetOf(collection, bookState);
        for (let k = 0; k < 3; k += 1) {
          let chosen;
          if (paidPacksCount === 3 && k === 0) {
            chosen = SPELL_CARDS[Math.floor(rng() * SPELL_CARDS.length)];
            bookState.firstSpellPackOpened = true;
          } else {
            const unownedPool = REGULAR_CARDS.filter((c) => !ownedIds.has(c.id));
            if (unownedPool.length > 0 && rng() < 0.72) {
              chosen = unownedPool[Math.floor(rng() * unownedPool.length)];
            } else {
              chosen = SLOT_CARDS[Math.floor(rng() * SLOT_CARDS.length)];
            }
          }
          const isAlt = rng() < 0.16;
          addPulledCard(chosen.id, isAlt ? "alt" : "normal");
          ownedIds.add(chosen.id);
        }

        const facts = {
          uniqueOwned: ownedSetOf(collection, bookState).size,
          altOwned: altSetOf(collection, bookState).size,
          paidPacksCount,
          storyPackCounter: Number(bookState.storyPackCounter) || 0,
          ownedCardIds: ownedSetOf(collection, bookState),
        };
        advanceEventProgress(bookState, "pack_open", { facts });
      }

      // Adversarial Stress Test #2 (step 18): exhaust ALL battle spells -> verify 0-spell Tier-2 rescue (never forced duel!)
      if (step === 18) {
        for (const [k, copies] of Object.entries(collection)) {
          const [cid] = k.split("|");
          if (catalogById.get(cid)?.type === "spell") {
            bookState.spellsUsed[cid] = (bookState.spellsUsed[cid] || 0) + copies;
          }
        }
        bookState.firstSpellPackOpened = true;
        bookState.firstSpellDuelCompleted = true;
        bookState.eventGauge.current = 100;
        bookState.eventGauge.ready = true;
        const triggerRes = runAction("events/trigger", {});
        assert.ok(!triggerRes.response.battle, `Seed ${seed}: Entered battle despite having 0 battle spells!`);
      }

      // Adversarial Stress Test #3 (step 25): a maxed 022 must reject 032's
      // target validation without consuming the bottle, then a still-growing
      // card must let the same bottle drain to 0 via the real API. This keeps
      // the empty-bottle/036 recovery guarantee under the maxed-022 edge case.
      if (step === 25) {
        addPulledCard("032", "normal");
        addPulledCard("049", "normal");
        bookState.cardExp["022"] = MAX_022_EXP;
        bookState.cardExp["049"] = 0;
        saveDeck(bookState, ["022", "032", "049"], { collection, catalog, catalogById, now });
        assert.equal(
          computeCardLevelFromExp(bookState.cardExp["022"], 7, false, "022").maxed,
          true,
          `Seed ${seed}: 022 fixture must be maxed before the consumable pressure check`,
        );
        const stockBeforeReject = bookState.consumables["032"]?.remaining;
        assert.throws(
          () => runAction("widgets/interact", { cardId: "032", action: "use", targetCardId: "022" }),
          (err: { code?: string }) => err.code === "INVALID_EXP_TARGET",
          `Seed ${seed}: a maxed 022 must reject 032 without spending stock`,
        );
        assert.equal(bookState.consumables["032"]?.remaining, stockBeforeReject);
        while ((bookState.consumables["032"]?.remaining ?? 0) > 0) {
          const u = runAction("widgets/interact", { cardId: "032", action: "use", targetCardId: "049" });
          if (u.response.widget?.meta?.depleted) {
            totalConsumablesDepleted += 1;
          }
        }
        assert.equal(bookState.consumables["032"].remaining, 0);
        assert.equal(bookState.cardExp["022"], MAX_022_EXP, `Seed ${seed}: rejected maxed 022 must stay maxed`);
        assert.ok(bookState.deck.includes("032"), `Seed ${seed}: Depleted 032 should stay in deck as empty bottle for 036 recovery`);
        assert.ok(bookState.catalogUnlocked.includes("032"), `Seed ${seed}: Depleted 032 lost permanent dex entry`);
      }

      // Evaluate Left->Right pipeline continuously (must never NaN/throw)
      const pipe = evaluateBookPipeline({
        deck: bookState.deck,
        basePages: 5,
        cardExp: bookState.cardExp,
        v5Affixes: bookState.v5Affixes,
        widgets: bookState.widgets,
        activeOverlays: bookState.activeOverlays,
        altCardIds: altSetOf(collection, bookState),
        cushionTargetId: bookState.cushionTargetId,
        now,
      });
      for (const s of pipe.slots) {
        assert.ok(Number.isFinite(s.effectiveMult) && s.effectiveMult > 0);
        assert.ok(Number.isFinite(s.pageCost) && s.pageCost >= 0);
      }

      // Resolve any active duel cleanly
      let battleGuard = 0;
      while (bookState.adventure?.battle && battleGuard < 20) {
        battleGuard += 1;
        const actRes = runAction("battle/action", { kind: "flee" });
        if (actRes.response.ended) {
          totalDuelsResolved += 1;
          break;
        }
      }
      assert.ok(!bookState.adventure?.battle, `Seed ${seed}: Battle failed to resolve within 20 turns (battle softlock!)`);

      // Trigger Journey Event whenever gauge is ready
      if (bookState.eventGauge?.ready) {
        const evRes = runAction("events/trigger", {});
        totalEventsTriggered += 1;

        if (evRes.response.journey?.kind === "tv_preview") {
          const tvAct = rng() < 0.5 ? "reroll" : "confirm";
          const r1 = runAction("events/trigger", { tvAction: tvAct });
          if (r1.response.journey?.kind === "tv_preview") {
            runAction("events/trigger", { tvAction: "confirm" });
          }
        }
      }

      const journeyStories = MAIN_STORY_EVENTS.filter((s) => !s.autoTriggeredOnMap);
      const completedStories = bookState.eventGauge?.completedMainStoryIds || [];
      const unlockedPacks = bookState.unlockedPacks || [];
      if (
        journeyStories.every((s) => completedStories.includes(s.id)) &&
        PACK_LADDER_IDS.every((pid) => unlockedPacks.includes(pid))
      ) {
        break;
      }
    }

    const journeyStories = MAIN_STORY_EVENTS.filter((s) => !s.autoTriggeredOnMap);
    const completed = bookState.eventGauge?.completedMainStoryIds || [];
    assert.equal(
      journeyStories.filter((s) => completed.includes(s.id)).length,
      journeyStories.length,
      `Seed ${seed} stalled at ${completed.length}/${journeyStories.length} chapters (${completed.join(",")})`,
    );
    for (const pid of PACK_LADDER_IDS) {
      assert.ok(
        (bookState.unlockedPacks || []).includes(pid),
        `Seed ${seed} failed to unlock pack ${pid}`,
      );
    }
    assert.ok(Number.isFinite(coins) && coins >= 0, `Seed ${seed} ended with invalid coins: ${coins}`);
  }

  assert.equal(totalZeroWalletRecoveries, SEEDS);
  assert.equal(totalConsumablesDepleted, SEEDS);
  assert.ok(totalEventsTriggered >= SEEDS * 8);
  assert.ok(totalDuelsResolved >= 0);
});
