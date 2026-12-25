import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../data/cards.json" with { type: "json" };
import { applyAdventureAction, prepareBookState, buildAdventureView } from "../adventure-actions.js";
import { checkGmEasterEggUnlocks } from "../domain/gm-eggs.ts";
import { resumeTrial } from "../domain/nen-session.js";
import { encodeRally } from "../../experiments/nen-arena/replay.js";
import { PRACTICE_HAND, LOOT_IDS } from "../../experiments/nen-arena/spoils.js";
import { REPLAY_WINDOW } from "../../experiments/nen-arena/trial.js";
import { SEQUENCES, RIVALS } from "../../experiments/nen-arena/roster.js";
import { RECORDS, flawless } from "../../experiments/nen-arena/achievements.js";
import { GM, PRIZES, collected, heistComplete, milestones, prizes } from "../../experiments/nen-arena/progress.js";

const old = {
  tutorial: { step: "done" },
  knownOpponents: ["wandering_hunter"],
  gmUnlocked: [GM.apprentice],
  eventGauge: { completedMainStoryIds: ["story_bisky_trial"] },
  islandMap: {
    unlocked: true,
    gateVersion: 2,
    unlockedSites: ["masadora_shop", "nen_arena"],
    rps: { matchesPlayed: 3, championships: 1 },
    achievements: ["antokiba_rps_champion"],
  },
};
function island(initial = old) {
  const ctx = {
    now: 1839302398000,
    catalog,
    collection: { "022|normal": 1, "1007|normal": 2 },
    coins: 7000,
    random: () => 0.3505,
  };
  let book = prepareBookState(structuredClone(initial), ctx).bookState;
  function request(route, body = {}, advance = 120000) {
    ctx.now += advance;
    // Reopen the normalized state for each operation, exactly as after reloading.
    book = prepareBookState(JSON.parse(JSON.stringify(book)), ctx).bookState;
    const result = applyAdventureAction("arena/" + route, body, { ...ctx, bookState: book });
    assert.equal(result.coinDelta, 0);
    assert.deepEqual(result.collectionDelta, []);
    return result.response;
  }
  function next(attack, card, target = 0) {
    const match = book.nenArena.match;
    const trial = resumeTrial(match);
    const rally = trial.rally();
    for (let i = 0; i < 200 && rally.phase !== "cards"; i++) {
      if (attack && rally.phase === "cue") {
        for (const key of SEQUENCES[rally.move.skill]) assert.ok(rally.input(key, rally.begin + 0.22));
      } else rally.update(rally.until);
    }
    assert.equal(rally.won, attack);
    return { matchId: match.id, turn: trial.turn, taps: encodeRally(rally), card, target };
  }
  function win(stageId, segments) {
    request("start", { stageId });
    for (const id of ["1007", "1021", "1011"].slice(0, segments)) request("turn", next(true, id));
    assert.equal(book.nenArena.match.finished, true);
    return book.nenArena.profile;
  }
  return {
    request,
    next,
    win,
    get book() {
      return book;
    },
    get view() {
      return buildAdventureView({ ...ctx, bookState: book });
    },
  };
}

