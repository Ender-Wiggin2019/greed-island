import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../data/cards.json" with { type: "json" };
import { applyAdventureAction, prepareBookState, buildAdventureView } from "../adventure-actions.js";
import { resumeTrial } from "../domain/nen-session.js";
import { encodeRally } from "../../experiments/nen-arena/replay.js";
import { SEQUENCES, RIVALS } from "../../experiments/nen-arena/roster.js";
import { RECORDS, flawless } from "../../experiments/nen-arena/achievements.js";
import { GM, prizes } from "../../experiments/nen-arena/progress.js";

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
    return { matchId: match.id, turn: match.steps.length + 1, taps: encodeRally(rally), card, target };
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
  assert.ok(game.book.gmUnlocked.includes(GM.apprentice));
});

test("a rematch recovers lost training loot only once and uses the saved loadout throughout", () => {
  const game = island({ ...old, knownOpponents: ["rookie"] });
  game.win("basics", 1);
  game.request("settings", { gear: "085" });
  game.request("start", { stageId: "rookie" });
  const won = game.request("turn", game.next(true, "1021"));
  const gained = resumeTrial(won.match).loot[0];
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

test("all v2 lessons, rivals, tournament and hidden waves award the four unique GM cards and no borrowed stock", () => {
  const game = island({
    ...old,
    tutorial: { step: "done" },
    gmUnlocked: [],
    // Hosted rivals are event discoveries. Seed all of those encounters so
    // this end-to-end award test can visit every stage without making a win
    // silently unlock the next NPC.
    knownOpponents: RIVALS.map((stage) => stage.id),
  });
  for (const lesson of ["basics", "sight", "range"]) game.win(lesson, 1);
  assert.deepEqual(game.book.gmUnlocked, [GM.apprentice]);
  game.request("settings", { gear: "082" });
  game.win("arena", 3);
  assert.ok(game.book.gmUnlocked.includes(GM.champion));
  for (const rival of RIVALS) game.win(rival.id, 2);
  assert.deepEqual(game.book.gmUnlocked, [GM.apprentice, GM.champion, GM.master]);
  assert.ok(!game.book.gmUnlocked.includes(GM.final));
  const finale = game.win("razor", 3);
  assert.ok(flawless(finale));
  assert.equal(finale.clean.length, RECORDS.length);
  assert.deepEqual(new Set(game.book.gmUnlocked), new Set(prizes(finale)));
  assert.equal(game.book.gmUnlocked.length, 4);
  game.win("razor", 3);
  assert.equal(game.book.gmUnlocked.length, 4);
  assert.deepEqual(game.book.spellsUsed, {});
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
