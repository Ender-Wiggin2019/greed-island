import test from "node:test";
import assert from "node:assert/strict";

import { RAZOR_PHASES, RIVALS, SEQUENCES, byId, buttonsFor } from "../experiments/nen-arena/roster.js";
import { Rally } from "../experiments/nen-arena/engine.js";
import { Trial } from "../experiments/nen-arena/trial.js";

function stageWith(skill, overrides = {}) {
  const move = { label: skill, skill, icon: skill };
  return {
    id: "damage-test",
    name: "伤害测试",
    title: "伤害测试",
    place: "测试场",
    face: "test",
    bpm: 60,
    read: 1200,
    combo: 800,
    moves: [move],
    order: [0],
    need: 10,
    limit: 3,
    band: 0,
    threats: ["steal"],
    ...overrides,
  };
}

function open(rally) {
  rally.update(rally.until);
  assert.equal(rally.phase, "cue");
}

function completeMove(rally, { answerNumber = true } = {}) {
  const required = SEQUENCES[rally.move.skill];
  assert.ok(required, `missing sequence for ${rally.move.skill}`);
  for (const key of required) {
    assert.equal(rally.input(key, rally.begin + 0.2), true, `${rally.move.skill} should accept ${key}`);
  }
  if (rally.phase === "number") {
    if (answerNumber) assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.2), true);
    else rally.update(rally.until);
  }
}

function driveToCards(rally, { answerNumber = true } = {}) {
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 500) {
    if (["ready", "breath", "echo", "deal"].includes(rally.phase)) rally.update(rally.until);
    else if (rally.phase === "cue" || rally.phase === "combo") completeMove(rally, { answerNumber });
    else if (rally.phase === "number") {
      if (answerNumber) assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.2), true);
      else rally.update(rally.until);
    } else assert.fail(`rally stalled in ${rally.phase}`);
  }
  assert.ok(guard < 500, `${rally.stage.id} did not reach cards`);
  return rally;
}

function wrongToCards(rally) {
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 500) {
    if (["ready", "breath", "echo", "deal"].includes(rally.phase)) rally.update(rally.until);
    else if (rally.phase === "cue" || rally.phase === "combo") {
      const required = SEQUENCES[rally.move.skill][rally.presses.length];
      const wrong = buttonsFor(rally.stage).find((key) => key !== required);
      assert.ok(wrong, `no wrong key for ${rally.move.skill}`);
      assert.equal(rally.input(wrong, rally.begin + 0.2), true);
    } else if (rally.phase === "number") rally.update(rally.until);
    else assert.fail(`rally stalled in ${rally.phase}`);
  }
  assert.ok(guard < 500, `${rally.stage.id} miss-run did not reach cards`);
  return rally;
}

function playRazorWaves(trial) {
  const responseCards = ["1007", "1021", "1011"];
  const waves = [];
  for (let index = 0; index < RAZOR_PHASES.length; index += 1) {
    const rally = driveToCards(trial.rally());
    assert.equal(rally.won, true, `Razor wave ${index + 1} should be won`);
    waves.push(rally);
    assert.equal(trial.offer(rally), true);
    assert.equal(trial.cast(responseCards[index], 0).attack, true);
    if (index < RAZOR_PHASES.length - 1) assert.equal(trial.continue(), true);
  }
  return waves;
}

test("rival HP scales from 4 through 10 and expert rivals have a two-error limit", () => {
  assert.deepEqual(
    RIVALS.map(({ need }) => need),
    [4, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10],
  );
  assert.ok(RIVALS.slice(7).every(({ limit }) => limit === 2));
});

test("Razor uses 10, 11, 12 HP and limits errors to 2, 2, 1", () => {
  assert.deepEqual(
    RAZOR_PHASES.map(({ need }) => need),
    [10, 11, 12],
  );
  assert.deepEqual(
    RAZOR_PHASES.map(({ limit }) => limit),
    [2, 2, 1],
  );
});

test("088 adds two damage only to Hatsu, while 082 adds one to Gyo, Ken, and En", () => {
  const skills = ["ten", "zetsu", "ren", "hatsu", "gyo", "ken", "en", "return"];
  for (const skill of skills) {
    const hatsu = new Rally(stageWith(skill), { gear: "088" });
    open(hatsu);
    completeMove(hatsu);
    assert.equal(hatsu.last.damage, skill === "hatsu" ? 3 : 1, `088 damage for ${skill}`);

    const chase = new Rally(stageWith(skill), { gear: "082" });
    open(chase);
    completeMove(chase);
    assert.equal(chase.last.damage, ["gyo", "ken", "en"].includes(skill) ? 2 : 1, `082 damage for ${skill}`);
  }
});

