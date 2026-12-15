/* ============================================================================
 * Greed Island V2 — Real-API State-Machine Fuzz Suite (Layer 3)
 *
 * Drives the real `createLocalGameApi` through randomized multi-route action
 * sequences (fresh starts + rich mid-game sandboxes + mid-run save export/import
 * round-trips + idempotency replays), enforcing INV-1..INV-5 on every single
 * transition and atomic rollback on every rejection.
 *
 * Scale via env vars:
 *   FUZZ_SEEDS=20  FUZZ_STEPS=150  (default: ~2-3s daily verification)
 *   FUZZ_SEEDS=150 FUZZ_STEPS=300  (deep pre-release stress check)
 * ============================================================================ */

import test from "node:test";
import assert from "node:assert/strict";
import { ADVENTURE_ROUTES } from "../../src/adventure-actions.js";
import { isGameDeckCard } from "../../src/book-engine.js";
import { CONSUMABLE_CARD_IDS, CONSUMABLE_SPECS } from "../../src/domain/consumables.ts";
import { hasCardTag } from "../../src/domain/card-tags.ts";
import { PASSIVE_PRIMARY_EFFECTS, WIDGET_CARD_IDS } from "../../src/domain/widgets-engine.ts";
import { PACK_LADDER_IDS, RESERVED_EVENT_CARD_IDS } from "../../src/pack-ladder.js";
import { GameApiError } from "../../src/storage/errors.js";
import { createMemorySnapshotStore } from "../../src/storage/index.js";
import { createLocalGameApi } from "../../src/storage/local-game-api.js";
import {
  CATALOG,
  CATALOG_BY_ID,
  DEFAULT_VERIFY_NOW,
  GROWTH_WIDGET_IDS,
  NON_GROWTH_ROUTES,
  assertAtomicRollback,
  assertStateInvariants,
  createVerifyHarness,
  mulberry32,
  ownedCardIdsOf,
  readProfileSnapshot,
} from "./invariants.mjs";

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

const FUZZ_SEEDS = Math.max(2, Math.floor(Number(process.env.FUZZ_SEEDS) || 14));
const FUZZ_STEPS = Math.max(30, Math.floor(Number(process.env.FUZZ_STEPS) || 120));

const REGULAR_CARDS = CATALOG.filter((c) => c.type !== "gm");
const REGULAR_NON_RESERVED = REGULAR_CARDS.filter((c) => !RESERVED_EVENT_CARD_IDS.has(c.id));
const SPELL_CARDS = REGULAR_CARDS.filter((c) => c.type === "spell");
const WIDGET_SET = new Set(WIDGET_CARD_IDS);
const PASSIVE_IDS = Object.keys(PASSIVE_PRIMARY_EFFECTS);

function pick(rng, list) {
  if (!list || list.length === 0) return undefined;
  return list[Math.floor(rng() * list.length)];
}