test("arena authority rejects invalid starts, score claims, early submissions and duplicate payouts", () => {
  const game = island();
  assert.equal(game.view.nenArena.invites.length, 3);
  assert.ok(game.view.nenArena.known.includes("wanderer"));
  const forged = { wins: ["hisoka"], done: ["arena", "razor"], finds: ["001"], clean: ["arena"] };
  assert.deepEqual(game.request("settings", forged).profile.done, []);
  for (const stageId of ["arena", "razor", "hisoka", "missing", "__proto__"])
    assert.throws(() => game.request("start", { stageId }), { code: "ARENA_LOCKED" });
  assert.throws(() => game.request("settings", { gear: "083" }), { code: "ARENA_GEAR" });
  const first = game.request("start", { stageId: "basics", gear: "083" });
  assert.equal(first.match.gear, null);
  const perfect = game.next(true, "1007");
  assert.throws(() => game.request("turn", perfect, 1), { code: "ARENA_TOO_SOON" });
  assert.throws(() => game.request("turn", { ...perfect, taps: [], passed: true }), { code: "ARENA_TAPS" });
  assert.throws(() => game.request("turn", { ...perfect, card: "hard" }), { code: "ARENA_CARD" });
  assert.throws(() => game.request("turn", { ...perfect, turn: 2 }), { code: "ARENA_STALE" });
  const closed = game.request("turn", { ...perfect, ...forged, firstDigit: 0 });
  assert.deepEqual(closed.profile.done, ["basics"]);
  assert.equal(closed.profile.firstDigit, 0);
  const rev = game.book.rev;
  const repeat = game.request("turn", perfect);
  assert.equal(repeat.repeated, true);
  assert.deepEqual(repeat.profile, closed.profile);
  assert.equal(game.book.rev, rev);
  assert.throws(() => game.request("turn", { ...perfect, card: "1011" }), { code: "ARENA_STALE" });
  game.request("start", { stageId: "sight" });
  assert.throws(() => game.request("turn", perfect), { code: "ARENA_STALE" });
  assert.deepEqual(game.book.gmUnlocked, [GM.apprentice]);
  assert.equal(game.book.islandMap.rps.matchesPlayed, 3);
});

test("all three 比斯吉 lessons are replayable without loss debt and pay each first win once", () => {
  const game = island({ ...old, gmUnlocked: [] });
  for (const lesson of ["basics", "sight", "range"]) {
    game.request("start", { stageId: lesson });
    game.request("turn", game.next(false, "hard"));
    const failed = game.request("turn", game.next(false, "hard"));
    assert.equal(failed.match.finished, true);
    assert.equal(failed.profile.done.includes(lesson), false);
    assert.equal(failed.profile.clean?.includes(lesson) ?? false, false);
    assert.equal(failed.profile.rematches?.[lesson], undefined);
    assert.equal(failed.profile.finds?.includes("003") ?? false, false);

    const won = game.win(lesson, 1);
    assert.equal(won.done.includes(lesson), true);
    const firstFinds = [...(won.finds || [])];
    const repeated = game.win(lesson, 1);
    assert.deepEqual(repeated.finds || [], firstFinds);
    assert.equal(new Set(repeated.done).size, repeated.done.length);
  }
  assert.ok(milestones(game.view.nenArena).includes(GM.apprentice));
  assert.deepEqual(game.book.gmUnlocked, []);
});

const withDreamMirror = { tradeShop: { stock: { S03: 1 } } };

test("only Bisky lessons and special arena stages work without S03; regular rivals require S03 Dream Sparring Mirror", () => {
  const g = island({ ...old, knownOpponents: ["rookie", "hisoka"] });
  assert.equal(g.view.nenArena.dreamMirror, false);
  assert.equal(g.request("start", { stageId: "basics" }).match.stageId, "basics");
  assert.equal(g.request("start", { stageId: "hisoka" }).match.stageId, "hisoka");
  assert.throws(() => g.request("start", { stageId: "rookie" }), { code: "ARENA_DREAM_LOCKED" });
  const unlockedGame = island({ ...old, ...withDreamMirror, knownOpponents: ["rookie"] });
  assert.equal(unlockedGame.view.nenArena.dreamMirror, true);
  assert.equal(unlockedGame.request("start", { stageId: "rookie" }).match.stageId, "rookie");
});