test("083 grants one three-streak bonus per segment and does not boost a partial combo", () => {
  const stage = stageWith("ten", { need: 8 });
  const trial = new Trial(stage, { gear: "083" });
  for (let segment = 0; segment < 2; segment += 1) {
    const rally = driveToCards(trial.rally());
    assert.deepEqual(
      rally.attempts.slice(0, 3).map(({ damage }) => damage),
      [1, 1, 2],
    );
    assert.equal(rally.bonus, 1);
    assert.equal(rally.hits, 7);
    assert.equal(rally.progress, 8);
    assert.equal(trial.offer(rally), true);
    assert.equal(trial.cast("1007", 0).attack, true);
    if (segment === 0) assert.equal(trial.continue(), true);
  }

  const partial = new Rally(stageWith("gyo"), { gear: "082" });
  open(partial);
  assert.equal(partial.input("ren", partial.begin + 0.2), true);
  assert.equal(partial.input("ten", partial.begin + 0.2), true);
  assert.equal(partial.last.ok, false);
  assert.equal(partial.last.damage, 0);
  assert.equal(partial.bonus, 0);
  assert.equal(partial.hits, 0);
});

test("bonus damage is clamped to remaining HP instead of overkilling a segment", () => {
  const hatsu = new Rally(stageWith("hatsu", { need: 2 }), { gear: "088" });
  open(hatsu);
  completeMove(hatsu);
  assert.equal(hatsu.last.damage, 2);
  assert.equal(hatsu.bonus, 1);
  assert.equal(hatsu.progress, 2);

  const gyo = new Rally(stageWith("gyo", { need: 2 }), { gear: "082" });
  open(gyo);
  completeMove(gyo);
  assert.equal(gyo.last.damage, 2);
  assert.equal(gyo.bonus, 1);
  assert.equal(gyo.progress, 2);

  const streak = new Trial(stageWith("ten", { need: 3 }), { gear: "083" }).rally();
  driveToCards(streak);
  assert.deepEqual(
    streak.attempts.map(({ damage }) => damage),
    [1, 1, 1],
  );
  assert.equal(streak.bonus, 0);
  assert.equal(streak.progress, 3);
});

test("errors, absorbed errors, and guided prompts deal no damage", () => {
  const error = new Rally(stageWith("ten"));
  open(error);
  assert.equal(error.input("zetsu", error.begin + 0.2), true);
  assert.equal(error.last.damage, 0);
  assert.equal(error.attempts[0].damage, 0);

  const armor = new Rally(stageWith("ten"), { gear: "085" });
  open(armor);
  assert.equal(armor.input("zetsu", armor.begin + 0.2), true);
  assert.equal(armor.last.absorbed, true);
  assert.equal(armor.last.damage, 0);
  assert.equal(armor.saved, 1);

  const aura = new Rally(stageWith("ten"), { aura: 2 });
  open(aura);
  assert.equal(aura.input("zetsu", aura.begin + 0.2), true);
  assert.equal(aura.last.absorbed, true);
  assert.equal(aura.last.damage, 0);
  assert.equal(aura.saved, 1);

  const guide = new Trial(byId("basics"), { gear: "088" }).rally(0, true);
  open(guide);
  completeMove(guide);
  assert.equal(guide.gear, null);
  assert.equal(guide.last.damage, 0);
  assert.equal(guide.attempts.length, 0);
});

test("the number prompt is optional after boosted Gyo", () => {
  const rally = new Rally(
    stageWith("gyo", { need: 5, moves: [{ label: "凝数字", skill: "gyo", icon: "gyo", quiz: true }] }),
    {
      gear: "082",
    },
  );
  open(rally);
  completeMove(rally, { answerNumber: false });
  assert.equal(rally.phase, "echo");
  assert.equal(rally.last.number, "skip");
  assert.equal(rally.last.damage, 2);
  assert.equal(rally.hits, 1);
  assert.equal(rally.bonus, 1);
});

test("Trial keeps dealt damage, successful hits, and damage taken separate", () => {
  const trial = new Trial(stageWith("hatsu", { need: 3, limit: 1 }), { gear: "088" });
  const success = driveToCards(trial.rally());
  assert.equal(success.hits, 1);
  assert.equal(success.progress, 3);
  assert.equal(trial.offer(success), true);
  assert.equal(trial.dealt, 3);
  assert.equal(trial.stats.hits, 1);
  assert.equal(trial.damage, 0);
  assert.equal(trial.cast("1007", 0).attack, true);
  assert.equal(trial.continue(), true);

  const failed = wrongToCards(trial.rally());
  assert.equal(trial.offer(failed), true);
  assert.equal(trial.cast("hard", 0).attack, false);
  assert.equal(trial.dealt, 3);
  assert.equal(trial.stats.hits, 1);
  assert.equal(trial.damage, 1);
});

test("every Razor loadout still reaches the final A-D-F finisher", () => {
  for (const gear of [null, "082", "083", "085", "086", "087", "088", "090", "094"]) {
    const trial = new Trial(byId("razor"), { gear, seed: 900 + (gear ? Number(gear) : 0) });
    const waves = playRazorWaves(trial);
    const finisher = waves.at(-1).attempts.at(-1);
    assert.deepEqual(finisher.keys, ["ten", "ren", "hatsu"], `${gear || "no gear"} must play A-D-F`);
    assert.equal(trial.wins, 3);
    assert.equal(trial.won, true);
  }
});