function buildRandomWidgetPayload(rng, cardId, snap) {
  const owned = [...ownedCardIdsOf(snap.collection)];
  const deck = snap.bookState?.deck || [];
  const otherDeck = pick(rng, deck.filter((id) => id !== cardId)) || "022";
  const anyOwnedDeckable = pick(rng, owned.filter((id) => isGameDeckCard(CATALOG_BY_ID.get(id)))) || "022";
  const dupCard =
    pick(rng, owned.filter((id) => (snap.collection[`${id}|normal`] || 0) >= 2 && id !== cardId)) ||
    otherDeck;
  const spec = CONSUMABLE_SPECS[cardId];

  if (spec) {
    if (spec.needsTarget === "none" || spec.needsTarget === "duel_only") {
      return { cardId, action: "use" };
    }
    if (spec.needsTarget === "wishlist_card") {
      const target = pick(rng, REGULAR_NON_RESERVED.filter((c) => c.rank !== "SS" && c.type !== "spell"))?.id || "022";
      return { cardId, action: "use", targetCardId: target };
    }
    return { cardId, action: "use", targetCardId: otherDeck };
  }

  switch (cardId) {
    case "005":
    case "017":
    case "072":
    case "014":
    case "051":
    case "097":
      return { cardId, targetCardId: otherDeck };
    case "012":
      return { cardId, cardIds: [dupCard], targetCardId: otherDeck, choice: "wealth" };
    case "015":
      return { cardId, choice: pick(rng, ["card", "coins", "affix"]), targetCardId: otherDeck };
    case "029":
      return rng() < 0.5
        ? { cardId, action: "claim_reservation" }
        : { cardId, targetCardId: anyOwnedDeckable };
    case "031":
      return { cardId, cardIds: [dupCard], targetCardId: otherDeck };
    case "035": {
      const pTarget = pick(rng, PASSIVE_IDS.filter((id) => owned.includes(id) && id !== cardId)) || "001";
      return { cardId, targetCardId: pTarget };
    }
    case "036": {
      const repairTarget = snap.bookState?.widgets?.["036"]?.custom?.repairTargetId;
      if (repairTarget) {
        return { cardId, action: rng() < 0.2 ? "repair_peek" : "repair_claim" };
      }
      const damaged = CONSUMABLE_CARD_IDS.find(
        (cid) => owned.includes(cid) && (snap.bookState?.consumables?.[cid]?.remaining ?? 99) < CONSUMABLE_SPECS[cid].baseMax,
      );
      return { cardId, targetCardId: damaged || "032" };
    }
    case "046":
      return { cardId, sweepRatio: rng() < 0.7 ? 0.95 : 0.3 };
    case "060":
      return { cardId, choice: pick(rng, ["card", "consumable"]) };
    case "063":
      return rng() < 0.5 ? { cardId, choice: "speed" } : { cardId, choice: "exp", targetCardId: otherDeck };
    case "096":
      return { cardId, targetCardId: dupCard };
    case "098":
      return rng() < 0.5 ? { cardId, choice: "discount" } : { cardId, choice: "exp", targetCardId: otherDeck };
    case "008":
      return { cardId, action: rng() < 0.45 ? "pond_stock" : "primary" };
    case "585":
      return { cardId, action: "primary", popped: 4 };
    default:
      return { cardId, action: "primary" };
  }
}

function makeSandboxHarness(seed, rng) {
  // Even seeds: brand-new onboarding account (starts from starter/open).
  // Odd seeds: rich mid/late sandbox with random cards, widgets, consumables & spells.
  if (seed % 2 === 0) {
    let clock = DEFAULT_VERIFY_NOW + seed * HOUR_MS;
    const store = createMemorySnapshotStore(null);
    const api = createLocalGameApi({ store, now: () => clock, random: mulberry32(seed * 997 + 13) });
    return {
      mode: "fresh",
      api,
      store,
      now: () => clock,
      tick: (ms) => { clock += ms; },
      snapshot: async () => {
        const s = await store.get();
        return s ? readProfileSnapshot(store, s.activeProfileId) : null;
      },
      reattach: (nextApi, nextStore) => {
        // Updated after mid-run archive reload
        return { nextApi, nextStore };
      },
    };
  }

  const collection = {
    "022|normal": 2,
    "025|normal": 1,
    "013|normal": 1,
    "036|normal": 1,
    "014|normal": 1,
    "015|normal": 1,
    "048|normal": 2,
    "076|normal": 2,
    "089|normal": 2,
    "1039|normal": 3,
    "1002|normal": 3,
    "1010|normal": 3,
  };
  // Add a random slice of consumables, drawer widgets, and regular cards
  for (const cid of CONSUMABLE_CARD_IDS) {
    if (rng() < 0.65) collection[`${cid}|normal`] = 1 + Math.floor(rng() * 2);
  }
  const shuffled = [...REGULAR_NON_RESERVED].sort(() => rng() - 0.5);
  for (const card of shuffled.slice(0, 65)) {
    collection[`${card.id}|normal`] = 1 + Math.floor(rng() * 3);
    if (rng() < 0.25) collection[`${card.id}|alt`] = 1;
  }
  const unlockedIds = [...new Set(Object.keys(collection).map((k) => k.split("|")[0]))];
  const altIds = [...new Set(Object.keys(collection).filter((k) => k.endsWith("|alt")).map((k) => k.slice(0, -4)))];

  const h = createVerifyHarness({
    coins: 400 + Math.floor(rng() * 3_000),
    luck: Math.floor(rng() * 60),
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: unlockedIds,
      catalogAltUnlocked: altIds,
      firstSpellPackOpened: true,
      firstSpellDuelCompleted: true,
      v5Affixes: { "022": { pool: [{ id: "wealth", rank: "A" }], equipped: ["wealth"] } },
    },
    seed: seed * 997 + 13,
    startNow: DEFAULT_VERIFY_NOW + seed * HOUR_MS,
  });
  return { mode: "sandbox", ...h };
}

