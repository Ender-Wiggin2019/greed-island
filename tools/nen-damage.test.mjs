import test from "node:test";
import assert from "node:assert/strict";

import { RAZOR, RAZOR_PHASES, RIVALS, SEQUENCES, byId, buttonsFor } from "../experiments/nen-arena/roster.js";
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

function completeMoves(rally, count, options) {
  open(rally);
  for (let index = 0; index < count; index += 1) {
    if (index > 0) {
      let guard = 0;
      while (rally.phase !== "cue" && guard++ < 20) {
        if (["ready", "breath", "echo", "deal"].includes(rally.phase)) rally.update(rally.until);
        else if (rally.phase === "number") {
          if (options?.answerNumber === false) rally.update(rally.until);
          else assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.2), true);
        } else assert.fail(`rally stalled before move ${index + 1} in ${rally.phase}`);
      }
      assert.equal(rally.phase, "cue");
    }
    completeMove(rally, options);
  }
  return rally;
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
  const waves = [];
  for (let index = 0; index < RAZOR_PHASES.length; index += 1) {
    const rally = driveToCards(trial.rally());
    assert.equal(rally.won, true, `Razor wave ${index + 1} should be won`);
    waves.push(rally);
    assert.equal(trial.offer(rally), true);
    assert.equal(trial.cast("1007", 0).attack, true);
    if (index < RAZOR_PHASES.length - 1) assert.equal(trial.continue(), true);
  }
  return waves;
}

test("rival HP scales from 4 through 10 and heavy-hit foes gain one guard point", () => {
  assert.deepEqual(
    RIVALS.map(({ need }) => need),
    [4, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10, 10],
  );
  assert.equal(RIVALS.length, 13);
  assert.equal(RIVALS.at(-1).id, "chrollo");
  assert.deepEqual(
    RIVALS.map(({ limit }) => limit),
    [4, 4, 4, 3, 3, 4, 4, 3, 3, 3, 3, 3, 3],
  );
  assert.deepEqual(
    RIVALS.map(({ previousLimit }) => previousLimit),
    [4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2],
  );
});

test("Razor is two phases: 6 HP dodgeball then 8 HP GM cards with closing Hatsu", () => {
  assert.deepEqual(
    RAZOR_PHASES.map(({ need }) => need),
    [6, 8],
  );
  assert.deepEqual(
    RAZOR_PHASES.map(({ limit }) => limit),
    [3, 3],
  );
  assert.equal(RAZOR.read, 2800);
  assert.equal(RAZOR.combo, 960);
  assert.deepEqual(RAZOR_PHASES[0].moves.map(({ skill }) => skill), ["ten", "ken", "hatsu"]);
  assert.equal(RAZOR_PHASES[0].finisher, null);
  assert.deepEqual(RAZOR_PHASES[1].moves.map(({ skill }) => skill), ["ken", "ren", "zetsu", "ken"]);
  assert.deepEqual(RAZOR_PHASES[1].moves.map(({ card }) => card), ["-003", "-002", "-001", "-000"]);
  assert.equal(RAZOR_PHASES[1].finisher.skill, "hatsu");
});

test("a ten guard resolves on the first press, while an optional ren follow-up wastes reserve", () => {
  const rally = new Rally(stageWith("ten", { need: 2 }), { reserve: 3 });
  open(rally);
  assert.equal(rally.input("ten", rally.begin + 0.2), true);
  assert.equal(rally.phase, "echo");
  assert.equal(rally.hits, 1);
  assert.equal(rally.input("ren", rally.begin + 0.4), true);
  assert.equal(rally.last.waste, true);
  assert.deepEqual(rally.attempts.at(-1).keys, ["ten", "ren"]);
  assert.equal(rally.last.used, "ken");
  assert.equal(rally.hits, 1, "reinforcing a light guard must not grant another hit");
  assert.equal(rally.reserve, 1);
});

