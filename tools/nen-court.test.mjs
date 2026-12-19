import test from "node:test";
import assert from "node:assert/strict";

import { randomFor } from "../experiments/nen-arena/engine.js";
import { RAZOR, SEQUENCES, byId, buttonsFor } from "../experiments/nen-arena/roster.js";
import { GM, PRIZES, normalize, prizes, settle } from "../experiments/nen-arena/progress.js";
import { STOCK, Trial } from "../experiments/nen-arena/trial.js";

function stageWith(moves, overrides = {}) {
  return {
    id: "court-test",
    name: "测试对手",
    face: "test",
    title: "测试场",
    place: "测试场",
    bpm: 60,
    read: 1200,
    combo: 800,
    moves,
    order: moves.map((_, index) => index),
    need: moves.length,
    limit: 3,
    threats: ["steal"],
    band: 0,
    ...overrides,
  };
}

function skillMove(skill, label = skill) {
  return { label, skill, icon: skill };
}

function advanceRally(rally) {
  if (["ready", "breath", "echo", "deal"].includes(rally.phase)) {
    rally.update(rally.until);
    return;
  }

  if (rally.phase === "cue" || rally.phase === "combo") {
    const required = SEQUENCES[rally.move.skill];
    const step = rally.presses.length;
    assert.ok(required?.[step], `missing sequence step for ${rally.move.skill}`);
    assert.equal(
      rally.input(required[step], rally.begin + 0.2),
      true,
      `correct ${rally.move.skill} input should be accepted`,
    );
    return;
  }

  if (rally.phase === "number") {
    assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.2), true);
    return;
  }

  assert.fail(`rally stalled in unexpected phase ${rally.phase}`);
}

function driveToCards(rally, { onOpen = null } = {}) {
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 400) {
    if ((rally.phase === "cue" || rally.phase === "combo") && onOpen) onOpen(rally);
    if (rally.phase === "cards") break;
    advanceRally(rally);
  }
  assert.ok(guard < 400, `${rally.stage.id} did not reach card resolution`);
  assert.equal(rally.phase, "cards");
  return rally;
}

function driveTrialRally(trial, options) {
  return driveToCards(trial.rally(), options);
}

function wrongKey(rally) {
  const required = SEQUENCES[rally.move.skill][rally.presses.length];
  return buttonsFor(rally.stage).find((key) => key !== required);
}

function missToCards(trial) {
  const rally = trial.rally();
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 500) {
    if (rally.phase === "cue" || rally.phase === "combo") {
      assert.equal(rally.input(wrongKey(rally), rally.begin + 0.2), true);
    } else {
      rally.update(rally.until);
    }
  }
  assert.ok(guard < 500, `${rally.stage.id} missed-run stalled`);
  assert.equal(rally.phase, "cards");
  assert.equal(rally.won, false);
  return rally;
}

function findHintSeed(predicate, limit = 100_000) {
  for (let seed = 0; seed < limit; seed += 1) {
    const value = randomFor(seed ^ 0x19c5ad4d)();
    if (predicate(value)) return { seed, value };
  }
  assert.fail("could not find a bounded deterministic hint seed");
}

test("085 spends armor before aura and cannot refresh after a defensive cast", () => {
  const stage = stageWith([skillMove("ren", "蓄气"), skillMove("ren", "满气")], { limit: 1 });
  const trial = new Trial(stage, { gear: "085", seed: 11 });
  const first = driveTrialRally(trial);
  assert.equal(first.aura, 2);
  assert.ok(trial.offer(first));
  assert.ok(trial.cast("1007").attack);
  assert.ok(trial.continue());
  const blocked = missToCards(trial);
  assert.deepEqual(
    blocked.attempts.map((x) => [x.effect, x.absorbed]),
    [
      ["085", true],
      [null, true],
      [null, false],
    ],
  );
  assert.equal(blocked.saved, 2);
  assert.equal(blocked.aura, 0);
  assert.equal(blocked.misses, 1);
  assert.ok(trial.offer(blocked));
  assert.equal(trial.armorUsed, true);
  assert.equal(trial.cast("1003").attack, false);
  assert.ok(trial.continue());
  const next = trial.rally();
  next.update(next.until);
  next.update(next.until);
  assert.equal(next.last.reason, "late");
  assert.equal(next.last.absorbed, false);
  assert.equal(next.misses, 1);
  assert.equal(next.won, false);
});