test(`Layer-3 API Fuzz: ${FUZZ_SEEDS} seeds × ${FUZZ_STEPS} real-API steps with archive round-trips & zero invariant violations`, async () => {
  const stats = {
    totalCalls: 0,
    okCalls: 0,
    rejectedCalls: 0,
    packOpens: 0,
    widgetInteracts: 0,
    deckSaves: 0,
    eventsResolved: 0,
    battlesActed: 0,
    rpsPlayed: 0,
    archiveRoundTrips: 0,
    idempotentReplays: 0,
  };

  for (let seed = 1; seed <= FUZZ_SEEDS; seed += 1) {
    const rng = mulberry32(seed * 7919 + 42);
    let h = makeSandboxHarness(seed, rng);
    const trace = [];
    let lastPackIdem = null;

    const pushTrace = (entry) => {
      trace.push(entry);
      if (trace.length > 20) trace.shift();
    };

    const exec = async (step, route, body = {}, meta = {}) => {
      const before = await h.snapshot();
      const isWidget = route === "widgets/interact" || route === "consumables/use";
      const widgetId = isWidget ? String(body?.cardId || "") : null;
      const forbidCardGrowth =
        meta.forbidCardGrowth ??
        (NON_GROWTH_ROUTES.has(route) || (isWidget && widgetId && !GROWTH_WIDGET_IDS.has(widgetId)));
      const forbidGmCards = meta.forbidGmCards ?? (route !== "easter-egg/trigger" && route !== "gm/toy");
      const forbidUnownedReserved =
        meta.forbidUnownedReserved ??
        (route.startsWith("packs/") ||
          (isWidget && ["015", "007", "060", "029"].includes(widgetId)));

      stats.totalCalls += 1;
      let response;
      try {
        response = await h.api(route, { method: "POST", body });
      } catch (err) {
        if (!(err instanceof GameApiError)) {
          assert.fail(
            `[FUZZ-CRASH] seed=${seed} mode=${h.mode} step=${step} route=${route}\n` +
              `Error: ${err?.stack || err}\n` +
              `Recent trace:\n${JSON.stringify(trace, null, 2)}`,
          );
        }
        stats.rejectedCalls += 1;
        const after = await h.snapshot();
        pushTrace({ step, route, body, ok: false, code: err.code });
        try {
          assertAtomicRollback(before, after, { seed, step, route, body, errorCode: err.code });
        } catch (rollbackErr) {
          assert.fail(`${rollbackErr.message}\nRecent trace:\n${JSON.stringify(trace, null, 2)}`);
        }
        return { ok: false, error: err, after };
      }

      stats.okCalls += 1;
      const after = await h.snapshot();
      pushTrace({ step, route, body, ok: true });
      const grantedCards = [
        ...(response?.cards || []),
        ...(response?.bonusDraws || []),
        ...(response?.widget?.grantedCards || []),
        ...(response?.wish?.cards || []),
      ];
      try {
        assertStateInvariants(
          before,
          after,
          {
            seed,
            step,
            route,
            body,
            response,
            forbidCardGrowth,
            forbidGmCards,
            forbidUnownedReserved,
            grantedCards,
            ...meta,
          },
          { now: h.now() },
        );
      } catch (invErr) {
        assert.fail(
          `${invErr.message}\nSeed=${seed} mode=${h.mode} step=${step}\nRecent trace:\n${JSON.stringify(trace, null, 2)}`,
        );
      }
      return { ok: true, response, after };
    };

    // Fresh accounts start via guest login + starter pack + placing 022
    if (h.mode === "fresh") {
      await h.api("auth/guest", { method: "POST", body: {} });
      await exec(0, "starter/open", { idempotencyKey: `starter-${seed}` });
      await exec(0, "book/deck", { deck: ["022"] });
    } else {
      await exec(0, "book/deck", { deck: ["022", "025", "036"] });
    }

    for (let step = 1; step <= FUZZ_STEPS; step += 1) {
      // Advance clock with mixed realistic & abrupt jumps
      const rollTime = rng();
      const deltaMs =
        rollTime < 0.55
          ? 5 * MIN_MS
          : rollTime < 0.8
            ? 20 * MIN_MS
            : rollTime < 0.95
              ? 2 * HOUR_MS
              : 24 * HOUR_MS;
      h.tick(deltaMs);

      // Periodic mid-run archive export -> reload round-trip (INV-6 save integrity)
      if (step % 50 === 0) {
        const beforeArchive = await h.snapshot();
        const exported = await h.api.exportMemoryCard();
        assert.ok(exported?.archive && exported?.memoryCode, `Seed ${seed} step ${step}: exportMemoryCard failed`);
        const freshStore = createMemorySnapshotStore(null);
        const freshApi = createLocalGameApi({
          store: freshStore,
          now: h.now,
          random: mulberry32(seed * 997 + step * 31),
        });
        await freshApi.importMemoryCard(JSON.stringify(exported.archive));
        const rawReloaded = await freshStore.get();
        const reloadedProfile = await readProfileSnapshot(freshStore, rawReloaded.activeProfileId);
        assert.equal(reloadedProfile.coins, beforeArchive.coins, `Seed ${seed}: archive reload lost coins`);
        assert.deepEqual(reloadedProfile.collection, beforeArchive.collection, `Seed ${seed}: archive reload lost collection`);
        assert.deepEqual(
          reloadedProfile.bookState.deck,
          beforeArchive.bookState.deck,
          `Seed ${seed}: archive reload lost deck`,
        );
        assert.deepEqual(
          reloadedProfile.bookState.cardExp,
          beforeArchive.bookState.cardExp,
          `Seed ${seed}: archive reload lost cardExp`,
        );
        assert.deepEqual(
          reloadedProfile.bookState.catalogUnlocked,
          beforeArchive.bookState.catalogUnlocked,
          `Seed ${seed}: archive reload lost catalogUnlocked`,
        );
        // Continue fuzzing on the freshly reloaded API + store!
        h = {
          ...h,
          api: freshApi,
          store: freshStore,
          snapshot: async () => {
            const s = await freshStore.get();
            return s ? readProfileSnapshot(freshStore, s.activeProfileId) : null;
          },
        };
        stats.archiveRoundTrips += 1;
        continue;
      }

      const snap = await h.snapshot();
      const bs = snap.bookState || {};
      const owned = [...ownedCardIdsOf(snap.collection)];

      // 1. Always resolve active sub-states first so we verify clean convergence
      if (bs.adventure?.battle) {
        const usableSpell = SPELL_CARDS.find((sp) => {
          const total = (snap.collection[`${sp.id}|normal`] || 0) + (snap.collection[`${sp.id}|alt`] || 0);
          return total > (bs.spellsUsed?.[sp.id] || 0);
        });
        const actionBody =
          usableSpell && rng() < 0.65
            ? { kind: "spell", spellId: usableSpell.id, targetPouchIndex: 0 }
            : { kind: "flee" };
        const res = await exec(step, "battle/action", actionBody);
        if (res.ok) stats.battlesActed += 1;
        continue;
      }

      if (bs.adventure?.event) {
        const choices = bs.adventure.event.choices || [];
        const pickedChoice = pick(rng, choices);
        const res = await exec(step, "event/choose", {
          choiceId: pickedChoice?.id || "accept",
          targetCardId: pick(rng, owned),
        });
        if (res.ok) stats.eventsResolved += 1;
        continue;
      }

      if (bs.islandMap?.activeRps && ADVENTURE_ROUTES.includes("map/rps-play")) {
        const res = await exec(step, "map/rps-play", { hand: pick(rng, ["rock", "scissors", "paper"]) });
        if (res.ok) stats.rpsPlayed += 1;
        continue;
      }

      // 2. Weighted random main-loop action across all real API routes
      const r = rng();

      if (r < 0.24) {
        // Pack open (plus occasional idempotency replay)
        if (lastPackIdem && rng() < 0.15) {
          const rep = await exec(step, `packs/${lastPackIdem.packId}/open`, { idempotencyKey: lastPackIdem.key });
          if (rep.ok && rep.response?.replayed) stats.idempotentReplays += 1;
        } else {
          const unlocked = Array.isArray(bs.unlockedPacks) && bs.unlockedPacks.length ? bs.unlockedPacks : ["relic"];
          const packId = pick(rng, unlocked);
          const key = `fz-${seed}-${step}`;
          const res = await exec(step, `packs/${packId}/open`, { idempotencyKey: key });
          if (res.ok) {
            stats.packOpens += 1;
            lastPackIdem = { packId, key };
          }
        }
      } else if (r < 0.50) {
        // Widget / consumable interaction (equipped widget, or random owned widget to also probe unequipped rollback)
        const equippedWidgets = (bs.deck || []).filter((id) => WIDGET_SET.has(id));
        const targetWidget =
          equippedWidgets.length > 0 && rng() < 0.85
            ? pick(rng, equippedWidgets)
            : pick(rng, owned.filter((id) => WIDGET_SET.has(id))) || "022";
        const payload = buildRandomWidgetPayload(rng, targetWidget, snap);
        const res = await exec(step, "widgets/interact", payload);
        if (res.ok) stats.widgetInteracts += 1;
      } else if (r < 0.66) {
        // Deck edit / swap / permute (including occasional illegal deck to test rollback)
        const deckable = owned.filter((id) => isGameDeckCard(CATALOG_BY_ID.get(id)));
        let nextDeck;
        if (rng() < 0.1 && deckable.length >= 2) {
          // Deliberate duplicate to verify atomic rejection
          nextDeck = [deckable[0], deckable[0]];
        } else {
          const targetSize = Math.min(deckable.length, 1 + Math.floor(rng() * 7));
          const pool = [...deckable].sort(() => rng() - 0.5);
          // Keep 022 frequently so wallet stays alive
          const with022 = owned.includes("022") && rng() < 0.75 ? ["022", ...pool.filter((id) => id !== "022")] : pool;
          nextDeck = with022.slice(0, targetSize);
        }
        const res = await exec(step, "book/deck", { deck: nextDeck });
        if (res.ok) stats.deckSaves += 1;
      } else if (r < 0.75) {
        // Trigger journey event
        await exec(step, "events/trigger", {});
      } else if (r < 0.82) {
        // Risky Dice (guarded by INV-2: never grants cardExp!)
        await exec(step, "luck/event", { event: "risk_dice" });
      } else if (r < 0.87) {
        // Legacy vault harvest
        await exec(step, rng() < 0.5 ? "vaults/claim" : "pocket/claim", {});
      } else if (r < 0.91) {
        // Spell cast (travel / utility spells)
        const ownedSpells = owned.filter((id) => CATALOG_BY_ID.get(id)?.type === "spell");
        const sp = pick(rng, ownedSpells) || "1039";
        await exec(step, "spells/cast", { spellId: sp, cardId: pick(rng, bs.deck || owned) });
      } else if (r < 0.94) {
        // Sever / Cushion / Affix / Preset
        const sub = rng();
        if (sub < 0.35) {
          const cid = pick(rng, owned) || "022";
          await exec(step, "book/sever", { cardId: cid, on: rng() < 0.5 });
        } else if (sub < 0.65) {
          const creature = pick(rng, owned.filter((id) => hasCardTag(id, "creature"))) || null;
          await exec(step, "book/bind-cushion", { targetCardId: rng() < 0.7 ? creature : null });
        } else if (sub < 0.85) {
          await exec(step, "presets/rename", { presetId: "preset_1", name: `Fuzz-${step}` });
        } else {
          await exec(step, "book/card-affix", { cardId: pick(rng, bs.deck || owned) || "022", equipped: [] });
        }
      } else if (r < 0.97 && ADVENTURE_ROUTES.includes("map/rps-start")) {
        // RPS tournament start
        await exec(step, "map/rps-start", {});
      } else {
        // Duplicate salvage or Genie direct route
        if (rng() < 0.5) {
          const dup = owned.find((id) => (snap.collection[`${id}|normal`] || 0) >= 2) || "022";
          await exec(step, "relics/salvage", { cardId: dup, variant: "normal", count: 1 });
        } else {
          await exec(step, "genie/wish", { choice: "coins" });
        }
      }
    }
  }

  // Liveness assertions: ensure the fuzzer genuinely exercised core gameplay paths
  assert.ok(stats.packOpens >= FUZZ_SEEDS, `Too few successful pack opens (${stats.packOpens})`);
  assert.ok(stats.widgetInteracts >= FUZZ_SEEDS * 3, `Too few successful widget interactions (${stats.widgetInteracts})`);
  assert.ok(stats.deckSaves >= FUZZ_SEEDS * 2, `Too few successful deck saves (${stats.deckSaves})`);
  assert.ok(stats.archiveRoundTrips >= FUZZ_SEEDS, `Too few archive round-trips (${stats.archiveRoundTrips})`);
});
