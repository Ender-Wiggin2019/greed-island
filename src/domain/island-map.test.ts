import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "./cards-catalog.ts";
import {
  ANTOKIBA_CANON_PRIZE_CARD_ID,
  ANTOKIBA_REPEAT_WIN_COINS,
  ANTOKIBA_RPS_ACHIEVEMENT_ID,
  ANTOKIBA_STEREO_PRIZE_CARD_ID,
  ISLAND_MAP_ACHIEVEMENTS,
  ISLAND_MAP_GATE_VERSION,
  ISLAND_MAP_SITES,
  LIMEIRO_QUIZ_BANK,
  LIMEIRO_QUIZ_ROUNDS,
  MAP_MINIGAME_SITE_IDS,
  MAP_RETRY_INTERVAL_MS,
  mapRetryOffer,
  resolveLimeiroQuizQuestion,
  startMapMinigameMatch,
  playMapMinigameStep,
  RARE_EVENT_TO_MAP_SITE,
  RPS_OPPONENTS,
  RPS_TOTAL_ROUNDS,
  RULER_QUIZ_REQUIRED_SLOT_IDS,
  RULER_QUIZ_SLOT_TARGET,
  buildIslandMapView,
  compareRpsHands,
  createEmptyIslandMapState,
  pickOpponentRpsHand,
  playAntokibaRpsRound,
  reconcileIslandMapGate,
  startAntokibaRpsMatch,
  syncLimeiroMapAccess,
  unlockIslandMapState,
} from "./island-map.ts";
import {
  applyAdventureAction,
  applyCollectionDelta,
  buildAdventureView,
  emptyBookState,
  prepareBookState,
} from "../adventure-actions.js";

test("RPS comparator and 4-minigame map registry stay consistent", () => {
  assert.equal(compareRpsHands("rock", "scissors"), "win");
  assert.equal(compareRpsHands("scissors", "paper"), "win");
  assert.equal(compareRpsHands("paper", "rock"), "win");
  assert.equal(compareRpsHands("rock", "paper"), "lose");
  assert.equal(compareRpsHands("rock", "rock"), "draw");
  assert.equal(RPS_TOTAL_ROUNDS, 8);
  assert.equal(RPS_OPPONENTS.length, 8);
  assert.equal(MAP_MINIGAME_SITE_IDS.length, 4);
  assert.equal(ISLAND_MAP_ACHIEVEMENTS.length, 4);
  assert.equal(Object.keys(RARE_EVENT_TO_MAP_SITE).length, 5);
  assert.equal(RARE_EVENT_TO_MAP_SITE.story_bisky_trial, "nen_arena");
  assert.ok(ISLAND_MAP_SITES.some((s) => s.id === "nen_arena" && s.status === "portal"));
  assert.ok(ISLAND_MAP_SITES.some((s) => s.id === "antokiba_rps" && s.rewardMapExclusive));
  assert.ok(ISLAND_MAP_SITES.some((s) => s.id === "limeiro_quiz" && s.rewardMapExclusive));
  const tradeShop = ISLAND_MAP_SITES.find((s) => s.id === "antokiba_trade");
  assert.equal(tradeShop?.status, "portal");
  assert.equal(tradeShop?.minigameKind, null);
  assert.equal(tradeShop?.unlockEventId, "antokiba_trade_invite");
  assert.equal(tradeShop?.artAsset, "/art/icons/trade.webp");
  const unlockedWithoutTrade = unlockIslandMapState(createEmptyIslandMapState(), 1_760_000_000_000, "antokiba_rps");
  assert.deepEqual(unlockedWithoutTrade.unlockedSites, ["masadora_shop", "antokiba_rps"]);
  const mapViewBeforeTrade = buildIslandMapView(unlockedWithoutTrade);
  assert.equal(mapViewBeforeTrade.sites.find((s) => s.id === "antokiba_trade")?.discovered, false);
  const unlockedWithTrade = unlockIslandMapState(unlockedWithoutTrade, 1_760_000_000_000, "antokiba_trade");
  const mapViewAfterTrade = buildIslandMapView(unlockedWithTrade);
  assert.equal(mapViewAfterTrade.sites.find((s) => s.id === "antokiba_trade")?.discovered, true);
  assert.equal(LIMEIRO_QUIZ_ROUNDS, 10);
  assert.equal(RULER_QUIZ_SLOT_TARGET, 99);
  assert.equal(RULER_QUIZ_REQUIRED_SLOT_IDS.length, 99);
  assert.ok(LIMEIRO_QUIZ_BANK.length >= 32, `expected rich quiz bank (>=32), got ${LIMEIRO_QUIZ_BANK.length}`);
  const quizIds = new Set(LIMEIRO_QUIZ_BANK.map((q) => q.id));
  assert.equal(quizIds.size, LIMEIRO_QUIZ_BANK.length, "all quiz question IDs must be unique");
  const answerCounts: Record<string, number> = { a: 0, b: 0, c: 0 };
  for (const q of LIMEIRO_QUIZ_BANK) {
    assert.ok(q.options.some((o) => o.id === q.answerId), `${q.id} answerId matches an option`);
    assert.ok(q.explanation.length > 8, `${q.id} has explanation`);
    answerCounts[q.answerId] = (answerCounts[q.answerId] || 0) + 1;
    if (q.cardIds) {
      assert.ok(q.cardIds.length <= 2, `${q.id} renders at most 2 cards`);
      const correctText = q.options.find((o) => o.id === q.answerId)!.text;
      for (const cid of q.cardIds) {
        const card = CARD_CATALOG_BY_ID.get(cid);
        assert.ok(card, `${q.id} featured card ${cid} exists in catalog`);
        assert.ok(!correctText.includes(card.name), `${q.id} featured card ${cid} (${card.name}) must not spoil answer "${correctText}"`);
      }
    }
  }
  assert.ok(answerCounts.a >= 10 && answerCounts.b >= 10 && answerCounts.c >= 10, `balanced A/B/C answers: ${JSON.stringify(answerCounts)}`);

  // Legacy compatibility: existing in-progress 3-round Limeiro quiz match carrying retired question IDs resolves deterministically without duplicates
  const legacyQIds = ["q_masadora_shop", "q_accompany", "q_angel_breath"];
  const resolved = [1, 2, 3].map((r) => resolveLimeiroQuizQuestion(legacyQIds, r));
  assert.equal(new Set(resolved.map((q) => q.id)).size, 3, "legacy retired questionIds resolve to 3 distinct valid questions");
  assert.equal(resolveLimeiroQuizQuestion(legacyQIds, 2).id, resolved[1].id, "legacy resolution is deterministic");
});

