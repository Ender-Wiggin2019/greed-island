import test from "node:test";
import assert from "node:assert/strict";

import { encodeRally, replayRally } from "../experiments/nen-arena/replay.js";
import { Moves, Rally } from "../experiments/nen-arena/engine.js";
import { ALL, LESSONS, RAZOR, RAZOR_PHASES, RIVALS, SEQUENCES, byId } from "../experiments/nen-arena/roster.js";
import { GM, PRIZES } from "../experiments/nen-arena/progress.js";
import { Trial } from "../experiments/nen-arena/trial.js";

const GEARS = [null, "082", "083", "085", "086", "087", "088", "090", "094"];

function stageWith(skill, overrides = {}) {
  const move = { label: skill, skill, icon: skill };
  return {
    id: "replay-test",
    name: "回放测试",
    title: "回放测试",
    place: "测试场",
    face: "test",
    bpm: 60,
    read: 1200,
    combo: 800,
    moves: [move],
    order: [0],
    need: 1,
    limit: 1,
    band: 0,
    threats: ["steal"],
    ...overrides,
  };
}

function freshRally(stage, { gear = null, seed = 77 } = {}) {
  return new Rally(stage, {
    gear,
    origin: 0,
    bag: new Moves(stage, seed),
    quizSeed: seed + 1,
  });
}

function driveCorrect(rally) {
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 500) {
    if (["ready", "breath", "echo", "deal"].includes(rally.phase)) {
      rally.update(rally.until);
      continue;
    }
    if (rally.phase === "cue" || rally.phase === "combo") {
      const required = SEQUENCES[rally.move.skill];
      const key = required?.[rally.presses.length];
      assert.ok(key, `missing replay key for ${rally.move.skill}`);
      assert.equal(rally.input(key, rally.begin + 0.28), true, `${rally.move.skill} input failed`);
      continue;
    }
    if (rally.phase === "number") {
      assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.28), true, "number input failed");
      continue;
    }
    assert.fail(`rally stalled in ${rally.phase}`);
  }
  assert.ok(guard < 500, `${rally.stage.id} did not reach cards`);
  return rally;
}

function rallyState(rally) {
  return {
    damage: rally.last?.damage ?? 0,
    progress: rally.progress,
    hits: rally.hits,
    won: rally.won,
    aura: rally.aura,
    armorUsed: rally.armorUsed,
    sneak: rally.sneak,
  };
}

function attemptState(rally) {
  return rally.attempts.map(({ label, skill, ok, absorbed, reason, effect, damage, keys }) => ({
    label,
    skill,
    ok,
    absorbed,
    reason,
    effect,
    damage,
    keys,
  }));
}

function assertReplayMatches(source, target, label) {
  const rows = encodeRally(source);
  assert.ok(rows.length > 0, `${label} should produce encoded attempts`);
  const duration = replayRally(target, rows);
  assert.equal(typeof duration, "number", `${label} should replay successfully`);
  assert.ok(duration > 0, `${label} should return a positive duration`);
  assert.deepEqual(rallyState(target), rallyState(source), `${label} state mismatch`);
  assert.deepEqual(attemptState(target), attemptState(source), `${label} attempt mismatch`);
  assert.equal(target.phase, "cards", `${label} should resolve to cards`);
  return rows;
}

function trialState(trial) {
  return {
    dealt: trial.dealt,
    damage: trial.damage,
    wins: trial.wins,
    done: trial.done,
    won: trial.won,
    loot: trial.loot.slice(),
    pocket: trial.pocket.slice(),
    stolenSlot: trial.stolenSlot,
  };
}