test("090 helmet rolls the strict seeded boundary once per move and never leaks into guidance", () => {
  const low = findHintSeed((value) => value < 0.2);
  const high = findHintSeed((value) => value >= 0.2);
  assert.ok(low.value < 0.2);
  assert.ok(high.value >= 0.2);

  const oneMove = stageWith([skillMove("ten")]);
  const hinted = new Trial(oneMove, { gear: "090", seed: low.seed });
  const hintedRally = driveTrialRally(hinted);
  assert.equal(hintedRally.attempts[0].hinted, true);

  const unhinted = new Trial(oneMove, { gear: "090", seed: high.seed });
  const unhintedRally = driveTrialRally(unhinted);
  assert.equal(unhintedRally.attempts[0].hinted, false);

  const twoMoves = stageWith([skillMove("gyo", "凝一"), skillMove("gyo", "凝二")]);
  const trial = new Trial(twoMoves, { gear: "090", seed: low.seed });
  const seededRoll = trial.hintRoll;
  let calls = 0;
  trial.hintRoll = () => {
    calls += 1;
    return seededRoll();
  };
  const rally = driveTrialRally(trial);
  assert.equal(calls, 2, "helmet RNG should be sampled once when each move opens");
  assert.deepEqual(
    rally.attempts.map((attempt) => attempt.hinted),
    [true, false],
  );

  const guidedTrial = new Trial(byId("basics"), { gear: "090", seed: low.seed });
  const guidedRoll = guidedTrial.hintRoll;
  let guideCalls = 0;
  guidedTrial.hintRoll = () => {
    guideCalls += 1;
    return guidedRoll();
  };
  const guide = guidedTrial.rally(0, true);
  guide.update(guide.until);
  assert.equal(guide.gear, null);
  assert.equal(guide.hint, false);
  assert.equal(guideCalls, 0, "guided prompts must not consume helmet rolls");
});

test("086 extends only the combo link window by 180 ms", () => {
  const stage = stageWith([skillMove("gyo", "凝")], { combo: 800 });
  const plain = new Trial(stage, { seed: 21 });
  const buffered = new Trial(stage, { gear: "086", seed: 21 });
  const plainRally = plain.rally();
  const bufferedRally = buffered.rally();
  plainRally.update(plainRally.until);
  bufferedRally.update(bufferedRally.until);
  assert.equal(bufferedRally.stage.combo, stage.combo + 180);
  assert.equal(bufferedRally.until - bufferedRally.opened, plainRally.until - plainRally.opened);

  const firstAt = plainRally.begin + 0.1;
  assert.equal(plainRally.input("ren", firstAt), true);
  const lateForPlain = firstAt + (stage.combo + 50) / plainRally.beatMs;
  assert.equal(plainRally.input("ren", lateForPlain), false);
  assert.equal(plainRally.last.reason, "late");

  const bufferedFirst = bufferedRally.begin + 0.1;
  assert.equal(bufferedRally.input("ren", bufferedFirst), true);
  const insideBuffered = bufferedFirst + (stage.combo + 50) / bufferedRally.beatMs;
  assert.equal(bufferedRally.input("ren", insideBuffered), true);
  assert.equal(bufferedRally.won, true);

  const guided = new Trial(byId("sight"), { gear: "086", seed: 22 }).rally(0, true);
  assert.equal(guided.gear, null);
});

test("087 adds one defense card to the shared Trial stock and does not replenish it", () => {
  const trial = new Trial(byId("hisoka"), { tournament: true, gear: "087", seed: 31 });
  assert.equal(trial.stock["1003"], STOCK["1003"] + 1);

  for (let use = 0; use < 2; use += 1) {
    const failed = missToCards(trial);
    assert.equal(trial.offer(failed), true);
    assert.ok(trial.options.includes("1003"));
    const result = trial.cast("1003");
    assert.equal(result.attack, false);
    assert.equal(trial.damage, 0);
    assert.equal(trial.stock["1003"], STOCK["1003"] + 1 - use - 1);
    assert.equal(trial.continue(), true);
  }

  const exhausted = missToCards(trial);
  assert.equal(trial.offer(exhausted), true);
  assert.equal(trial.options.includes("1003"), false);
  assert.equal(trial.cast("1003"), null);
});

