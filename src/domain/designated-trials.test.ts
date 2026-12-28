import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DESIGNATED_CARD_TRIALS,
  TRIAL_DEFEAT_CONSOLATION_LUCK,
  TRIAL_MIN_JOURNEY_GAP,
  TRIAL_RETRY_INTERVAL_MS,
  buildDiscoveredTrialsMapView,
  createEmptyDesignatedTrialsState,
  findNextDesignatedTrial,
  getDesignatedTrialByCardId,
  normalizeDesignatedTrialsState,
} from "./designated-trials.ts";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "./cards-catalog.ts";
import { MAIN_STORY_EVENTS, createEmptyEventGauge } from "./event-engine.ts";
import { createEmptyIslandMapState } from "./island-map.ts";
import { PACK_LADDER, RESERVED_EVENT_CARD_IDS, cardInPackPool } from "../pack-ladder.js";
import { cardDropWeights, eligibleCards } from "../game-rules.js";
import { getWidgetManifest, interactWithWidget } from "./widgets-engine.ts";
import { applyAdventureAction, buildAdventureView, emptyBookState, prepareBookState } from "../adventure-actions.js";
import { decodeMemoryCode, encodeFullMemoryCode } from "../storage/memory-code.js";
import { resolveSeriesCompletionRewards } from "../utils/story-collections.js";
import { PARALLAX_CARD_BY_ID } from "../utils/parallax-cards.ts";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ART_DIR = path.join(REPO_ROOT, "public", "art", "island");

function makeNonSpellCollection(count: number, excludeIds: ReadonlySet<string> = new Set()): Record<string, number> {
  const col: Record<string, number> = {};
  let added = 0;
  for (const card of CARD_CATALOG) {
    if (card.type === "gm" || card.type === "spell") continue;
    if (RESERVED_EVENT_CARD_IDS.has(card.id) || excludeIds.has(card.id)) continue;
    col[`${card.id}|normal`] = 1;
    added += 1;
    if (added >= count) break;
  }
  return col;
}

function makeJourneyBookState(
  collection: Record<string, number>,
  opts: {
    eventsDone?: number;
    designatedTrials?: ReturnType<typeof createEmptyDesignatedTrialsState>;
    now?: number;
  } = {},
): Record<string, any> {
  const now = opts.now ?? 1_760_000_000_000;
  const eventsDone = opts.eventsDone ?? 5;
  const bookState: Record<string, any> = prepareBookState(emptyBookState(), {
    collection,
    paidPacksCount: 25,
    now,
  }).bookState;
  bookState.firstSpellPackOpened = true;
  bookState.firstSpellDuelCompleted = true;
  bookState.unlockedPacks = ["relic", "spell", "dorias", "pure_slot", "rare", "full_art", "stereo_art"];
  bookState.stats = { ...(bookState.stats || {}), eventsDone };
  bookState.eventGauge = {
    ...createEmptyEventGauge(),
    current: 100,
    ready: true,
    completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
  };
  bookState.designatedTrials = opts.designatedTrials ?? createEmptyDesignatedTrialsState();
  bookState.islandMap = createEmptyIslandMapState();
  return bookState;
}

function deltaFor(
  collectionDelta: Array<{ cardId: string; variant: string; delta: number }>,
  cardId: string,
  variant = "normal",
): number {
  return collectionDelta
    .filter((d) => d.cardId === cardId && d.variant === variant)
    .reduce((sum, d) => sum + d.delta, 0);
}