test("unlimited practice survives long defenses, reloads, retries and a final targeted win", () => {
  const game = island({ ...old, ...withDreamMirror, knownOpponents: ["rookie"] });
  game.win("basics", 1);
  game.request("settings", { gear: "085" });
  for (const stageId of ["basics", "rookie"]) {
    const spar = stageId === "rookie";
    const start = game.request("start", { stageId, practice: false, checkpoint: { through: 99 } });
    const onScreen = resumeTrial(start.match);
    const before = start.profile.finds || [];
    assert.equal(onScreen.practice, true);
    assert.equal(onScreen.turn, 1);
    assert.deepEqual(onScreen.pocket, PRACTICE_HAND);
    assert.ok(onScreen.pocket.every((id) => !LOOT_IDS.includes(id) && catalog.find(c => c.id === id).rank === "H"));
    for (let i = 1; i <= 2 * REPLAY_WINDOW + 2; i++) {
      const attack = spar && i === 1;
      const card = attack ? "1021" : i === 3 ? "hard" : i % 2 ? "1003" : "1004";
      const r = onScreen.rally();
      while (r.phase !== "cards") {
        if (attack && r.phase === "cue") {
          for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.22));
        } else r.update(r.until);
      }
      assert.ok(onScreen.offer(r));
      const step = { matchId: start.match.id, turn: onScreen.turn, taps: encodeRally(r), card, target: 0 };
      assert.equal(step.turn, i);
      if (i === REPLAY_WINDOW + 1) {
        assert.throws(() => game.request("turn", { ...step, card: "1021" }), { code: "ARENA_CARD" });
        assert.equal(game.book.nenArena.match.checkpoint, undefined);
      }
      const { match } = game.request("turn", { ...step, gained: "081", checkpoint: { wins: 5 } });
      assert.equal(game.request("turn", step).repeated, true);
      assert.equal(match.steps.length, (i - 1) % REPLAY_WINDOW + 1);
      assert.equal((match.checkpoint?.through || 0) + match.steps.length, i);
      const result = onScreen.cast(card);
      assert.equal(result.lost, null);
      assert.ok(onScreen.continue());
      const restored = resumeTrial(match);
      for (const key of ["turn", "wins", "damage", "dealt", "reserve", "aura", "stats", "armorUsed", "pocket", "threat"])
        assert.deepEqual(restored[key], onScreen[key], stageId + " / " + i + " / " + key);
      assert.deepEqual(restored.history.at(-1).gained, result.gained);
      assert.deepEqual(restored.loot, []);
      assert.deepEqual(restored.pocket, PRACTICE_HAND);
      assert.ok(Object.values(restored.stock).every((n) => n === Infinity));
      assert.equal(JSON.stringify(match).includes("stock"), false);
      assert.equal(restored.damage, i >= 3 ? 1 : 0);
    }
    const end = game.next(true, "1021", 2);
    const final = game.request("turn", end);
    assert.equal(final.match.finished, true);
    assert.ok((spar ? final.profile.wins : final.profile.done).includes(stageId));
    assert.deepEqual(final.profile.finds || [], before);
    assert.equal(final.profile.rematches?.[stageId], undefined);
    assert.equal(game.request("turn", end).repeated, true);
    if (spar) assert.ok(!final.profile.clean.includes(stageId));
  }
  assert.deepEqual(game.book.spellsUsed, {});
});

test("practice defeats leave no new debt and do not erase a previous pending prize", () => {
  const game = island({ ...old, ...withDreamMirror, knownOpponents: ["rookie"], nenArena: { profile: {
    journey: true, known: ["rookie"], rematches: { rookie: { n: 1, pending: true, cards: ["081"] } },
  } } });
  game.request("start", { stageId: "rookie" });
  game.request("turn", game.next(true, "1007"));
  game.request("turn", game.next(false, "hard"));
  const failed = game.request("turn", game.next(false, "hard"));
  assert.deepEqual(failed.profile.rematches.rookie, { n: 1, pending: true, cards: ["081"] });
  assert.deepEqual(failed.profile.finds || [], []);
  const won = game.win("rookie", 2);
  assert.deepEqual(won.finds, ["081"]);
  assert.equal(won.rematches.rookie.pending, false);
});