test("094 makes the first successful Hatsu steal targetable, exactly once per segment", () => {
  const stage = stageWith([skillMove("hatsu", "发一"), skillMove("hatsu", "发二"), skillMove("hatsu", "发三")]);
  const trial = new Trial(stage, { gear: "094", seed: 41 });
  const rally = driveTrialRally(trial);
  assert.equal(rally.sneak, true);
  assert.deepEqual(
    rally.attempts.map((attempt) => attempt.effect),
    ["094", null, null],
  );
  assert.equal(trial.offer(rally), true);
  assert.equal(trial.waiting.sneak, true);

  const pocket = trial.pocket.slice();
  const target = 2;
  const result = trial.cast("1007", target);
  assert.equal(result.slot, target);
  assert.equal(result.gained, pocket[target]);
  assert.deepEqual(trial.loot, []);
  assert.deepEqual(trial.pocket, pocket);
});

test("083 grants one four-hit streak bonus per segment", () => {
  const stage = stageWith(
    Array.from({ length: 8 }, (_, index) => skillMove("ten", `缠${index + 1}`)),
    { need: 8 },
  );
  const rally = driveTrialRally(new Trial(stage, { gear: "083", seed: 51 }));
  assert.equal(rally.bonus, 1);
  assert.equal(rally.progress, 8);
  assert.equal(rally.hits, 7, "the bonus should finish the segment one hit early");
  assert.equal(rally.streak, 7);
  assert.equal(rally.attempts.filter((attempt) => attempt.effect === "083").length, 1);
});

function driveRazorWave(trial, { checkFinisher = false } = {}) {
  const rally = trial.rally();
  let sawFinisher = false;
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 800) {
    if ((rally.phase === "cue" || rally.phase === "combo") && rally.move === rally.stage.finisher) {
      assert.equal(rally.progress, rally.stage.need - 1);
      sawFinisher = true;
      if (checkFinisher) {
        assert.equal(trial.offer(rally), false, "a live finisher cannot be offered as a card exchange");
        assert.deepEqual(trial.options, []);
        assert.equal(trial.cast("1007", 0), null, "the theft card cannot skip Razor's finisher");
      }

      if (rally.phase === "cue") {
        assert.equal(rally.input("hatsu", rally.begin + 0.2), true);
        assert.equal(rally.last.ok, true);
      } else {
        advanceRally(rally);
      }
    } else {
      advanceRally(rally);
    }
  }
  assert.ok(guard < 800, `Razor wave ${rally.stage.wave} stalled`);
  assert.equal(rally.phase, "cards");
  assert.equal(rally.won, true);
  if (checkFinisher) assert.equal(sawFinisher, true);
  return rally;
}

test("Razor has two phases (dodgeball + GM cards), permits only GM theft, and awards 1 new card on Phase 2 win", () => {
  const trial = new Trial(RAZOR, { seed: 61, gmStolen: [] });
  assert.equal(trial.pocket.length, 3);
  assert.equal(new Set(trial.pocket).size, 3);
  assert.ok(trial.pocket.every((id) => PRIZES.includes(id)));

  // Phase 1: Emitter dodgeball -> promotes into Phase 2 without awarding a GM card yet.
  const wave1 = driveRazorWave(trial);
  assert.equal(wave1.stage.wave, 1);
  assert.equal(trial.offer(wave1), true);
  assert.deepEqual(trial.options, ["1007"]);
  const probe = trial.cast("1007", 0);
  assert.equal(probe.attack, true);
  assert.equal(probe.promoted, true);
  assert.equal(probe.gained, null);
  assert.equal(trial.wins, 1);
  assert.equal(trial.done, false);
  assert.deepEqual(trial.loot, []);
  assert.equal(trial.continue(), true);

  // Phase 2: All 4 GM cards + closing 1-press Hatsu finisher -> steals 1 GM card.
  const wave2 = driveRazorWave(trial, { checkFinisher: true });
  assert.equal(wave2.stage.wave, 2);
  const playedCards = new Set(wave2.attempts.map((a) => a.label));
  for (const expectedLabel of ["排除", "你的气量归零！", "锁住你的气", "秩序"]) {
    assert.ok(playedCards.has(expectedLabel), `Phase 2 should play GM card move "${expectedLabel}"`);
  }
  assert.equal(trial.offer(wave2), true);
  assert.deepEqual(trial.options, ["1007"]);
  const result = trial.cast("1007", 0);
  assert.equal(result.attack, true);
  assert.equal(result.promoted, false);
  assert.equal(result.attempts.length, wave2.attempts.length);
  assert.ok(PRIZES.includes(result.gained));
  assert.deepEqual(wave2.attempts.at(-1).keys, ["hatsu"]);
  assert.equal(trial.wins, 2);
  assert.equal(trial.done, true);
  assert.equal(trial.won, true);
  assert.deepEqual(trial.loot, [result.gained]);

  const settled = settle(normalize({ done: ["basics", "sight", "range", "arena"], wins: ["rookie", "pickpocket", "collector", "forger", "wanderer", "bounty", "bara", "sub", "boss", "tsezguerra", "hisoka", "genthru"], gmStolen: [] }), trial);
  assert.ok(settled.done.includes("razor"));
  assert.deepEqual(prizes(settled), [result.gained]);
});