test("all 16 RESERVED_EVENT_CARD_IDS are strictly excluded from every pack and mapped to 12 Secret Trials + 000/002/083 + 102->017 Voucher Easter Egg", () => {
  assert.equal(RESERVED_EVENT_CARD_IDS.size, 16);
  assert.equal(DESIGNATED_CARD_TRIALS.length, 12);

  // 000 (Limeiro Quiz), 002 (Soufrabi Dodgeball), 083 (Antokiba RPS Sword of Truth), 017 (102 Voucher hidden easter egg)
  const covered = new Set<string>(["000", "002", "017", "083"]);
  assert.equal(getDesignatedTrialByCardId("017"), null, "017 Angel's Breath is obtained via 102 Voucher, not a mini-game");
  assert.equal(getDesignatedTrialByCardId("083"), null, "083 Sword of Truth is exclusive to Antokiba RPS");
  for (const trial of DESIGNATED_CARD_TRIALS) {
    assert.ok(!covered.has(trial.cardId), `Duplicate cardId ${trial.cardId}`);
    assert.ok(RESERVED_EVENT_CARD_IDS.has(trial.cardId));
    assert.ok(CARD_CATALOG_BY_ID.has(trial.cardId));
    assert.ok(fs.existsSync(path.join(ART_DIR, `${trial.cardId}-normal.webp`)));
    assert.ok(fs.existsSync(path.join(ART_DIR, `${trial.cardId}-full.webp`)));
    assert.ok(PARALLAX_CARD_BY_ID.has(trial.cardId), `${trial.cardId} must have a 3D stereo parallax asset for Stage 3`);
    assert.ok(trial.retryCost > trial.winEffect.coins, `Retry cost must exceed repeat coin reward on ${trial.id}`);
    covered.add(trial.cardId);
  }
  assert.equal(covered.size, 16);

  const allReservedArr = [...RESERVED_EVENT_CARD_IDS];
  for (const pack of PACK_LADDER) {
    for (const rid of allReservedArr) {
      const card = CARD_CATALOG_BY_ID.get(rid)!;
      // Before discovery/unlock, reserved cards NEVER appear in any pack pool
      assert.equal(
        cardInPackPool(card, pack, { recordedCardIds: [] } as Record<string, any>),
        false,
        `Unrecorded reserved card ${rid} must NEVER drop from pack ${pack.id}`,
      );
      // After recording normal only, Full-Art / Stereo packs STILL block un-unlocked variants!
      if (pack.id === "full_art" || pack.id === "stereo_art") {
        assert.equal(
          cardInPackPool(card, pack, {
            recordedCardIds: allReservedArr,
            recordedAltCardIds: [],
            recordedStereoCardIds: [],
          } as Record<string, any>),
          false,
          `Reserved card ${rid} must not enter ${pack.id} before unlocking that variant`,
        );
      }
    }
  }
  // Once normal 002 is recorded, it joins regular slot pools for dup EXP (never before!)
  const shoreCard = CARD_CATALOG_BY_ID.get("002")!;
  const rarePack = PACK_LADDER.find((p) => p.id === "rare")!;
  assert.equal(cardInPackPool(shoreCard, rarePack, { recordedCardIds: [] } as Record<string, any>), false);
  assert.equal(cardInPackPool(shoreCard, rarePack, { recordedCardIds: ["002"] } as Record<string, any>), true);

  // Series completion alt rewards prefer non-reserved members so reserved Full-Arts stay trial-exclusive
  const seriesRes = resolveSeriesCompletionRewards({
    drawnCardIds: ["079"],
    collectedCardIds: new Set(["025", "079"]),
    unlockedAltCardIds: new Set(),
    claimedSeriesIds: [],
    catalogById: CARD_CATALOG_BY_ID,
    random: () => 0.99,
  } as Record<string, any>);
  assert.equal(seriesRes.rewards.length, 1);
  assert.equal(seriesRes.rewards[0].cardId, "025");
});