test("an old lesson keeps a reflected prize and the original hand until the next lesson starts", () => {
  const game = island();
  game.request("start", { stageId: "basics" });
  game.request("turn", game.next(false, "1004"));
  delete game.book.nenArena.match.practice;
  const restored = resumeTrial(game.book.nenArena.match);
  assert.equal(restored.practice, false);
  assert.equal(restored.stock["1004"], 0);
  assert.equal(restored.pocket.length, 2);
  assert.ok(LOOT_IDS.includes(restored.loot[0]));
  const final = game.request("turn", game.next(true, "1021", 1));
  assert.ok(final.profile.finds.includes(restored.loot[0]));
  const fresh = game.request("start", { stageId: "basics" });
  assert.deepEqual(resumeTrial(fresh.match).pocket, PRACTICE_HAND);
  assert.deepEqual(fresh.profile.finds, final.profile.finds);
});

test("an old sparring hand keeps its finite stock and pending loot until one successful rematch", () => {
  const game = island({ ...old, ...withDreamMirror, knownOpponents: ["rookie"] });
  game.win("basics", 1);
  game.request("settings", { gear: "085" });
  game.request("start", { stageId: "rookie" });
  game.request("turn", game.next(true, "1021"));
  // A saved pre-practice session has taps and its original seed, no rule flag.
  delete game.book.nenArena.match.practice;
  const original = resumeTrial(game.book.nenArena.match);
  assert.equal(original.practice, false);
  const gained = original.loot[0];
  assert.ok(gained);
  game.request("settings", { gear: null });
  const blocked = game.request("turn", game.next(false, "1003"));
  const resumed = resumeTrial(blocked.match);
  assert.equal(resumed.gear, "085");
  assert.equal(resumed.armorUsed, true);
  assert.equal(resumed.stock["1003"], 0);
  assert.throws(() => game.request("turn", game.next(false, "1003")), { code: "ARENA_CARD" });
  game.request("turn", game.next(false, "hard"));
  const lost = game.request("turn", game.next(false, "hard"));
  assert.equal(lost.profile.rematches.rookie.pending, true);
  assert.deepEqual(lost.profile.rematches.rookie.cards, [gained]);
  assert.ok(!lost.profile.clean.includes("rookie"));
  const reclaimed = game.win("rookie", 2);
  assert.ok(reclaimed.finds.includes(gained));
  assert.equal(reclaimed.rematches.rookie.pending, false);
  assert.ok(reclaimed.clean.includes("rookie"));
  assert.deepEqual(game.win("rookie", 2).rematches.rookie, reclaimed.rematches.rookie);
});