test("owning #101 Detailed Map does not bypass event gates, and legacy 101-blanket saves re-lock unplayed late-game sites", () => {
  const freshState = emptyBookState();
  const prepared: Record<string, any> = prepareBookState(freshState, {
    collection: { "022|normal": 1, "101|normal": 1 },
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now: 1_760_000_000_000,
  } as Record<string, any>);
  assert.equal(prepared.bookState.islandMap.unlocked, false, "owning #101 alone must not unlock the map");
  assert.deepEqual(prepared.bookState.islandMap.unlockedSites, []);
  assert.equal(prepared.bookState.islandMap.gateVersion, ISLAND_MAP_GATE_VERSION);

  // Legacy polluted save (gateVersion 0) where #101 auto-unlocked all 4 sites, player only played RPS
  const legacyPolluted = {
    unlocked: true,
    unlockedAt: 1_750_000_000_000,
    unlockedSites: ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "limeiro_quiz"],
    achievements: ["antokiba_rps_champion"],
    rps: { championships: 1, roundsWon: 8, matchesPlayed: 1, currentStreak: 1, bestStreak: 1, activeMatch: null },
    minigames: {},
  };
  const cleaned = reconcileIslandMapGate(legacyPolluted, { completedMainStoryIds: ["story_antokiba_rps"] });
  assert.equal(cleaned.gateVersion, ISLAND_MAP_GATE_VERSION);
  assert.equal(cleaned.unlocked, true);
  assert.deepEqual(cleaned.unlockedSites, ["masadora_shop", "antokiba_rps"]);
  assert.deepEqual(cleaned.achievements, ["antokiba_rps_champion"]);

  // Legacy polluted save with zero plays/story unlocks re-locks the map completely until an event fires
  const untouchedPolluted = {
    unlocked: true,
    unlockedAt: 1_750_000_000_000,
    unlockedSites: ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "limeiro_quiz"],
    achievements: [],
    rps: { championships: 0, roundsWon: 0, matchesPlayed: 0, currentStreak: 0, bestStreak: 0, activeMatch: null },
    minigames: {},
  };
  const relocked = reconcileIslandMapGate(untouchedPolluted, { completedMainStoryIds: [] });
  assert.equal(relocked.unlocked, false);
  assert.deepEqual(relocked.unlockedSites, []);
});

const EIGHT_ROUND_WIN_SCRIPT: ReadonlyArray<{ hand: "rock" | "scissors" | "paper"; rand: number }> = [
  { hand: "paper", rand: 0.05 },    // R1 Bart (rock)
  { hand: "rock", rand: 0.5 },      // R2 Lina (scissors)
  { hand: "scissors", rand: 0.8 },  // R3 Blu (paper)
  { hand: "paper", rand: 0.05 },    // R4 Nick (counters scissors -> rock)
  { hand: "scissors", rand: 0.8 },  // R5 Chika (mimics paper -> paper)
  { hand: "paper", rand: 0.05 },    // R6 Leo (first beat rock)
  { hand: "paper", rand: 0.05 },    // R7 Shade (baits switch -> plays rock)
  { hand: "scissors", rand: 0.8 },  // R8 Gantetsu (first beat paper)
];