test("a missed 2-power guard loses one point when partially guarded, while two missed heavy hits cost two each", () => {
  const partial = new Rally(stageWith("ken", { need: 2, limit: 3 }), { reserve: 3 });
  open(partial);
  assert.equal(partial.input("ten", partial.begin + 0.2), true);
  partial.update(partial.until);
  assert.equal(partial.last.partial, true);
  assert.equal(partial.last.guardDamage, 1);
  assert.equal(partial.guardLoss, 1);
  assert.equal(partial.misses, 1);

  const missed = new Rally(stageWith("ken", { need: 4, limit: 5 }), { reserve: 3 });
  for (const expected of [2, 4]) {
    if (missed.phase === "ready") open(missed);
    assert.equal(missed.input("zetsu", missed.begin + 0.2), true);
    assert.equal(missed.last.guardDamage, 2);
    assert.equal(missed.guardLoss, expected);
    assert.equal(missed.misses, expected / 2);
    if (expected === 2) {
      while (missed.phase !== "cue") missed.update(missed.until);
    }
  }
});

test("088 boosts only the first Hatsu, while 082 waits for three qualifying forms", () => {
  const skills = ["ten", "zetsu", "ren", "hatsu", "gyo", "ken", "en", "return"];
  for (const skill of skills) {
    const hatsu = new Rally(stageWith(skill), { gear: "088" });
    open(hatsu);
    completeMove(hatsu);
    assert.equal(hatsu.last.damage, skill === "hatsu" ? 2 : 1, `088 damage for ${skill}`);

    const chase = new Rally(stageWith(skill), { gear: "082" });
    open(chase);
    completeMove(chase);
    assert.equal(chase.last.damage, 1, `082 first-form damage for ${skill}`);
  }
});

test("083 grants one four-streak bonus per segment and does not boost a partial combo", () => {
  const stage = stageWith("ten", { need: 8 });
  const trial = new Trial(stage, { gear: "083" });
  for (let segment = 0; segment < 2; segment += 1) {
    const rally = driveToCards(trial.rally());
    assert.deepEqual(
      rally.attempts.slice(0, 4).map(({ damage }) => damage),
      [1, 1, 1, 2],
    );
    assert.equal(rally.bonus, 1);
    assert.equal(rally.hits, 7);
    assert.equal(rally.progress, 8);
    assert.equal(trial.offer(rally), true);
    assert.equal(trial.cast("1007", 0).attack, true);
    if (segment === 0) assert.equal(trial.continue(), true);
  }

  const partial = new Rally(stageWith("ten"), { gear: "083" });
  open(partial);
  assert.equal(partial.input("zetsu", partial.begin + 0.2), true);
  assert.equal(partial.last.ok, false);
  assert.equal(partial.last.damage, 0);
  assert.equal(partial.bonus, 0);
  assert.equal(partial.hits, 0);
});

test("bonus damage is clamped to remaining HP and never crosses the last point", () => {
  const hatsu = new Rally(stageWith("hatsu", { need: 2 }), { gear: "088" });
  open(hatsu);
  completeMove(hatsu);
  assert.equal(hatsu.last.damage, 2);
  assert.equal(hatsu.bonus, 1);
  assert.equal(hatsu.progress, 2);

  const finalHatsu = new Rally(stageWith("hatsu", { need: 1 }), { gear: "088" });
  open(finalHatsu);
  completeMove(finalHatsu);
  assert.equal(finalHatsu.last.damage, 1);
  assert.equal(finalHatsu.bonus, 0);
  assert.equal(finalHatsu.progress, 1);

  const finalGyo = new Rally(
    stageWith("gyo", {
      need: 3,
      moves: ["gyo", "gyo", "gyo"].map((skill, index) => ({ label: skill + index, skill, icon: skill })),
      order: [0, 1, 2],
    }),
    { gear: "082" },
  );
  completeMoves(finalGyo, 3);
  assert.deepEqual(finalGyo.attempts.map(({ damage }) => damage), [1, 1, 1]);
  assert.equal(finalGyo.bonus, 0);
  assert.equal(finalGyo.progress, 3);

  const streak = new Trial(stageWith("ten", { need: 3 }), { gear: "083" }).rally();
  driveToCards(streak);
  assert.deepEqual(
    streak.attempts.map(({ damage }) => damage),
    [1, 1, 1],
  );
  assert.equal(streak.bonus, 0);
  assert.equal(streak.progress, 3);
});