test("only a replayed theft earns an arena GM, Razor unlocks at 166 regular cards, and 4 wins guarantee all 4 cards", () => {
  const allRegularIds = catalog.filter((c) => c.type !== "gm").map((c) => c.id);
  // Everyday passive triggers never grant GM cards.
  const passiveBook = { gmUnlocked: [], stats: { opponentsBanished: 99, cardReforges: 99 } };
  assert.deepEqual(
    checkGmEasterEggUnlocks(passiveBook, { slotOwnedCount: 100, altOwnedCount: 10, auraLinks: [{}, {}, {}] }),
    [],
  );
  assert.deepEqual(passiveBook.gmUnlocked, []);

  // Without all 166 regular cards, even winning arena + all rivals cannot unlock Razor.
  const earlyGame = island({
    ...old, gmUnlocked: [],
    catalogUnlocked: allRegularIds.slice(0, 165),
    knownOpponents: RIVALS.map((stage) => stage.id),
  });
  for (const lesson of ["basics", "sight", "range"]) earlyGame.win(lesson, 1);
  earlyGame.win("arena", 3);
  assert.throws(() => earlyGame.request("start", { stageId: "razor" }), { code: "ARENA_LOCKED" });

  // Once all 166 regular cards are collected, the hidden Lighthouse Boss opens.
  const game = island({
    ...old, ...withDreamMirror, gmUnlocked: [],
    catalogUnlocked: allRegularIds,
    knownOpponents: RIVALS.map((stage) => stage.id),
  });
  for (const lesson of ["basics", "sight", "range"]) game.win(lesson, 1);
  game.request("settings", { gear: "082" });
  game.win("arena", 3);
  for (const rival of RIVALS) game.win(rival.id, 2);
  assert.deepEqual(game.book.gmUnlocked, []);
  assert.deepEqual(milestones(game.view.nenArena), [GM.champion, GM.apprentice, GM.master]);
  assert.equal(collected(game.view.nenArena), false);
  game.request("start", { stageId: "razor" });
  const hand = resumeTrial(game.book.nenArena.match).pocket;
  assert.equal(new Set(hand).size, 3);
  assert.ok(hand.every((id) => PRIZES.includes(id)));

  // Phase 1 win promotes to Phase 2 without awarding a GM card yet.
  const wave1Step = game.next(true, "1007");
  for (const wrong of [{ card: "1021" }, { card: "1011" }, { target: 1 }])
    assert.throws(() => game.request("turn", { ...wave1Step, ...wrong }), { code: "ARENA_CARD" });
  const mid = game.request("turn", wave1Step);
  assert.equal(mid.match.finished, false);
  assert.deepEqual(mid.profile.gmStolen, []);
  assert.deepEqual(game.book.gmUnlocked, []);

  // Phase 2 win steals 1 GM card.
  const wave2Step = game.next(true, "1007");
  const result = game.request("turn", { ...wave2Step, gmStolen: PRIZES, gained: GM.final });
  assert.equal(result.match.finished, true);
  assert.equal(result.profile.gmStolen.length, 1);
  assert.ok(hand.includes(result.profile.gmStolen[0]));
  assert.deepEqual(game.book.gmUnlocked, result.profile.gmStolen);
  assert.equal(heistComplete(result.profile), false);
  assert.equal(collected(result.profile), false);
  assert.equal(game.request("turn", wave2Step).repeated, true);
  assert.equal(game.view.nenArena.gmRepeats, 0);
  assert.ok(flawless(result.profile));
  assert.equal(result.profile.clean.length, RECORDS.length);

  // Even reusing the exact same RNG, 3 more wins (= 4 total) guarantee all 4 unique GM cards.
  for (let i = 0; i < 3; i++) {
    game.request("start", { stageId: "razor" });
    game.request("turn", game.next(true, "1007"));
    const p = game.request("turn", game.next(true, "1007")).profile;
    assert.equal(p.gmStolen.length, i + 2);
    assert.deepEqual(new Set(game.book.gmUnlocked), new Set(prizes(p)));
  }
  assert.ok(heistComplete(game.view.nenArena));
  assert.ok(collected(game.view.nenArena));
  assert.deepEqual(game.view.nenArena.gmStolen, PRIZES);
  assert.equal(game.book.gmUnlocked.length, 4);
  game.request("start", { stageId: "razor" });
  game.request("turn", game.next(true, "1007"));
  game.request("turn", game.next(true, "1007"));
  assert.equal(game.book.gmUnlocked.length, 4);
  assert.deepEqual(game.book.spellsUsed, {});
});

test("legacy GM trophies survive without crediting a theft, old court matches resume under the two-phase rule", () => {
  const profile = { done: ["basics", "sight", "range", "arena", "razor"], wins: RIVALS.map(s => s.id), seen: 3 };
  const game = island({ ...old, gmUnlocked: PRIZES.slice(), nenArena: { profile, match: {
    stageId: "razor", startedAt: 1234, id: "old-court", seed: 35, gear: null, encounters: [], finished: false,
    steps: [{ card: "1007", target: 0, taps: [[["ten", 200]]] }],
  } } });
  assert.deepEqual(prizes(game.view.nenArena), PRIZES);
  assert.ok(collected(game.view.nenArena));
  assert.equal(heistComplete(game.view.nenArena), false);
  const resumed = resumeTrial(game.book.nenArena.match);
  assert.equal(resumed.goal, 2);
  assert.equal(resumed.history.length, 0);
  assert.equal(game.book.nenArena.match.id, "old-court");
  const wave1 = game.request("turn", game.next(true, "1007"));
  assert.equal(wave1.match.finished, false);
  const last = game.request("turn", game.next(true, "1007"));
  assert.deepEqual(last.match.finished, true);
  assert.equal(last.profile.gmStolen.length, 1);
  assert.deepEqual(game.book.gmUnlocked, PRIZES);
  assert.ok(collected(last.profile));
});