test("Antokiba Daily RPS 3-stage ladder (5/7/8 rounds) replays draws, eliminates on loss, and unlocks 083 normal -> alt -> stereo", () => {
  const baseMap = unlockIslandMapState(null, 1_760_000_000_000, "antokiba_rps");

  // Stage 1: 5-round knockout -> 083 normal
  const s1Start = startAntokibaRpsMatch(baseMap, 1_760_000_000_000, {}, 0, { stage: 1 });
  assert.equal(s1Start.match.stage, 1);
  assert.equal(s1Start.match.totalRounds, 5);
  let curState = s1Start.state;

  // Draw on round 1 replays round 1
  const drawRes = playAntokibaRpsRound(curState, "rock", { random: () => 0.05, now: 1_760_000_001_000 });
  assert.equal(drawRes.roundResult.result, "draw");
  assert.equal(drawRes.match.round, 1);
  curState = drawRes.state;

  let res1 = drawRes;
  for (let i = 0; i < 5; i += 1) {
    const step = EIGHT_ROUND_WIN_SCRIPT[i];
    res1 = playAntokibaRpsRound(curState, step.hand, {
      random: () => step.rand,
      now: 1_760_000_002_000 + i * 1000,
    });
    assert.equal(res1.roundResult.result, "win", `stage 1 round ${i + 1} should win`);
    curState = res1.state;
  }
  assert.equal(res1.wonTournament, true);
  assert.equal(res1.match.status, "champion");
  assert.equal(res1.reward?.firstTimeChampion, true);
  assert.equal(res1.reward?.firstClearForStage, true);
  assert.equal(res1.reward?.achievementId, ANTOKIBA_RPS_ACHIEVEMENT_ID);
  assert.equal(res1.reward?.canonCardId, ANTOKIBA_CANON_PRIZE_CARD_ID);
  assert.equal(res1.reward?.canonCardVariant, "normal");
  assert.equal(res1.reward?.stereoCardId, null);

  // Cooldown enforced immediately after finish
  assert.throws(() => startAntokibaRpsMatch(res1.state, 1_760_000_020_000), { code: "MAP_COOLDOWN" });

  // Stage 2 requires collection milestone (36) when facts are enforced
  const t2 = 1_760_000_020_000 + MAP_RETRY_INTERVAL_MS;
  assert.throws(
    () => startAntokibaRpsMatch(res1.state, t2, {}, 0, { stage: 2, facts: { uniqueOwned: 20 } }),
    { code: "MAP_STAGE_LOCKED" },
  );
  const s2Start = startAntokibaRpsMatch(res1.state, t2, {}, 0, { stage: 2, facts: { uniqueOwned: 40 } });
  assert.equal(s2Start.match.stage, 2);
  assert.equal(s2Start.match.totalRounds, 7);
  curState = s2Start.state;
  let res2 = res1;
  for (let i = 0; i < 7; i += 1) {
    const step = EIGHT_ROUND_WIN_SCRIPT[i];
    res2 = playAntokibaRpsRound(curState, step.hand, { random: () => step.rand, now: t2 + (i + 1) * 1000 });
    assert.equal(res2.roundResult.result, "win", `stage 2 round ${i + 1} should win`);
    curState = res2.state;
  }
  assert.equal(res2.wonTournament, true);
  assert.equal(res2.reward?.firstClearForStage, true);
  assert.equal(res2.reward?.canonCardVariant, "alt");
  assert.equal(res2.reward?.stereoCardId, null);

  // Stage 3: 8-round knockout -> unique 083 stereo!
  const t3 = t2 + 20_000 + MAP_RETRY_INTERVAL_MS;
  const s3Start = startAntokibaRpsMatch(res2.state, t3, {}, 0, { stage: 3, facts: { uniqueOwned: 65 } });
  assert.equal(s3Start.match.stage, 3);
  assert.equal(s3Start.match.totalRounds, 8);
  curState = s3Start.state;
  let res3 = res2;
  for (let i = 0; i < 8; i += 1) {
    const step = EIGHT_ROUND_WIN_SCRIPT[i];
    res3 = playAntokibaRpsRound(curState, step.hand, { random: () => step.rand, now: t3 + (i + 1) * 1000 });
    assert.equal(res3.roundResult.result, "win", `stage 3 round ${i + 1} should win`);
    curState = res3.state;
  }
  assert.equal(res3.wonTournament, true);
  assert.equal(res3.reward?.firstClearForStage, true);
  assert.equal(res3.reward?.canonCardId, ANTOKIBA_CANON_PRIZE_CARD_ID);
  assert.equal(res3.reward?.stereoCardId, ANTOKIBA_STEREO_PRIZE_CARD_ID);
  assert.equal(ANTOKIBA_STEREO_PRIZE_CARD_ID, "083");

  // Eliminated on loss
  const fresh = startAntokibaRpsMatch(res3.state, t3 + 20_000 + MAP_RETRY_INTERVAL_MS);
  const lost = playAntokibaRpsRound(fresh.state, "scissors", { random: () => 0.05, now: t3 + 21_000 + MAP_RETRY_INTERVAL_MS });
  assert.equal(lost.roundResult.result, "lose");
  assert.equal(lost.match.status, "eliminated");
});

