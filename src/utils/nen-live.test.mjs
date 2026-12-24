import test from "node:test";
import assert from "node:assert/strict";
import { SPELLS, battleAction, battleView, startBattle } from "../spell-engine.js";
import { firstLiveGear, liveRally } from "../domain/rhythm-battle.js";
import { SEQUENCES, RIVALS } from "../../experiments/nen-arena/roster.js";
import { replayRally } from "../../experiments/nen-arena/replay.js";

const NOW = 1_800_000_000_000;
const LOOT = { id: "loot-1", name: "测试战利品", rank: "B", type: "slot" };
const LOOT_TWO = { id: "loot-2", name: "另一张战利品", rank: "C", type: "slot" };
const CATALOG = new Map([
  ...Object.values(SPELLS).map((spell) => [
    spell.id,
    { id: spell.id, name: spell.name, rank: spell.rank, type: "spell" },
  ]),
  [LOOT.id, LOOT],
  [LOOT_TWO.id, LOOT_TWO],
]);

function makeBook() {
  return {
    bookVersion: 2,
    rulesVersion: 4,
    deck: [],
    cardAffixes: {},
    spellsUsed: {},
    wishesUsed: 0,
    effects: { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null },
    adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 },
    stats: { harvests: 0, battlesWon: 0, eventsDone: 0, newCards: 0 },
    shatteredLog: [],
  };
}

function makeCtx() {
  return {
    now: NOW,
    random: () => 0.123,
    wallet: 500,
    collection: { "1007|normal": 1 },
    owned: new Set(["1007"]),
    catalogById: CATALOG,
    regularCards: [LOOT, LOOT_TWO],
    battleMods: { shields: 1 },
    activeArmory: [{ id: "087" }, { id: "086" }, { id: "085" }],
  };
}

function action(book, kind, extra = {}) {
  const battle = book.adventure.battle;
  return { kind, battleId: battle.id, turn: battle.turn, ...extra };
}

function perfectRows(rally) {
  const rows = [];
  while (rally.won === null) {
    if (rally.phase === "echo") rally.update(rally.until);
    if (rally.phase === "ready" || rally.phase === "breath") rally.update(rally.until);
    assert.equal(rally.phase, "cue");
    const row = [];
    for (const key of SEQUENCES[rally.move.skill]) {
      const delay = rally.phase === "combo" ? 180 : 460;
      assert.equal(rally.input(key, rally.begin + delay / rally.beatMs), true);
      row.push([key, delay]);
    }
    if (rally.phase === "cue" || rally.phase === "combo") rally.update(rally.until);
    if (rally.phase === "number") rally.answer(null, rally.begin);
    assert.equal(rally.phase, "echo");
    rows.push(row);
  }
  return rows;
}

test("live rally resolves all arena rivals and freezes armory order", () => {
  for (const rival of RIVALS) {
    assert.equal(liveRally(rival.id, { seed: 17 }, 1).stage.id, rival.id);
  }
  assert.equal(liveRally("bounty_hunter", { seed: 17 }, 1).stage.id, "bounty");
  assert.equal(liveRally("gang_boss", { seed: 17 }, 1).stage.id, "boss");
  assert.equal(liveRally("arrogant_riverbank_collector", { seed: 17 }, 1).stage.id, "collector");
  assert.equal(liveRally("wandering_hunter", { seed: 17 }, 1).stage.id, "wanderer");
  assert.equal(firstLiveGear([{ id: "087" }, { id: "086" }, { id: "085" }]), "086");
  assert.equal(firstLiveGear([{ id: "085" }, { id: "086" }]), "085");

  const normal = liveRally("pickpocket", { seed: 17 }, 1);
  const buffered = liveRally("pickpocket", { seed: 17, gear: "086" }, 1);
  assert.equal(buffered.stage.combo, normal.stage.combo + 180);
  assert.notEqual(
    liveRally("pickpocket", { seed: 17 }, 1).bag.next(),
    liveRally("pickpocket", { seed: 17 }, 2).bag.next(),
  );
});