test("Journey discovers Trial #1 (046) strictly ONCE, failure unlocks Map landmark with 10-min CD + consolation luck, and paid rematch works", () => {
  const t0 = 1_760_000_000_000;
  const collection = makeNonSpellCollection(18);
  const bookState = makeJourneyBookState(collection, { eventsDone: 5, now: t0 });

  // Before discovery, discoveredTrials is completely empty (zero spoiler leaks!)
  assert.deepEqual(buildDiscoveredTrialsMapView(bookState.designatedTrials, { now: t0 }), []);

  // Journey triggers Trial #1 (046)
  const trig: Record<string, any> = applyAdventureAction(
    "events/trigger",
    { interactive: true },
    {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 120,
      luck: 0,
      paidPacksCount: 20,
      now: t0,
      random: () => 0.5,
    },
  );
  assert.equal(trig.response.journey?.kind, "designated_trial");
  assert.equal(trig.response.designatedTrial?.id, "trial_046_gold_dust");
  assert.equal(trig.response.designatedTrial?.stage, 1);
  assert.equal(bookState.islandMap.unlocked, true, "Discovering a secret landmark opens the Island Map");
  assert.equal(
    bookState.islandMap.unlockedSites.includes("antokiba_rps"),
    false,
    "Must NOT leak unrelated city minigame arenas",
  );

  // Failing the first encounter STILL permanently unlocks the secret landmark on the Map with 10-min CD + consolation luck
  const failRes: Record<string, any> = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_046_gold_dust", outcome: "fail", stage: 1 },
    {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 120,
      luck: 0,
      paidPacksCount: 20,
      now: t0 + 10_000,
      random: () => 0.5,
    },
  );
  assert.equal(failRes.response.outcome, "fail");
  assert.equal(failRes.luckDelta, TRIAL_DEFEAT_CONSOLATION_LUCK);
  assert.equal(bookState.stats.eventsDone, 6);
  assert.equal(failRes.response.discoveredTrials.length, 1);
  assert.ok(failRes.response.retryOffer, "Failed attempt must start 10-minute Map cooldown");

  // Immediate free retry on Map during 10-min CD is blocked with TRIAL_COOLDOWN
  assert.throws(
    () =>
      applyAdventureAction(
        "trials/start",
        { trialId: "trial_046_gold_dust", stage: 1 },
        {
          bookState,
          collection,
          catalog: CARD_CATALOG,
          catalogById: CARD_CATALOG_BY_ID,
          coins: 120,
          luck: 0,
          paidPacksCount: 20,
          now: t0 + 60_000,
        },
      ),
    (err: any) => err?.code === "TRIAL_COOLDOWN" && err?.status === 409,
  );

  // Paid rematch during CD charges retryCost and launches cleanly!
  const paidStart: Record<string, any> = applyAdventureAction(
    "trials/start",
    {
      trialId: "trial_046_gold_dust",
      stage: 1,
      expectedCost: failRes.response.retryOffer.cost,
      retryFinishedAt: failRes.response.retryOffer.retryFinishedAt,
    },
    {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 120,
      luck: 0,
      paidPacksCount: 20,
      now: t0 + 60_000,
    },
  );
  assert.equal(paidStart.coinDelta, -failRes.response.retryOffer.cost);
  assert.equal(paidStart.response.stage, 1);

  // Winning Stage 1 grants normal 046 + concrete winEffect (coins +25, luck +6)
  const win1: Record<string, any> = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_046_gold_dust", outcome: "win", stage: 1 },
    {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 70,
      luck: 0,
      paidPacksCount: 20,
      now: t0 + 70_000,
      random: () => 0.5,
    },
  );
  assert.equal(win1.response.firstTimeClear, true);
  assert.equal(win1.response.grantedVariant, "normal");
  assert.equal(deltaFor(win1.collectionDelta, "046", "normal"), 1);
  assert.equal(win1.coinDelta, 25);
  assert.equal(win1.luckDelta, 6);
  assert.equal(bookState.designatedTrials.records["trial_046_gold_dust"].clearedStage, 1);
  assert.equal(bookState.stats.eventsDone, 6, "Map win must not double-increment Journey eventsDone");
});