function replayTrial(stage, gear, seed, heist = {}) {
  const source = new Trial(stage, { gear, seed, ...heist });
  const mirror = new Trial(stage, { gear, seed, ...heist });
  let round = 0;
  let finalRally = null;

  while (!source.done) {
    round++;
    assert.ok(round < 12, `${stage.id}/${gear || "empty"} trial loop did not settle`);
    const sourceRally = source.rally();
    const replay = mirror.rally();
    finalRally = sourceRally;
    driveCorrect(sourceRally);
    assertReplayMatches(sourceRally, replay, `${stage.id}/${gear || "empty"} rally ${round}`);

    assert.equal(source.offer(sourceRally), true);
    assert.equal(mirror.offer(replay), true);
    assert.deepEqual(trialState(mirror), trialState(source), `${stage.id}/${gear || "empty"} offer ${round}`);
    assert.deepEqual(mirror.options, source.options, `${stage.id}/${gear || "empty"} options ${round}`);

    const card = source.options[0];
    assert.ok(card, `${stage.id}/${gear || "empty"} needs a response card`);
    assert.equal(source.cast(card, 0)?.attack, true, `${stage.id}/${gear || "empty"} source cast failed`);
    assert.equal(mirror.cast(card, 0)?.attack, true, `${stage.id}/${gear || "empty"} replay cast failed`);
    assert.deepEqual(trialState(mirror), trialState(source), `${stage.id}/${gear || "empty"} cast ${round}`);

    if (!source.done) {
      assert.equal(source.continue(), true);
      assert.equal(mirror.continue(), true);
    }
  }
  if (stage.boss)
    assert.deepEqual(
      finalRally.attempts.at(-1).keys,
      ["hatsu"],
      "Razor must replay its closing Hatsu",
    );
  assert.deepEqual(trialState(mirror), trialState(source), `${stage.id}/${gear || "empty"} final state`);
  return source;
}

test("seeded Trial/Rally replays every roster stage and gear, including all Razor boss waves", () => {
  assert.equal(ALL.length, LESSONS.length + RIVALS.length);
  for (const [stageIndex, stage] of ALL.entries()) {
    for (const [gearIndex, gear] of GEARS.entries()) {
      replayTrial(stage, gear, 0x5200 + stageIndex * 97 + gearIndex);
    }
  }

  for (const [gearIndex, gear] of GEARS.entries()) {
    const trial = replayTrial(RAZOR, gear, 0x7100 + gearIndex);
    assert.equal(trial.wins, RAZOR_PHASES.length, `${gear || "empty"} should replay all Razor waves`);
    assert.equal(trial.won, true, `${gear || "empty"} should replay the Razor finish`);
  }

  const forced = replayTrial(RAZOR, null, 0x7200, { gmStolen: [GM.champion], gmRepeats: 2 });
  assert.ok(PRIZES.includes(forced.loot[0]));
  assert.notEqual(forced.loot[0], GM.champion, "two repeats must force a missing administrator card");
});

test("replays an optional ten reinforcement as a wasteful second press", () => {
  const stage = stageWith("ten", { need: 1 });
  const source = freshRally(stage, { seed: 475 });
  source.update(source.until);
  assert.equal(source.input("ten", source.begin + 0.2), true);
  assert.equal(source.input("ren", source.begin + 0.4), true);
  const target = freshRally(stage, { seed: 475 });
  assertReplayMatches(source, target, "ten reinforcement");
  assert.deepEqual(target.attempts[0].keys, ["ten", "ren"]);
  assert.equal(target.attempts[0].waste, true);
});

test("replays wrong, timed-out, and partial combos with the same bounded result", () => {
  const scenarios = [
    {
      name: "wrong key",
      stage: stageWith("ten"),
      play(source) {
        source.update(source.until);
        assert.equal(source.input("zetsu", source.begin + 0.2), true);
      },
    },
    {
      name: "timeout",
      stage: stageWith("ten"),
      play(source) {
        source.update(source.until);
        source.update(source.until);
      },
    },
    {
      name: "partial combo",
      stage: stageWith("gyo"),
      play(source) {
        source.update(source.until);
        assert.equal(source.input("ren", source.begin + 0.2), true);
        source.update(source.until);
      },
    },
  ];

  for (const [index, scenario] of scenarios.entries()) {
    const source = freshRally(scenario.stage, { seed: 400 + index });
    scenario.play(source);
    assert.equal(source.won, false, `${scenario.name} must be a decisive miss`);
    const target = freshRally(scenario.stage, { seed: 400 + index });
    const rows = assertReplayMatches(source, target, scenario.name);
    assert.deepEqual(rows, encodeRally(source), `${scenario.name} encoding should remain stable`);
  }

  const armorStage = stageWith("ten");
  const armorSource = freshRally(armorStage, { gear: "085", seed: 450 });
  armorSource.update(armorSource.until);
  assert.equal(armorSource.input("zetsu", armorSource.begin + 0.2), true);
  while (armorSource.phase !== "cue") armorSource.update(armorSource.until);
  assert.equal(armorSource.input("ten", armorSource.begin + 0.2), true);
  const armorTarget = freshRally(armorStage, { gear: "085", seed: 450 });
  assertReplayMatches(armorSource, armorTarget, "armor-used replay");
  assert.equal(armorSource.armorUsed, true);
  assert.equal(armorTarget.armorUsed, true);

  const sneakMoves = [
    { label: "虚弱", skill: "zetsu", icon: "weak", weak: true },
    { label: "破绽", skill: "hatsu", icon: "target" },
  ];
  const sneakStage = stageWith("zetsu", { need: 2, moves: sneakMoves, order: [0, 1] });
  const sneakSource = freshRally(sneakStage, { gear: "094", seed: 451 });
  driveCorrect(sneakSource);
  const sneakTarget = freshRally(sneakStage, { gear: "094", seed: 451 });
  assertReplayMatches(sneakSource, sneakTarget, "sneak replay");
  assert.equal(sneakSource.sneak, true);
  assert.equal(sneakTarget.sneak, true);
});