test("an interrupted duel retains an old one-error guard row before adopting the new attack values", () => {
  const profile = { known: ["hisoka"], journey: true, done: [] };
  const game = island({ ...old, nenArena: { profile, match: {
    stageId: "hisoka", startedAt: 1234, id: "old-guard", seed: 35, gear: null, finished: false,
    steps: [{ card: "1003", target: 0, taps: [[], []] }],
  } } });
  const restored = resumeTrial(game.book.nenArena.match);
  assert.equal(restored.history.length, 1);
  assert.equal(restored.stock["1003"], 0);
  assert.equal(restored.round, 2);
  const next = game.request("turn", game.next(true, "1007"));
  assert.equal(next.match.legacySteps, 1);
  assert.equal(next.match.steps.length, 2);
  assert.equal(resumeTrial(next.match).wins, 1);
});

test("a returning champion keeps their 17-record seal, while a new save needs the additional rival", () => {
  const profile = {
    done: ["basics", "sight", "range", "arena", "razor"],
    wins: RIVALS.map((s) => s.id).filter((id) => id !== "chrollo"),
    clean: RECORDS.filter((id) => id !== "chrollo"),
    rematches: { sight: { pending: true, cards: ["009"], n: 1 } },
  };
  const legacy = island({ ...old, nenArena: { profile } });
  assert.ok(flawless(legacy.view.nenArena));
  assert.equal(legacy.view.nenArena.legacySeal, true);
  assert.equal(legacy.view.nenArena.clean.length, 17);
  assert.equal(legacy.view.nenArena.rematches?.sight, undefined);
  assert.deepEqual(legacy.view.nenArena.finds, ["009"]);
  assert.ok(!legacy.view.nenArena.known.includes("chrollo"));
  assert.ok(flawless(legacy.request("settings", { read: true }).profile));
  const fresh = island({ ...old, nenArena: { profile: { ...profile, known: profile.wins, journey: true } } });
  assert.equal(flawless(fresh.view.nenArena), false);
});

test("existing saves keep already-unlocked Chrollo, Razor and GM cards without rollback", () => {
  // 1. Already-unlocked Chrollo before meeting Genthru stays playable in Arena.
  const withChrollo = island({
    ...old,
    nenArena: { profile: { journey: true, done: ["basics"], known: ["hisoka", "chrollo"], wins: [] } },
  });
  assert.ok(withChrollo.view.nenArena.known.includes("chrollo"));
  assert.equal(withChrollo.request("start", { stageId: "chrollo" }).match.stageId, "chrollo");

  // 2. Already-defeated Razor + stolen GM cards (even without Antokiba 'arena' or 166/166) never roll back.
  const withRazor = island({
    ...old,
    gmUnlocked: ["-003", "-000"],
    nenArena: {
      profile: {
        journey: true,
        done: ["basics", "sight", "range", "razor"],
        known: ["hisoka"],
        wins: [],
        gmStolen: ["-003"],
      },
    },
  });
  assert.ok(withRazor.view.nenArena.done.includes("razor"));
  assert.deepEqual(withRazor.view.nenArena.gmStolen, ["-003"]);
  assert.deepEqual(withRazor.book.gmUnlocked, ["-003", "-000"]);
  assert.equal(withRazor.request("start", { stageId: "razor" }).match.stageId, "razor");
});