test("3-Stage progression enforces collection gates and awards Stage 1 (normal) -> Stage 2 (alt) -> Stage 3 (stereo)", () => {
  const t0 = 1_760_000_000_000;
  // Start with 20 non-spell cards: Stage 2 for 046 requires 32 non-spell cards -> must be locked!
  const smallCol = makeNonSpellCollection(20);
  const bookState = makeJourneyBookState(smallCol, { eventsDone: 8, now: t0 });
  bookState.designatedTrials.discovered = ["trial_046_gold_dust"];
  bookState.designatedTrials.completed = ["trial_046_gold_dust"];
  bookState.designatedTrials.records["trial_046_gold_dust"] = {
    discoveredAt: t0 - 900_000,
    clearedStage: 1,
    lastFinishedAt: t0 - TRIAL_RETRY_INTERVAL_MS - 5000,
    plays: 1,
    wins: 1,
  };
  smallCol["046|normal"] = 1;

  // Stage 2 blocked before reaching 32 unique non-spell cards
  assert.throws(
    () =>
      applyAdventureAction(
        "trials/start",
        { trialId: "trial_046_gold_dust", stage: 2 },
        {
          bookState,
          collection: smallCol,
          catalog: CARD_CATALOG,
          catalogById: CARD_CATALOG_BY_ID,
          coins: 200,
          luck: 0,
          paidPacksCount: 30,
          now: t0,
        },
      ),
    (err: any) => err?.code === "TRIAL_STAGE_LOCKED" && err?.status === 409,
  );

  // Reach 35 non-spell cards -> Stage 2 unlocks, Stage 3 still locked (needs Stage 2 clear + 52 cards)
  const midCol = { ...makeNonSpellCollection(35), "046|normal": 1 };
  const startS2: Record<string, any> = applyAdventureAction(
    "trials/start",
    { trialId: "trial_046_gold_dust", stage: 2 },
    {
      bookState,
      collection: midCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 40,
      now: t0,
    },
  );
  assert.equal(startS2.response.stage, 2);
  assert.equal(startS2.response.designatedTrial.rewardVariant, "alt");

  const winS2: Record<string, any> = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_046_gold_dust", outcome: "win", stage: 2 },
    {
      bookState,
      collection: midCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 40,
      now: t0 + 15_000,
    },
  );
  assert.equal(winS2.response.firstTimeClear, true);
  assert.equal(winS2.response.grantedVariant, "alt");
  assert.equal(deltaFor(winS2.collectionDelta, "046", "alt"), 1);
  assert.ok(bookState.catalogAltUnlocked.includes("046"));
  assert.equal(bookState.catalogStereoUnlocked.includes("046"), false);

  // Advance past 10-min CD and reach 56 non-spell cards -> Stage 3 unlocks and grants 3D Stereo!
  const lateCol = { ...makeNonSpellCollection(56), "046|normal": 1, "046|alt": 1 };
  const tAfterCd = t0 + 15_000 + TRIAL_RETRY_INTERVAL_MS + 1000;
  const startS3: Record<string, any> = applyAdventureAction(
    "trials/start",
    { trialId: "trial_046_gold_dust", stage: 3 },
    {
      bookState,
      collection: lateCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 60,
      now: tAfterCd,
    },
  );
  assert.equal(startS3.response.stage, 3);
  assert.equal(startS3.response.designatedTrial.rewardVariant, "stereo");

  const winS3: Record<string, any> = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_046_gold_dust", outcome: "win", stage: 3 },
    {
      bookState,
      collection: lateCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 60,
      now: tAfterCd + 20_000,
    },
  );
  assert.equal(winS3.response.firstTimeClear, true);
  assert.equal(winS3.response.grantedVariant, "stereo");
  assert.equal(winS3.response.grantedStereo, true);
  assert.ok(bookState.catalogStereoUnlocked.includes("046"));
  assert.equal(bookState.designatedTrials.records["trial_046_gold_dust"].clearedStage, 3);

  // Replaying Stage 3 after another CD grants 0 duplicate stereo card, STILL grants concrete winEffect (+25 coins, +6 luck)!
  const tReplay = tAfterCd + 20_000 + TRIAL_RETRY_INTERVAL_MS + 1000;
  applyAdventureAction(
    "trials/start",
    { trialId: "trial_046_gold_dust", stage: 3 },
    {
      bookState,
      collection: lateCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 60,
      now: tReplay,
    },
  );
  const replayS3: Record<string, any> = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_046_gold_dust", outcome: "win", stage: 3 },
    {
      bookState,
      collection: lateCol,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 200,
      luck: 0,
      paidPacksCount: 60,
      now: tReplay + 10_000,
    },
  );
  assert.equal(replayS3.response.firstTimeClear, false);
  assert.equal(replayS3.collectionDelta.length, 0);
  assert.equal(replayS3.coinDelta, 25);
  assert.equal(replayS3.luckDelta, 6);
});