test("Razor's 1004 defense never steals GM cards, and 4 wins guarantee all 4 unique GM cards", () => {
  const defended = new Trial(RAZOR, { seed: 67, gmStolen: [GM.champion] });
  const failed = missToCards(defended);
  assert.equal(defended.offer(failed), true);
  assert.ok(defended.options.includes("1004"));
  const reflected = defended.cast("1004", 0);
  assert.equal(reflected.attack, false);
  assert.equal(reflected.gained, null);
  assert.deepEqual(defended.loot, []);

  // Even reusing the exact same seed, 4 consecutive victories always yield all 4 distinct GM cards.
  const collected = [];
  for (let win = 0; win < 4; win++) {
    const t = new Trial(RAZOR, { seed: 68, gmStolen: collected });
    const w1 = driveRazorWave(t);
    assert.equal(t.offer(w1), true);
    assert.equal(t.cast("1007", 0).promoted, true);
    assert.equal(t.continue(), true);
    const w2 = driveRazorWave(t, { checkFinisher: true });
    assert.equal(t.offer(w2), true);
    const stolen = t.cast("1007", 0).gained;
    assert.ok(PRIZES.includes(stolen));
    assert.ok(!collected.includes(stolen), `win ${win + 1} must steal an unowned GM card`);
    collected.push(stolen);
  }
  assert.equal(new Set(collected).size, 4);
});

test("Razor misses can be defended, then hard-accepted into a bounded loss", () => {
  const trial = new Trial(RAZOR, { seed: 71 });
  const responseCards = ["1003", "1004", "hard", "hard"];

  for (const card of responseCards) {
    const failed = missToCards(trial);
    assert.equal(trial.offer(failed), true);
    assert.ok(trial.options.includes(card), `${card} should be available after a failed wave segment`);
    const lootBefore = trial.loot.at(-1) || null;
    const result = trial.cast(card, 0);
    assert.equal(result.attack, false);
    if (card === "hard") assert.equal(result.lost, lootBefore);
    if (trial.done) break;
    assert.equal(trial.continue(), true);
  }

  assert.equal(trial.done, true);
  assert.equal(trial.won, false);
  assert.equal(trial.damage, 2);
  assert.deepEqual(trial.loot, []);
  assert.equal(trial.continue(), false);
});

test("a sword bonus cannot cross the final point, and the closing Hatsu is one press", () => {
  const trial = new Trial(RAZOR, { gear: "083", seed: 736 });
  const r1 = driveRazorWave(trial);
  assert.ok(trial.offer(r1));
  assert.equal(trial.cast("1007", 0).promoted, true);
  assert.equal(trial.continue(), true);
  const r2 = driveRazorWave(trial, { checkFinisher: true });
  assert.equal(r2.bonus, 1);
  assert.equal(r2.progress, r2.stage.need);
  assert.deepEqual(r2.attempts.at(-1).keys, ["hatsu"]);
  assert.ok(trial.offer(r2));
  assert.ok(trial.cast("1007", 0));
  assert.ok(trial.won);
});

test("memory hints roll below 20 percent only, without changing the deck or number draws", () => {
  const trial = new Trial(byId("sight"), { seed: 840, gear: "090" });
  const plain = new Trial(byId("sight"), { seed: 840 });
  const rolls = [0.199999, 0.2, 0.20001, 0, 0.99999];
  trial.hintRoll = () => rolls.shift();
  const withHints = trial.rally(),
    without = plain.rally();
  withHints.roll = randomFor(10);
  without.roll = randomFor(10);
  let budget = 128;
  while (withHints.phase !== "cards" && budget-- > 0) {
    assert.equal(withHints.phase, without.phase);
    assert.deepEqual(withHints.quiz, without.quiz);
    assert.equal(withHints.move, without.move);
    advanceRally(withHints);
    advanceRally(without);
  }
  assert.ok(budget > 0);
  assert.deepEqual(
    withHints.attempts.map((a) => a.hinted),
    [true, false, false, true, false],
  );
  assert.deepEqual(rolls, []);
});