test("082 counts mixed Gyo, Ken, and En, caps at two bonus points, and resets each rally", () => {
  const skills = ["gyo", "ken", "en", "gyo", "ken", "en", "gyo", "ken", "en"];
  const moves = skills.map((skill, index) => ({ label: skill + index, skill, icon: skill }));
  const capped = new Rally(
    stageWith("gyo", { need: 12, moves, order: moves.map((_, index) => index) }),
    { gear: "082" },
  );
  completeMoves(capped, skills.length);
  assert.deepEqual(capped.attempts.map(({ damage }) => damage), [1, 1, 2, 1, 1, 2, 1, 1, 1]);
  assert.equal(capped.judgmentHits, 9);
  assert.equal(capped.judgmentBonuses, 2);
  assert.equal(capped.bonus, 2);

  const segmentMoves = ["gyo", "ken", "en"].map((skill, index) => ({ label: skill + index, skill, icon: skill }));
  const trial = new Trial(
    stageWith("gyo", { need: 4, moves: segmentMoves, order: [0, 1, 2] }),
    { gear: "082" },
  );
  const first = driveToCards(trial.rally());
  assert.deepEqual(first.attempts.map(({ damage }) => damage), [1, 1, 2]);
  assert.equal(first.judgmentHits, 3);
  assert.equal(first.bonus, 1);
  assert.equal(trial.offer(first), true);
  assert.equal(trial.cast("1007", 0).attack, true);
  assert.equal(trial.continue(), true);

  const second = driveToCards(trial.rally());
  assert.deepEqual(second.attempts.map(({ damage }) => damage), [1, 1, 2]);
  assert.equal(second.judgmentHits, 3, "the qualifying-form count must reset for the next rally");
  assert.equal(second.judgmentBonuses, 1);
  assert.equal(second.bonus, 1);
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

test("the number prompt is optional after the third mixed qualifying form", () => {
  const moves = ["gyo", "ken", "en"].map((skill, index) => ({
    label: skill + index,
    skill,
    icon: skill,
    quiz: true,
  }));
  const rally = new Rally(
    stageWith("gyo", { need: 6, moves, order: [0, 1, 2] }),
    {
      gear: "082",
    },
  );
  completeMoves(rally, 3, { answerNumber: false });
  assert.equal(rally.phase, "echo");
  assert.equal(rally.last.number, "skip");
  assert.equal(rally.last.damage, 2);
  assert.equal(rally.hits, 3);
  assert.equal(rally.bonus, 1);
});

test("Trial keeps dealt damage, successful hits, and damage taken separate", () => {
  const trial = new Trial(stageWith("hatsu", { need: 3, limit: 1 }), { gear: "088" });
  const success = driveToCards(trial.rally());
  assert.equal(success.hits, 2);
  assert.equal(success.progress, 3);
  assert.equal(trial.offer(success), true);
  assert.equal(trial.dealt, 3);
  assert.equal(trial.stats.hits, 2);
  assert.equal(trial.damage, 0);
  assert.equal(trial.cast("1007", 0).attack, true);
  assert.equal(trial.continue(), true);

  const failed = wrongToCards(trial.rally());
  assert.equal(trial.offer(failed), true);
  assert.equal(trial.cast("hard", 0).attack, false);
  assert.equal(trial.dealt, 3);
  assert.equal(trial.stats.hits, 2);
  assert.equal(trial.damage, 1);
});

test("every Razor loadout still reaches the one-press Hatsu finisher", () => {
  for (const gear of [null, "082", "083", "085", "086", "087", "088", "090", "094"]) {
    const trial = new Trial(byId("razor"), { gear, seed: 900 + (gear ? Number(gear) : 0) });
    const waves = playRazorWaves(trial);
    const finisher = waves.at(-1).attempts.at(-1);
    assert.deepEqual(finisher.keys, ["hatsu"], `${gear || "no gear"} must play the closing Hatsu`);
    assert.equal(trial.wins, 2);
    assert.equal(trial.won, true);
  }
});