test("replays rounded link boundaries and a cue just before its deadline", () => {
  const edgeStage = stageWith("gyo", { combo: 800 });
  const lowerSource = freshRally(edgeStage, { seed: 501 });
  lowerSource.update(lowerSource.until);
  assert.equal(lowerSource.input("ren", lowerSource.begin + 0.2), true);
  assert.equal(lowerSource.input("ren", lowerSource.begin + 42.001 / lowerSource.beatMs), true);
  const lowerTarget = freshRally(edgeStage, { seed: 501 });
  const lowerRows = assertReplayMatches(lowerSource, lowerTarget, "42 ms link edge");
  assert.equal(lowerRows[0][1][1], 42, "the logger should round the accepted 42 ms link");

  const upperSource = freshRally(edgeStage, { seed: 502 });
  upperSource.update(upperSource.until);
  assert.equal(upperSource.input("ren", upperSource.begin + 0.2), true);
  assert.equal(upperSource.input("ren", upperSource.begin + (edgeStage.combo - 0.4) / upperSource.beatMs), true);
  const upperTarget = freshRally(edgeStage, { seed: 502 });
  const upperRows = assertReplayMatches(upperSource, upperTarget, "near combo deadline");
  assert.equal(upperRows[0][1][1], edgeStage.combo, "the logger should round a near-deadline link upward");

  const cueStage = stageWith("ten", { read: 1200 });
  const cueSource = freshRally(cueStage, { seed: 503 });
  cueSource.update(cueSource.until);
  assert.equal(cueSource.input("ten", cueSource.begin + (cueStage.read - 0.4) / cueSource.beatMs), true);
  const cueTarget = freshRally(cueStage, { seed: 503 });
  const cueRows = assertReplayMatches(cueSource, cueTarget, "near cue deadline");
  assert.equal(cueRows[0][0][1], cueStage.read, "the logger should round a near-deadline cue upward");
});

test("invalid or trailing replay rows stay null", () => {
  const stage = stageWith("ten");
  const source = freshRally(stage, { seed: 600 });
  driveCorrect(source);
  const valid = encodeRally(source);
  assert.equal(valid.length, 1);

  const invalidRows = [
    null,
    [],
    [null],
    [["ten"]],
    [["ten", 0, 1]],
    [["ten", "0"]],
    [["ten", -1]],
    [["ten", stage.read + 1]],
    [["not-a-key", 0]],
    [
      ["ten", 0],
      ["ten", 0],
      ["ten", 0],
      ["ten", 0],
    ],
    Array.from({ length: 49 }, () => []),
  ];
  for (const [index, rows] of invalidRows.entries()) {
    assert.equal(replayRally(freshRally(stage, { seed: 600 + index }), rows), null, `invalid rows ${index}`);
  }

  const notReady = freshRally(stage, { seed: 650 });
  notReady.update(notReady.until);
  assert.equal(replayRally(notReady, valid), null, "a replay target must begin in ready phase");

  const guide = new Rally(byId("basics"), {
    guide: true,
    origin: 0,
    bag: new Moves(byId("basics"), 651),
  });
  assert.equal(replayRally(guide, valid), null, "guided rallies cannot be replayed as submitted play");

  const trailingTarget = freshRally(stage, { seed: 652 });
  assert.equal(
    replayRally(trailingTarget, [...valid, [["ten", 0]]]),
    null,
    "trailing rows after a result must be rejected",
  );
});