test("end-to-end adventure-actions: 3-stage RPS (083) & Dodgeball (002) plus Dorias (025) and Limeiro (000) unlock all stereo rewards and achievements", () => {
  const bookState: Record<string, any> = emptyBookState();
  bookState.unlockedPacks = ["relic"];
  // Provide all 97 non-000/083/002 slot cards so winning RPS (083) + Dodgeball (002) hits 99/100 and auto-unlocks Limeiro!
  let collection: Record<string, number> = { "022|normal": 1, "025|alt": 1 };
  for (const c of CARD_CATALOG) {
    if (c.type === "slot" && c.id !== "022" && c.id !== "025" && c.id !== "083" && c.id !== "002" && c.id !== "000") {
      collection[`${c.id}|normal`] = 1;
    }
  }
  let coins = 50;
  let now = 1_760_000_000_000;
  bookState.islandMap = unlockIslandMapState(null, now, "antokiba_rps");
  bookState.islandMap = unlockIslandMapState(bookState.islandMap, now, "soufrabi_dodgeball");
  bookState.islandMap = unlockIslandMapState(bookState.islandMap, now, "dorias_casino");

  const call = (route: string, body: Record<string, unknown>, randomVal = 0.05): Record<string, any> => {
    const out: Record<string, any> = applyAdventureAction(route, body, {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins,
      luck: 0,
      paidPacksCount: 2,
      now,
      random: () => randomVal,
    });
    coins += out.coinDelta;
    collection = applyCollectionDelta(collection, out.collectionDelta);
    return out;
  };

  // 1. Antokiba Daily RPS Stage 1 (5 rounds -> 083 normal), Stage 2 (7 rounds -> 083 alt), Stage 3 (8 rounds -> 083 stereo)
  call("map/rps-start", { stage: 1 });
  let rpsWin: Record<string, any> = {};
  for (const step of EIGHT_ROUND_WIN_SCRIPT.slice(0, 5)) {
    rpsWin = call("map/rps-play", { hand: step.hand }, step.rand);
  }
  assert.equal(rpsWin.response.wonTournament, true);
  assert.equal(collection["083|normal"], 1, "Stage 1 grants 083 normal");
  assert.equal(collection["083|alt"] || 0, 0, "Stage 1 does not grant alt");
  assert.ok(bookState.islandMap.achievements.includes("antokiba_rps_champion"));

  now += MAP_RETRY_INTERVAL_MS;
  call("map/rps-start", { stage: 2 });
  for (const step of EIGHT_ROUND_WIN_SCRIPT.slice(0, 7)) {
    rpsWin = call("map/rps-play", { hand: step.hand }, step.rand);
  }
  assert.equal(rpsWin.response.wonTournament, true);
  assert.equal(collection["083|alt"], 1, "Stage 2 grants 083 alt");
  assert.equal(bookState.catalogStereoUnlocked.includes("083"), false, "Stage 2 does not unlock stereo yet");

  now += MAP_RETRY_INTERVAL_MS;
  call("map/rps-start", { stage: 3 });
  for (const step of EIGHT_ROUND_WIN_SCRIPT) {
    rpsWin = call("map/rps-play", { hand: step.hand }, step.rand);
  }
  assert.equal(rpsWin.response.wonTournament, true);
  assert.ok(bookState.catalogStereoUnlocked.includes("083"), "Stage 3 unlocks unique map-exclusive 083 stereo");

  // Repeat Stage 3 win -> +25 coins, no duplicate stereo grant
  const coinsBeforeRepeat = coins;
  const altCountBeforeRepeat = collection["083|alt"];
  now += MAP_RETRY_INTERVAL_MS;
  call("map/rps-start", { stage: 3 });
  let rpsRepeat: Record<string, any> = {};
  for (const step of EIGHT_ROUND_WIN_SCRIPT) {
    rpsRepeat = call("map/rps-play", { hand: step.hand }, step.rand);
  }
  assert.equal(rpsRepeat.response.reward.firstClearForStage, false);
  assert.equal(coins - coinsBeforeRepeat, ANTOKIBA_REPEAT_WIN_COINS);
  assert.equal(collection["083|alt"], altCountBeforeRepeat);

  // 2. Soufrabi Action Dodgeball Stage 1 (3 waves -> 002 normal) -> Stage 2 (4 waves -> 002 alt) -> Stage 3 (5 waves -> 002 stereo)
  for (const [stage, waves] of [[1, 3], [2, 4], [3, 5]] as const) {
    call("map/minigame-start", { siteId: "soufrabi_dodgeball", stage });
    let dbWin: Record<string, any> = {};
    for (let w = 0; w < waves; w += 1) {
      dbWin = call("map/minigame-play", { siteId: "soufrabi_dodgeball", choice: "wave_clear" });
    }
    assert.equal(dbWin.response.won, true, `Dodgeball stage ${stage} clears in ${waves} waves`);
    now += MAP_RETRY_INTERVAL_MS;
  }
  assert.equal(collection["002|normal"], 1, "Dodgeball Stage 1 grants 002 normal");
  assert.ok(bookState.catalogAltUnlocked.includes("002"), "Dodgeball Stage 2 unlocks 002 alt");
  assert.ok(bookState.catalogStereoUnlocked.includes("002"), "Dodgeball Stage 3 unlocks 002 stereo");
  assert.ok(bookState.islandMap.achievements.includes("soufrabi_dodgeball_king"));

  // 3. Dorias Risky Dice -> Paladin shield absorbs face 20, then 3 Great Luck wins -> unique map-exclusive 025 Stereo!
  call("map/minigame-start", { siteId: "dorias_casino" });
  const shielded = call("map/minigame-play", { siteId: "dorias_casino", choice: "safe_roll" }, 0.99);
  assert.equal(shielded.response.roundLog.outcome, "shielded");
  assert.equal(shielded.response.match.round, 1, "Paladin shield keeps player on round 1");
  call("map/minigame-play", { siteId: "dorias_casino", choice: "bold_roll" }, 0.2);
  call("map/minigame-play", { siteId: "dorias_casino", choice: "bold_roll" }, 0.4);
  const diceWin = call("map/minigame-play", { siteId: "dorias_casino", choice: "bold_roll" }, 0.6);
  assert.equal(diceWin.response.won, true);
  assert.ok(bookState.catalogStereoUnlocked.includes("025"), "unlocks map-exclusive 025 Risky Dice stereo");
  assert.ok(bookState.islandMap.achievements.includes("dorias_lucky_roller"));

  // 4. Limeiro Castle Quiz -> 5 right answers from expanded bank -> 000 Ruler's Blessing SS★ Stereo + achievement
  const quizStart = call("map/minigame-start", { siteId: "limeiro_quiz" }, 0.25);
  const qIds: string[] = quizStart.response.match.questionIds;
  assert.equal(qIds.length, LIMEIRO_QUIZ_ROUNDS);
  assert.equal(new Set(qIds).size, LIMEIRO_QUIZ_ROUNDS, "quiz questions must be distinct");
  let quizRes: Record<string, any> = {};
  for (const qid of qIds) {
    const q = LIMEIRO_QUIZ_BANK.find((item) => item.id === qid)!;
    quizRes = call("map/minigame-play", { siteId: "limeiro_quiz", choice: q.answerId });
  }
  assert.equal(quizRes.response.won, true);
  assert.ok(bookState.catalogStereoUnlocked.includes("000"), "unlocks 000 Ruler's Blessing stereo");
  assert.ok(bookState.islandMap.achievements.includes("limeiro_quiz_scholar"));

  // Reloading via prepareBookState preserves all 4 achievements and all 4 stereo unlocks!
  const reloaded: Record<string, any> = prepareBookState(bookState, {
    collection,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(reloaded.bookState.islandMap.achievements.length, 4);
  for (const sid of ["083", "002", "025", "000"]) {
    assert.ok(reloaded.bookState.catalogStereoUnlocked.includes(sid), `${sid} survives reload`);
  }
  // Legacy save that earned dorias_lucky_roller before 025 became stereo auto-backfills 025 stereo on load!
  const legacyDorias: Record<string, any> = emptyBookState();
  legacyDorias.islandMap = {
    ...unlockIslandMapState(null, now, "dorias_casino"),
    achievements: ["dorias_lucky_roller"],
  };
  const backfilled: Record<string, any> = prepareBookState(legacyDorias, {
    collection: { "022|normal": 1 },
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.ok(backfilled.bookState.catalogStereoUnlocked.includes("025"), "legacy dorias_lucky_roller backfills 025 stereo");
  const advView: Record<string, any> = buildAdventureView({
    bookState: reloaded.bookState,
    collection,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins,
    now,
  } as Record<string, any>);
  assert.equal(advView.islandMap.discoveredCount, 4);
  assert.equal(advView.islandMap.achievements.filter((a: any) => a.earned).length, 4);
});

test("Golden Scales (011) activates ONLY when carried in Book! activeDeck and is strictly sealed on the final round", () => {
  const map = unlockIslandMapState(null, 1_760_000_000_000, "antokiba_rps");
  // Owning 1015 alone NEVER enables Golden Scales
  assert.equal(buildIslandMapView(map, { ownedCardIds: new Set(["1015"]), activeDeck: ["022"] }).hasGoldenScales, false);
  // Owning 011 in binder without equipping it in Book! activeDeck NEVER enables Golden Scales
  assert.equal(buildIslandMapView(map, { ownedCardIds: new Set(["011"]), activeDeck: ["022"] }).hasGoldenScales, false);
  // Carrying 011 in Book! activeDeck enables Golden Scales!
  assert.equal(buildIslandMapView(map, { ownedCardIds: new Set(["011"]), activeDeck: ["022", "011"] }).hasGoldenScales, true);

  // Round 1 of 5 (non-final): base 78%, with Golden Scales 90%
  assert.equal(pickOpponentRpsHand({ round: 1, totalRounds: 5, drawsInRound: 0, lastPlayerHand: null }, () => 0.77), "rock");
  assert.notEqual(pickOpponentRpsHand({ round: 1, totalRounds: 5, drawsInRound: 0, lastPlayerHand: null }, () => 0.85), "rock");
  assert.equal(
    pickOpponentRpsHand({ round: 1, totalRounds: 5, drawsInRound: 0, lastPlayerHand: null }, () => 0.85, { hasGoldenScales: true }),
    "rock",
  );
  // Final round (round === totalRounds): Golden Scales is SEALED by 1025 暗幕 (zero Scales accuracy bonus!)
  const sealedFinal = pickOpponentRpsHand(
    { round: 8, totalRounds: 8, drawsInRound: 1, lastPlayerHand: "rock" },
    () => 0.8,
    { hasGoldenScales: true },
  );
  const unbuffedFinal = pickOpponentRpsHand(
    { round: 8, totalRounds: 8, drawsInRound: 1, lastPlayerHand: "rock" },
    () => 0.8,
    { hasGoldenScales: false },
  );
  assert.equal(sealedFinal, unbuffedFinal, "final round ignores Golden Scales buff due to 1025 seal");
});

test("each venue cools down after a loss; the same round can resume but never reroll", () => {
  const now = 1_800_000_000_000;
  const all = unlockIslandMapState(null, now, "all");
  const other = unlockIslandMapState(null, now, "antokiba_rps");
  assert.throws(() => startMapMinigameMatch(other, "dorias_casino"), { code: "MAP_SITE_LOCKED" });
  assert.throws(() => startAntokibaRpsMatch(null, now), { code: "MAP_SITE_LOCKED" });
  assert.throws(() => playAntokibaRpsRound(all, "rock"), { code: "MAP_MATCH_INACTIVE" });
  for (const siteId of ["soufrabi_dodgeball", "dorias_casino", "limeiro_quiz"] as const) {
    const started = startMapMinigameMatch(all, siteId, { now, random: () => 0.1 });
    const resume = startMapMinigameMatch(started.state, siteId, { now: now + 100, random: () => 0.9 });
    assert.deepEqual(resume.match, started.match);
    assert.equal(resume.state.minigames[siteId]?.plays, 1);
    assert.equal(resume.cost, 0);
    const question = LIMEIRO_QUIZ_BANK.find(q => q.id === started.match.questionIds[0]);
    const choice = siteId === "soufrabi_dodgeball" ? "defeat" : siteId === "dorias_casino"
      ? "bold_roll" : question!.options.find(o => o.id !== question!.answerId)!.id;
    const lost = playMapMinigameStep(started.state, siteId, choice, { now, random: () => 0.99 });
    assert.equal(lost.match.status, "eliminated");
    assert.throws(() => playMapMinigameStep(lost.state, siteId, choice, { now }), { code: "MAP_MATCH_INACTIVE" });
    const offer = mapRetryOffer(siteId, lost.match, now)!;
    assert.equal(offer.freeAt, now + 600_000);
    assert.equal(offer.cost, siteId === "dorias_casino" ? 80 : 60);
    assert.ok(offer.cost > ANTOKIBA_REPEAT_WIN_COINS);
    assert.throws(() => startMapMinigameMatch(lost.state, siteId, { now: offer.freeAt - 1 }), { code: "MAP_COOLDOWN" });
    assert.equal(startAntokibaRpsMatch(lost.state, now).cost, 0, "cooldown belongs only to the finished site");
    const retry = { retryFinishedAt: now, expectedCost: offer.cost };
    assert.throws(() => startMapMinigameMatch(lost.state, siteId, { now, retry, coins: 0 }), { code: "INSUFFICIENT_COINS" });
    assert.throws(() => startMapMinigameMatch(lost.state, siteId, {
      now, retry: { ...retry, expectedCost: 1 }, coins: 100,
    }), { code: "MAP_RETRY_STALE" });
    const paid = startMapMinigameMatch(lost.state, siteId, { now, retry, coins: 100 });
    assert.equal(paid.cost, offer.cost);
    assert.equal(paid.state.minigames[siteId]?.plays, 2);
    assert.equal(paid.match.status, "active");
    assert.equal(startMapMinigameMatch(lost.state, siteId, { now: offer.freeAt, retry }).cost, 0);
    assert.equal(startMapMinigameMatch(lost.state, siteId, { now: offer.freeAt }).cost, 0);
  }
});

test("historic wins restore map marks without granting first-clear rewards again", () => {
  const now = 1_800_000_000_000;
  const map = unlockIslandMapState(null, now, "all");
  map.rps.championships = 1;
  map.minigames.soufrabi_dodgeball = { wins: 2, plays: 3, activeMatch: null };
  const view = buildIslandMapView(map);
  assert.deepEqual(view.achievements.filter(a => a.earned).map(a => a.id), [
    "antokiba_rps_champion", "soufrabi_dodgeball_king",
  ]);
  const siteId = "soufrabi_dodgeball";
  const started = startMapMinigameMatch(map, siteId, { now });
  const first = playMapMinigameStep(started.state, siteId, "wave_clear", { now });
  const second = playMapMinigameStep(first.state, siteId, "wave_clear", { now });
  const win = playMapMinigameStep(second.state, siteId, "wave_clear", { now });
  assert.equal(win.reward?.firstTimeChampion, false);
  assert.equal(win.reward?.canonCardId, null);
  assert.equal(win.reward?.coins, ANTOKIBA_REPEAT_WIN_COINS);
  assert.throws(() => startMapMinigameMatch(win.state, siteId, { now }), { code: "MAP_COOLDOWN" });
});

test("99/100 Designated Pocket auto-unlocks Limeiro Castle, enforces legacy compatibility, and supports 110 Royal Exemption", () => {
  const now = 1_810_000_000_000;

  // 1. Legacy compatibility: old save WITHOUT #000 and <99 slots hides premature limeiro_quiz
  const prematureLegacy: Record<string, any> = emptyBookState();
  prematureLegacy.islandMap = {
    ...unlockIslandMapState(null, now - 10_000, "antokiba_rps"),
    unlockedSites: ["masadora_shop", "antokiba_rps", "limeiro_quiz"],
  };
  prematureLegacy.eventGauge = { completedMainStoryIds: ["story_limeiro_quiz"] };
  const preparedHidden: Record<string, any> = prepareBookState(prematureLegacy, {
    collection: { "022|normal": 1, "110|normal": 1 },
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(preparedHidden.bookState.islandMap.unlockedSites.includes("limeiro_quiz"), false);
  assert.equal(preparedHidden.bookState.islandMap.unlockedSites.includes("antokiba_rps"), true);
  assert.equal(preparedHidden.bookState.eventGauge.completedMainStoryIds.includes("story_limeiro_quiz"), false);

  // 2. Legacy compatibility: old save that ALREADY owns #000 keeps #000 and its Limeiro entrance untouched
  const legacyOwner: Record<string, any> = emptyBookState();
  legacyOwner.islandMap = {
    ...unlockIslandMapState(null, now - 10_000, "limeiro_quiz"),
    achievements: ["limeiro_quiz_scholar"],
  };
  const preparedLegacyOwner: Record<string, any> = prepareBookState(legacyOwner, {
    collection: { "022|normal": 1, "000|normal": 1 },
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(preparedLegacyOwner.bookState.islandMap.unlockedSites.includes("limeiro_quiz"), true);
  assert.ok(preparedLegacyOwner.bookState.catalogUnlocked.includes("000"));
  const ownerAdv: Record<string, any> = buildAdventureView({
    bookState: preparedLegacyOwner.bookState,
    collection: { "022|normal": 1, "000|normal": 1 },
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(ownerAdv.rulerSummon.pending, false, "already-earned saves never re-show summons modal");
  assert.equal(ownerAdv.rulerSummon.earned, true);

  // 3. Collecting all 99 non-000 slots (001–099) auto-unlocks Limeiro Castle & raises rulerSummon.pending!
  const all99: Record<string, number> = { "110|normal": 1 };
  for (const id of RULER_QUIZ_REQUIRED_SLOT_IDS) all99[`${id}|normal`] = 1;
  const synced = syncLimeiroMapAccess(createEmptyIslandMapState(), { ownedCardIds: [...RULER_QUIZ_REQUIRED_SLOT_IDS, "110"], now });
  assert.equal(synced.autoUnlockedNow, true);
  assert.equal(synced.slotsCollected, 99);
  assert.equal(synced.state.unlocked, true);
  assert.ok(synced.state.unlockedSites.includes("limeiro_quiz"));

  const book99: Record<string, any> = prepareBookState(
    { ...emptyBookState(), deck: ["110"] },
    { collection: all99, catalog: CARD_CATALOG, catalogById: CARD_CATALOG_BY_ID, now } as Record<string, any>,
  ).bookState;
  assert.ok(book99.islandMap.unlockedSites.includes("limeiro_quiz"));
  const advBeforeAck: Record<string, any> = buildAdventureView({
    bookState: book99,
    collection: all99,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(advBeforeAck.rulerSummon.pending, true);
  assert.equal(advBeforeAck.rulerSummon.hasRulerInvite, true);
  assert.equal(advBeforeAck.islandMap.hasRulerInvite, true);

  const act = (route: string, body: Record<string, unknown>, ts: number, randVal = 0.25): Record<string, any> =>
    applyAdventureAction(route, body, {
      bookState: book99,
      collection: all99,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      now: ts,
      random: () => randVal,
    }) as Record<string, any>;

  // Acknowledging the summons dismisses pending state without locking the map landmark
  act("adventure/ack", { kind: "ruler-summon" }, now);
  const advAfterAck: Record<string, any> = buildAdventureView({
    bookState: book99,
    collection: all99,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>);
  assert.equal(advAfterAck.rulerSummon.pending, false);

  // 4. With 110 Ruler's Invitation active in Book!: 1st wrong answer swaps in a fresh question instead of eliminating; 2nd wrong answer eliminates!
  const startedWith110 = act("map/minigame-start", { siteId: "limeiro_quiz" }, now, 0.15);
  assert.equal(startedWith110.response.match.totalRounds, 10);
  assert.equal(startedWith110.response.match.shieldAvailable, true);
  const firstQid = startedWith110.response.match.questionIds[0];
  const firstQ = LIMEIRO_QUIZ_BANK.find((q) => q.id === firstQid)!;
  const wrongChoice1 = firstQ.options.find((o) => o.id !== firstQ.answerId)!.id;

  const shielded = act("map/minigame-play", { siteId: "limeiro_quiz", choice: wrongChoice1 }, now + 1000, 0.35);
  assert.equal(shielded.response.roundLog.outcome, "shielded");
  assert.equal(shielded.response.ended, false);
  assert.equal(shielded.response.match.round, 1, "stays on round 1 so 10/10 correct answers are still required");
  assert.equal(shielded.response.match.shieldAvailable, false, "exemption is consumed once");
  const replacementQid = shielded.response.match.questionIds[0];
  assert.notEqual(replacementQid, firstQid, "missed question is replaced with a fresh unused question");

  // 2nd wrong answer eliminates immediately
  const repQ = LIMEIRO_QUIZ_BANK.find((q) => q.id === replacementQid)!;
  const wrongChoice2 = repQ.options.find((o) => o.id !== repQ.answerId)!.id;
  const elim = act("map/minigame-play", { siteId: "limeiro_quiz", choice: wrongChoice2 }, now + 2000, 0.35);
  assert.equal(elim.response.ended, true);
  assert.equal(elim.response.won, false);
  assert.equal(elim.response.match.status, "eliminated");

  // Retry after 10 min cooldown, ace all 10 questions -> wins #000 (normal + alt + stereo)!
  const retryAt = now + 2000 + MAP_RETRY_INTERVAL_MS;
  const retryStart = act("map/minigame-start", { siteId: "limeiro_quiz" }, retryAt, 0.25);
  let finalRes: Record<string, any> = {};
  for (let i = 0; i < LIMEIRO_QUIZ_ROUNDS; i += 1) {
    const qid = retryStart.response.match.questionIds[i];
    const q = LIMEIRO_QUIZ_BANK.find((item) => item.id === qid)!;
    finalRes = act("map/minigame-play", { siteId: "limeiro_quiz", choice: q.answerId }, retryAt + (i + 1) * 1000, 0.25);
  }
  assert.equal(finalRes.response.won, true);
  assert.ok(book99.catalogUnlocked.includes("000"));
  assert.ok(book99.catalogAltUnlocked.includes("000"));
  assert.ok(book99.catalogStereoUnlocked.includes("000"));
  assert.ok(book99.islandMap.achievements.includes("limeiro_quiz_scholar"));
});

test("Dorias Casino edge_roll accumulates pot coins, busts on face >= 17, and clears grant #025 EXP resonance", () => {
  const now = 1_760_000_000_000;
  const bookState: Record<string, any> = emptyBookState();
  bookState.islandMap = unlockIslandMapState(null, now, "dorias_casino");
  bookState.deck = ["016", "025"];
  bookState.cardExp = { "025": 4 };
  const collection: Record<string, number> = { "022|normal": 1, "025|normal": 1, "016|normal": 1 };
  let coins = 100;

  const call = (route: string, body: Record<string, unknown>, rand = 0.25, at = now): Record<string, any> => {
    const r: Record<string, any> = applyAdventureAction(route, body, {
      bookState,
      collection,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins,
      now: at,
      random: () => rand,
    } as Record<string, any>);
    coins += r.coinDelta;
    return r;
  };

  // Start and verify edge_roll busts on face 18 (rand = 0.85 -> face 18)
  call("map/minigame-start", { siteId: "dorias_casino" });
  const busted = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.85);
  assert.equal(busted.response.ended, true);
  assert.equal(busted.response.won, false);
  assert.equal(busted.response.roundLog.rollValue, 18);

  // Retry via cooldown and win 3x edge_roll (face 5 <= 16) -> +60 pot coins + #025 EXP +2
  const retryAt = now + MAP_RETRY_INTERVAL_MS;
  const start2 = call("map/minigame-start", { siteId: "dorias_casino" }, 0.2, retryAt);
  assert.equal(start2.response.match.potCoins, 0);
  const r1 = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, retryAt + 1000);
  assert.equal(r1.response.match.potCoins, 20);
  const r2 = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, retryAt + 2000);
  assert.equal(r2.response.match.potCoins, 40);
  const r3 = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, retryAt + 3000);
  assert.equal(r3.response.won, true);
  assert.equal(r3.coinDelta, 60, "edge_roll pot adds +60 bonus coins on clear");
  assert.equal(bookState.cardExp["025"], 9, "casino resonance gives 4 XP and the adjacent advisor adds 1");

  // The resonance follows 025's B/C/D growth curve to 48, and a full card
  // receives neither overflow EXP nor a misleading resonance message.
  const capRetryAt = retryAt + MAP_RETRY_INTERVAL_MS + 5000;
  bookState.cardExp["025"] = 47;
  call("map/minigame-start", { siteId: "dorias_casino" }, 0.2, capRetryAt);
  call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, capRetryAt + 1000);
  call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, capRetryAt + 2000);
  const capped = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, capRetryAt + 3000);
  assert.equal(bookState.cardExp["025"], 48, "the final resonance point reaches 025 max EXP");
  assert.match(String(capped.response.text || ""), /经验 \+1/);

  const maxRetryAt = capRetryAt + MAP_RETRY_INTERVAL_MS + 5000;
  call("map/minigame-start", { siteId: "dorias_casino" }, 0.2, maxRetryAt);
  call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, maxRetryAt + 1000);
  call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, maxRetryAt + 2000);
  const maxed = call("map/minigame-play", { siteId: "dorias_casino", choice: "edge_roll" }, 0.2, maxRetryAt + 3000);
  assert.equal(bookState.cardExp["025"], 48, "a maxed 025 does not gain overflow resonance EXP");
  assert.doesNotMatch(String(maxed.response.text || ""), /025 风险骰子/);
});