test("anti-cheat blocks undiscovered trials, breathing room spaces encounters, and GI2 Memory Code preserves 3-stage records", () => {
  const t0 = 1_760_000_000_000;
  const col = { ...makeNonSpellCollection(22), "046|normal": 1 };
  const bookState = makeJourneyBookState(col, { eventsDone: 6, now: t0 });

  // Undiscovered trial rejected with TRIAL_LOCKED even if player owns normal card via legacy save
  assert.throws(
    () =>
      applyAdventureAction(
        "trials/start",
        { trialId: "trial_046_gold_dust", stage: 1 },
        {
          bookState,
          collection: col,
          catalog: CARD_CATALOG,
          catalogById: CARD_CATALOG_BY_ID,
          coins: 100,
          luck: 0,
          paidPacksCount: 20,
          now: t0,
        },
      ),
    (err: any) => err?.code === "TRIAL_LOCKED" && err?.status === 409,
  );

  // Veteran save that already owns normal 046 STILL discovers 046 landmark once so they unlock Stage 2/3!
  const nextForVet = findNextDesignatedTrial(bookState.designatedTrials, {
    uniqueOwned: 23,
    eventsDone: 6,
    ownedCardIds: new Set(Object.keys(col).map((k) => k.split("|")[0])),
  });
  assert.equal(nextForVet?.id, "trial_046_gold_dust");
  assert.equal(TRIAL_MIN_JOURNEY_GAP, 1);

  // Verify buildAdventureView exposes discoveredTrials (not spoiler codex)
  const advView: Record<string, any> = buildAdventureView({
    bookState,
    collection: col,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins: 100,
    paidPacksCount: 20,
    now: t0,
  } as Record<string, any>);
  assert.deepEqual(advView.discoveredTrials, []);
  assert.equal(advView.designatedCodex, undefined);

  // GI2 Memory Code lossless round-trip for 3-stage records + cooldown timestamps
  bookState.designatedTrials = {
    discovered: ["trial_046_gold_dust", "trial_053_white_beetle"],
    completed: ["trial_046_gold_dust"],
    records: {
      trial_046_gold_dust: { discoveredAt: t0 - 500_000, clearedStage: 2, lastFinishedAt: t0 - 120_000, plays: 3, wins: 2 },
      trial_053_white_beetle: { discoveredAt: t0 - 60_000, clearedStage: 0, lastFinishedAt: t0 - 30_000, plays: 1, wins: 0 },
    },
    lastTriggeredAtEvents: 6,
    pendingTrialId: null,
    pendingFromJourney: false,
    pendingStage: 1,
    activeAttempt: null,
  };
  const code = encodeFullMemoryCode({
    coins: 240,
    luck: 12,
    starterClaimed: true,
    pocketCharges: 1,
    diceCharges: 3,
    username: "猎人测试" as unknown as null,
    collection: col,
    bookState,
  } as Record<string, any>);
  const decoded: Record<string, any> = decodeMemoryCode(code);
  const { bookState: prepared } = prepareBookState(decoded.progress.bookState, {
    collection: decoded.progress.collection,
    paidPacksCount: 20,
    now: t0,
  });
  const norm = normalizeDesignatedTrialsState((prepared as Record<string, any>).designatedTrials);
  assert.equal(norm.records["trial_046_gold_dust"]?.clearedStage, 2);
  assert.equal(norm.records["trial_053_white_beetle"]?.lastFinishedAt, t0 - 30_000);
  assert.equal(getDesignatedTrialByCardId("015")?.gameKind, "genie_audit");
});