test("live rallies accept carried reserve and select exactly one reserve gear", () => {
  assert.equal(firstLiveGear([{ id: "084" }, { id: "095" }]), "084");
  assert.equal(firstLiveGear([{ id: "095" }, { id: "084" }]), "095");

  const plain = liveRally("pickpocket", { seed: 23 }, 1);
  const paladin = liveRally("pickpocket", { seed: 23, gear: "084", reserve: 2 }, 1);
  const cloak = liveRally("pickpocket", { seed: 23, gear: "095", reserve: 2 }, 1);
  const firstOnly = liveRally(
    "pickpocket",
    { seed: 23, gear: firstLiveGear([{ id: "084" }, { id: "095" }]), reserve: 2 },
    1,
  );

  assert.equal(plain.capacity, 3);
  assert.equal(paladin.gear, "084");
  assert.equal(paladin.reserve, 2);
  assert.equal(paladin.capacity, 4);
  assert.equal(cloak.gear, "095");
  assert.equal(cloak.reserve, 2);
  assert.equal(cloak.capacity, 3);
  assert.equal(firstOnly.gear, "084");
  assert.equal(firstOnly.capacity, 4, "084 and 095 must not stack into a fifth reserve point");
  assert.equal(paladin.stage.combo, plain.stage.combo);
  assert.equal(cloak.stage.combo, plain.stage.combo);
});

test("nen-v2 scores a server replay and keeps classic spell economy", () => {
  const book = makeBook();
  const ctx = makeCtx();
  startBattle(book, { npcId: "pickpocket", mode: "magnet" }, ctx);
  const state = book.adventure.battle;
  battleAction(book, action(book, "rhythm_start", { rule: "nen-v2" }), ctx);

  const started = battleView(state, { ...ctx, bookState: book });
  assert.equal(started.rhythm.rule, "nen-v2");
  assert.equal(started.rhythm.gear, "086");
  assert.equal(started.rhythm.armorUsed, false);
  assert.equal(started.rhythm.aura, 0);
  assert.equal(started.player.shields, 1);

  const probe = liveRally(state.npcId, state.rhythm, state.turn);
  const taps = perfectRows(probe);
  const replay = liveRally(state.npcId, state.rhythm, state.turn);
  const durationMs = replayRally(replay, taps);
  ctx.now = state.rhythm.startedAt + durationMs;
  const scored = battleAction(book, action(book, "rhythm_score", { taps }), ctx);
  assert.equal(scored.battle.rhythm.phase, "attack");
  assert.equal(scored.battle.rhythm.score.passed, true);
  assert.equal(scored.battle.rhythm.score.hits, scored.battle.rhythm.score.progress);
  assert.equal(scored.battle.rhythm.score.total, taps.length);

  const used = battleAction(book, action(book, "rhythm_use", { spellId: "1007" }), ctx);
  assert.equal(used.ended, false);
  assert.equal(book.spellsUsed["1007"], 1);
  assert.equal(used.battle.rhythm.phase, "play");
  assert.equal(used.battle.rhythm.history[0].score.progress, taps.length);
  assert.equal(used.battle.player.shields, 1);
});

test("nen-v2 persists replay-derived reserve fields, freezes settings, and rejects stale actions", () => {
  const book = makeBook();
  const ctx = makeCtx();
  ctx.activeArmory = [{ id: "084" }, { id: "095" }, { id: "085" }];
  startBattle(book, { npcId: "pickpocket", mode: "magnet" }, ctx);
  const state = book.adventure.battle;
  battleAction(book, action(book, "rhythm_start", { rule: "nen-v2" }), ctx);

  const started = battleView(state, { ...ctx, bookState: book });
  assert.equal(started.rhythm.gear, "084");
  assert.equal(started.rhythm.capacity, 4);
  assert.equal(started.rhythm.reserve, 4);
  assert.deepEqual(state.rhythm.armory.map((card) => card.id), ["084", "095", "085"]);

  const probe = liveRally(state.npcId, state.rhythm, state.turn);
  const taps = perfectRows(probe);
  const replay = liveRally(state.npcId, state.rhythm, state.turn);
  const durationMs = replayRally(replay, taps);
  assert.equal(typeof durationMs, "number");
  const scoreAction = action(book, "rhythm_score", { taps });

  // A later preset/deck context cannot alter an already-started rhythm duel.
  ctx.activeArmory = [{ id: "095" }];
  ctx.battleMods = { shields: 0 };
  ctx.now = state.rhythm.startedAt + durationMs;
  const scored = battleAction(book, scoreAction, ctx);
  const score = scored.battle.rhythm.score;
  assert.equal(score.guardLoss, replay.guardLoss);
  assert.equal(score.reserve, replay.reserve);
  assert.equal(score.capacity, replay.capacity);
  assert.equal(score.waste, replay.waste);
  assert.equal(score.passed, replay.won === true);
  assert.equal(scored.battle.rhythm.reserve, replay.nextReserve);
  assert.equal(scored.battle.rhythm.capacity, replay.capacity);
  assert.equal(scored.battle.rhythm.gear, "084");
  assert.equal(scored.battle.player.shields, 1, "frozen battle mods must survive a context refresh");
  assert.deepEqual(state.rhythm.armory.map((card) => card.id), ["084", "095", "085"]);

  assert.throws(() => battleAction(book, scoreAction, ctx), { code: "RHYTHM_STALE" });
  assert.equal(state.rhythm.score, score, "a stale score must not mutate the saved score");

  const useAction = action(book, "rhythm_use", { spellId: "1007" });
  const used = battleAction(book, useAction, ctx);
  assert.equal(used.ended, false);
  assert.equal(used.battle.rhythm.reserve, replay.nextReserve);
  const next = liveRally(state.npcId, state.rhythm, state.turn);
  assert.equal(next.reserve, replay.nextReserve, "the next turn must start from the carried nextReserve");
  assert.throws(() => battleAction(book, useAction, ctx), { code: "RHYTHM_STALE" });
  assert.equal(book.spellsUsed["1007"], 1, "a stale retry must not consume the spell twice");
});