test("102 Voucher keeps mysterious non-spoiler copy, enjoys gentle drop-rate boost, and resonates 3 copies -> 017 normal / alt / stereo", () => {
  const now = 1_760_000_000_000;
  // 1. Subtle vague copy: hints at Angel's Breath without blurting out exact mechanics
  const spec102 = getWidgetManifest("102")!;
  assert.ok(spec102.effectLine.includes("天使的气息"));
  assert.equal(spec102.effectLine.includes("3 张"), false, "102 effectLine should stay subtly vague");

  // 2. Gentle drop-rate boost for 102 Voucher in basic relic pack vs peer SS item (110)
  const relicPack = PACK_LADDER.find((p) => p.id === "relic")!;
  const pool = eligibleCards(CARD_CATALOG, relicPack);
  const weights = cardDropWeights(pool, relicPack, 0);
  const idx102 = pool.findIndex((c: any) => c.id === "102");
  const idx110 = pool.findIndex((c: any) => c.id === "110");
  assert.ok(idx102 >= 0 && idx110 >= 0);
  assert.ok(weights[idx102] > weights[idx110] * 2.0, "102 Voucher should enjoy gentle ~2.2x drop boost over peer SS items");

  // 3. 3x 102 Voucher progression: normal -> alt -> stereo, and 1x accelerates 017 sanctuary +50%
  const state: Record<string, any> = {
    deck: ["102", "017"],
    catalogUnlocked: ["102"],
    catalogAltUnlocked: [],
    catalogStereoUnlocked: [],
    widgets: {},
  };
  const r1 = interactWithWidget(
    state,
    { cardId: "102", action: "primary" },
    { now, ownedCardIds: new Set(["102"]), collection: { "102|normal": 3 }, basePages: 6 },
  );
  assert.equal(r1.grantedCards[0]?.id, "017");
  assert.equal(r1.grantedCards[0]?.variant, "normal");
  assert.ok(state.catalogUnlocked.includes("017"));

  state.deck = ["102", "017"];
  const r2 = interactWithWidget(
    state,
    { cardId: "102", action: "primary" },
    { now, ownedCardIds: new Set(["102", "017"]), collection: { "102|normal": 3 }, basePages: 6 },
  );
  assert.equal(r2.grantedCards[0]?.id, "017");
  assert.equal(r2.grantedCards[0]?.variant, "alt");
  assert.ok(state.catalogAltUnlocked.includes("017"));
  assert.equal(state.catalogStereoUnlocked.includes("017"), false);

  state.deck = ["102", "017"];
  const r3 = interactWithWidget(
    state,
    { cardId: "102", action: "primary" },
    { now, ownedCardIds: new Set(["102", "017"]), altCardIds: new Set(["017"]), collection: { "102|normal": 3 }, basePages: 6 },
  );
  assert.equal(r3.grantedCards[0]?.id, "017");
  assert.ok(state.catalogStereoUnlocked.includes("017"));

  // Once 017 stereo is unlocked, 1x 102 accelerates 017 sanctuary +50%
  state.deck = ["102", "017"];
  const r4 = interactWithWidget(
    state,
    { cardId: "102", action: "primary" },
    { now, ownedCardIds: new Set(["102", "017"]), altCardIds: new Set(["017"]), collection: { "102|normal": 1 }, basePages: 6 },
  );
  assert.equal(r4.grantedCards.length, 0);
  assert.ok(r4.statusText.includes("+50%"));

  // 4. 017 Angel's Breath sanctuary cannot bypass Stage 2 for other reserved event cards
  state.widgets["017"] = { cardId: "017", accrualAt: now - 25 * 3_600_000, custom: { pausedElapsedMs: 0 } };
  assert.throws(
    () =>
      interactWithWidget(
        state,
        { cardId: "017", action: "primary", targetCardId: "046" },
        { now, ownedCardIds: new Set(["017", "046"]), basePages: 6 },
      ),
    (err: any) => err?.code === "RESERVED_EVENT_EXCLUSIVE",
  );
});