// Even with a high-grade loadout, only one Nen bonus can be active. A
// blind selection earned by a weak spot belongs to 窃盗 alone.
test("nen-v2 sneak only opens a hidden target for 1007, and expires on use", () => {
  const book = makeBook();
  const ctx = makeCtx();
  ctx.activeArmory = [{ id: "094" }, { id: "083" }];
  ctx.collection["1021|normal"] = 1;
  ctx.owned.add("1021");
  startBattle(book, { npcId: "pickpocket", mode: "magnet" }, ctx);
  const battle = book.adventure.battle;
  battle.pouch.cards = [LOOT, LOOT_TWO].map((c) => ({ ...c, variant: "normal", revealed: false }));
  battleAction(book, action(book, "rhythm_start", { rule: "nen-v2" }), ctx);
  const game = liveRally(battle.npcId, battle.rhythm, battle.turn);
  const taps = perfectRows(game);
  ctx.now += 60000;
  const scored = battleAction(book, action(book, "rhythm_score", { taps }), ctx);
  assert.equal(scored.battle.rhythm.gear, "094");
  assert.equal(scored.battle.rhythm.sneak, true);
  assert.ok(scored.battle.pouch.cards[1].hidden);
  assert.throws(
    () => battleAction(book, action(book, "rhythm_use", { spellId: "1021", targetPouchIndex: 1 }), ctx),
    { code: "RHYTHM_TARGET" },
  );
  const cast = battleAction(book, action(book, "rhythm_use", { spellId: "1007", targetPouchIndex: 1 }), ctx);
  const history = cast.battle?.rhythm.history ?? cast.outcome.rhythm.history;
  assert.equal(history[0].gained[0].id, LOOT_TWO.id);
  assert.equal(book.spellsUsed["1007"], 1);
  assert.equal(book.spellsUsed["1021"], undefined);
  if (cast.battle) assert.equal(cast.battle.rhythm.sneak, false);
});

test("Nen: 1039 can carry loot away between phrases without a counterattack or a win", () => {
  for (const phase of ["attack", "guard"]) {
    const book = makeBook();
    const ctx = makeCtx();
    ctx.collection["1039|normal"] = 1;
    ctx.owned.add("1039");
    startBattle(book, { npcId: "bounty_hunter" }, ctx);
    const state = book.adventure.battle;
    battleAction(book, action(book, "rhythm_start", { rule: "nen-v2" }), ctx);
    const r = state.rhythm;
    r.phase = phase;
    r.score = { passed: phase === "attack", hits: 3, total: 4 };
    assert.ok(!battleView(state, { ...ctx, bookState: book }).rhythm.choices.includes("1039"));
    state.loot.coins = 16;
    assert.ok(battleView(state, { ...ctx, bookState: book }).rhythm.choices.includes("1039"));
    const escaped = battleAction(book, action(book, "rhythm_use", { spellId: "1039" }), ctx);
    assert.equal(escaped.outcome.result, "escaped");
    assert.equal(escaped.outcome.coins, 16);
    assert.equal(escaped.outcome.rhythm.history.at(-1).effect, "escape");
    assert.equal(escaped.delta.accompanyBonus, 50);
    assert.equal(book.spellsUsed["1039"], 1);
    assert.equal(book.stats.battlesWon, 0);
  }
});
