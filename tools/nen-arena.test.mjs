import test from "node:test";
import assert from "node:assert/strict";

import {
  ALL,
  BASE,
  KEYS,
  LADDER,
  LESSONS,
  RIVALS,
  SEQUENCES,
  buttonsFor,
  byId,
  order,
  responses,
} from "../experiments/nen-arena/roster.js";
import { Moves, Rally, makeQuiz, randomFor } from "../experiments/nen-arena/engine.js";
import { POCKETS, STOCK, Trial } from "../experiments/nen-arena/trial.js";
import { PRIZES } from "../experiments/nen-arena/progress.js";

const STATS = ["hits", "misses", "perfect", "saved", "seen", "read"];

function physicalKey(skill) {
  const base = BASE[skill];
  assert.ok(base, `the sequence should use a physical base key: ${skill}`);
  return KEYS[`Key${base.key}`];
}

function stageWith(move, overrides = {}) {
  return {
    id: "test-stage",
    name: "测试对手",
    face: "test",
    title: "测试",
    place: "测试场",
    bpm: 60,
    read: 1200,
    combo: 800,
    moves: [move],
    order: [0],
    need: 1,
    limit: 1,
    threats: ["steal"],
    band: 0,
    ...overrides,
  };
}

function cardView(stage, won, overrides = {}) {
  return {
    guide: false,
    phase: "cards",
    stage,
    won,
    sneak: false,
    aura: 0,
    hits: won ? 1 : 0,
    misses: won ? 0 : 1,
    perfect: 0,
    saved: 0,
    seen: 0,
    read: 0,
    ...overrides,
  };
}

/** Press the currently visible sequence, using the same semantic values that
 * the UI gets after mapping a physical KeyA/KeyS/KeyD/KeyF code through KEYS. */
function pressCurrent(rally) {
  const required = SEQUENCES[rally.move.skill];
  assert.ok(required, `missing sequence for ${rally.move.skill}`);

  if (rally.phase === "cue") {
    const accepted = rally.input(physicalKey(required[0]), rally.begin + 0.2);
    assert.equal(accepted, true, `first input was not accepted for ${rally.move.skill}`);
  }
  if (required.length === 2) {
    assert.equal(rally.phase, "combo", `two-step ${rally.move.skill} did not enter combo`);
    const accepted = rally.input(physicalKey(required[1]), rally.begin + 0.2);
    assert.equal(accepted, true, `second input was not accepted for ${rally.move.skill}`);
  }
  if (rally.phase === "number") {
    const accepted = rally.input(rally.quiz.digit, rally.begin + 0.2);
    assert.equal(accepted, true, "the quiz answer was not accepted");
  }
}

function driveToCards(stage, seed = 1234) {
  const rally = new Rally(stage, {
    origin: 0,
    bag: new Moves(stage, seed),
    quizSeed: seed + 1,
  });
  let guard = 0;
  while (rally.phase !== "cards" && guard++ < 300) {
    if (rally.phase === "cue" || rally.phase === "combo" || rally.phase === "number") {
      pressCurrent(rally);
    } else {
      rally.update(rally.until);
    }
  }
  assert.equal(rally.phase, "cards", `${stage.id} did not reach the cards phase`);
  assert.equal(rally.won, true, `${stage.id} did not finish as a win`);
  return rally;
}

function driveToCue(rally) {
  let guard = 0;
  while (rally.phase !== "cue" && guard++ < 20) rally.update(rally.until);
  assert.equal(rally.phase, "cue", "rally did not expose the next cue");
  return rally;
}

test("roster maps physical keys and groups tells across every available stage", () => {
  assert.deepEqual(KEYS, {
    KeyA: "ten",
    KeyS: "zetsu",
    KeyD: "ren",
    KeyF: "hatsu",
  });
  assert.deepEqual(buttonsFor({ three: true }), ["ten", "zetsu", "hatsu"]);
  assert.deepEqual(buttonsFor({ three: false }), order);
  assert.ok(ALL.length >= 15, "the arena roster should cover the three lessons and rival stages");

  for (const stage of ALL) {
    const grouped = responses(stage);
    const tellCount = grouped.reduce((total, group) => total + group.tells.length, 0);
    assert.equal(tellCount, stage.moves.length, `${stage.id} lost a tell while grouping responses`);
    for (const group of grouped) {
      assert.ok(group.skill in SEQUENCES, `${stage.id} has an unknown response skill`);
      assert.ok(group.tells.every((tell) => typeof tell === "string" && tell.length > 0));
    }
  }
});

test("rival draw bags present signature tells and do not repeat before exhaustion", () => {
  for (const stage of RIVALS) {
    const bag = new Moves(stage, 0xdecafbad);
    const firstCycle = Array.from({ length: stage.moves.length }, () => bag.next());
    assert.equal(
      new Set(firstCycle).size,
      stage.moves.length,
      `${stage.id} repeated a rival tell before its bag was exhausted`,
    );

    if (stage.order?.length) {
      const signature = stage.order.map((index) => stage.moves[index]);
      assert.deepEqual(
        firstCycle.slice(0, signature.length),
        signature,
        `${stage.id} did not open with its signature tell sequence`,
      );
    }

    const nextCycleFirst = bag.next();
    assert.notStrictEqual(
      nextCycleFirst,
      firstCycle.at(-1),
      `${stage.id} repeated the last tell across a bag refill`,
    );
  }
});

test("progressive guidance accepts physical keys, holds feedback, and advances every lesson", () => {
  for (const [lessonIndex, stage] of LESSONS.entries()) {
    const rally = new Rally(stage, { guide: true, origin: 0, quizSeed: 100 + lessonIndex });

    for (let step = 0; step < stage.teach.length; step += 1) {
      rally.update(rally.until);
      assert.equal(rally.phase, "cue");
      assert.equal(rally.move, stage.teach[step]);

      const required = SEQUENCES[rally.move.skill];
      const wrong = buttonsFor(stage).find((key) => key !== required[0]);
      assert.ok(wrong, `${stage.id} needs a spare button for the guidance retry`);
      assert.equal(rally.input(wrong, rally.begin + 0.2), true);
      assert.equal(rally.phase, "explain");
      assert.equal(rally.last.ok, false);
      assert.equal(rally.misses, 0, "guided mistakes must not cost a miss");
      assert.equal(rally.advance(rally.begin + 0.3), true);
      assert.equal(rally.step, step, "a failed guided prompt should be retried");

      rally.update(rally.until);
      assert.equal(rally.phase, "cue");
      if (required.length === 1) {
        assert.equal(rally.input(physicalKey(required[0]), rally.begin + 0.2), true);
      } else {
        assert.equal(rally.input(physicalKey(required[0]), rally.begin + 0.2), true);
        assert.equal(rally.phase, "combo");
        assert.equal(rally.input(physicalKey(required[1]), rally.begin + 0.2), true);
      }
      if (rally.phase === "number") {
        assert.equal(rally.input(rally.quiz.digit, rally.begin + 0.2), true);
      }
      assert.equal(rally.phase, "explain");
      assert.equal(rally.last.ok, true);
      assert.equal(rally.advance(rally.begin + 0.3), true);
      assert.equal(rally.step, step + 1);
    }

    assert.equal(rally.phase, "trained", `${stage.id} left guidance before all prompts were taught`);
    assert.equal(rally.step, stage.teach.length);
  }
});

test("late cues still open a full independent second window", () => {
  const stage = byId("pickpocket");
  const rally = new Rally(stage, { origin: 0, bag: new Moves(stage, 17), quizSeed: 18 });
  rally.update(rally.until);
  assert.equal(rally.phase, "cue");
  const firstOpened = rally.opened;
  const firstWindow = rally.until - firstOpened;
  assert.ok(firstWindow >= stage.read / rally.beatMs - 1e-9);

  rally.update(rally.until + 0.4);
  assert.equal(rally.last.reason, "late");
  assert.equal(rally.misses, 1);
  driveToCue(rally);
  assert.ok(rally.opened > firstOpened, "a late cue should not pin the next cue to the old opening");
  assert.ok(rally.until - rally.opened >= stage.read / rally.beatMs - 1e-9);
});

test("incorrect combo order fails cleanly while repeated physical D is debounced", () => {
  const stage = stageWith({ label: "看不见的气", skill: "gyo", icon: "thread" });
  assert.equal(KEYS.KeyD, "ren");

  const wrong = new Rally(stage, { origin: 0, bag: new Moves(stage, 1) });
  wrong.update(wrong.until);
  assert.equal(wrong.input(KEYS.KeyD, wrong.begin + 0.2), true);
  assert.equal(wrong.phase, "combo");
  assert.equal(wrong.input(KEYS.KeyD, wrong.begin + 0.01), false);
  assert.equal(wrong.phase, "combo");
  assert.equal(wrong.input(KEYS.KeyA, wrong.begin + 0.2), true);
  assert.equal(wrong.last.reason, "wrong");
  assert.equal(wrong.last.combo, true);
  assert.equal(wrong.won, false);
  assert.equal(wrong.misses, 1);

  const valid = new Rally(stage, { origin: 0, bag: new Moves(stage, 2) });
  valid.update(valid.until);
  assert.equal(valid.input(KEYS.KeyD, valid.begin + 0.2), true);
  assert.equal(valid.input(KEYS.KeyD, valid.begin + 0.01), false);
  assert.equal(valid.input(KEYS.KeyD, valid.begin + 0.2), true);
  assert.equal(valid.last.ok, true);
  assert.equal(valid.hits, 1);
  assert.equal(valid.misses, 0);
});

test("number quizzes stay within 0–9, offer three choices, and never penalize wrong or late reading", () => {
  let quizSeed = null;
  for (let seed = 1; seed < 10000; seed += 1) {
    const quiz = makeQuiz(randomFor(seed));
    if (quiz.options.includes(0) && quiz.digit !== 0) {
      quizSeed = seed;
      break;
    }
  }
  assert.notEqual(quizSeed, null, "a deterministic seed should expose zero as a wrong quiz choice");

  for (let seed = 1; seed <= 32; seed += 1) {
    const quiz = makeQuiz(randomFor(seed));
    assert.equal(quiz.options.length, 3);
    assert.equal(new Set(quiz.options).size, 3);
    assert.ok(quiz.options.every((digit) => Number.isInteger(digit) && digit >= 0 && digit <= 9));
    assert.ok(quiz.options.includes(quiz.digit));
  }

  const stage = stageWith({ label: "竖起食指", skill: "gyo", icon: "finger", quiz: true });
  const wrongReading = new Rally(stage, { origin: 0, quizSeed });
  wrongReading.update(wrongReading.until);
  assert.equal(wrongReading.input(KEYS.KeyD, wrongReading.begin + 0.2), true);
  assert.equal(wrongReading.input(KEYS.KeyD, wrongReading.begin + 0.2), true);
  assert.equal(wrongReading.phase, "number");
  assert.equal(wrongReading.input(0, wrongReading.begin + 0.2), true);
  assert.equal(wrongReading.last.number, "wrong");
  assert.equal(wrongReading.hits, 1);
  assert.equal(wrongReading.misses, 0);
  assert.equal(wrongReading.won, true);

  const lateReading = new Rally(stage, { origin: 0, quizSeed });
  lateReading.update(lateReading.until);
  assert.equal(lateReading.input(KEYS.KeyD, lateReading.begin + 0.2), true);
  assert.equal(lateReading.input(KEYS.KeyD, lateReading.begin + 0.2), true);
  assert.equal(lateReading.phase, "number");
  lateReading.update(lateReading.until);
  assert.equal(lateReading.last.number, "skip");
  assert.equal(lateReading.hits, 1);
  assert.equal(lateReading.misses, 0);
  assert.equal(lateReading.won, true);
});

test("full aura absorbs one miss, and weak tells enable a targeted theft", () => {
  const auraStage = stageWith(
    { label: "蓄气", skill: "ren", icon: "charge" },
    {
      id: "aura-stage",
      moves: [
        { label: "蓄气一", skill: "ren", icon: "charge" },
        { label: "蓄气二", skill: "ren", icon: "charge" },
        { label: "破绽", skill: "hatsu", icon: "target" },
      ],
      order: [0, 1, 2],
      need: 3,
    },
  );
  const aura = new Rally(auraStage, { origin: 0, bag: new Moves(auraStage, 3) });
  aura.update(aura.until);
  pressCurrent(aura);
  driveToCue(aura);
  pressCurrent(aura);
  assert.equal(aura.aura, 2);
  driveToCue(aura);
  assert.equal(aura.move.skill, "hatsu");
  assert.equal(aura.input("ten", aura.begin + 0.2), true);
  assert.equal(aura.last.absorbed, true);
  assert.equal(aura.saved, 1);
  assert.equal(aura.aura, 0);
  assert.equal(aura.misses, 0);

  const collector = byId("collector");
  const weakMove = collector.moves.find((move) => move.weak);
  assert.ok(weakMove, "collector should expose a weak tell");
  const weakStage = {
    ...collector,
    id: "weak-theft-stage",
    moves: [weakMove],
    order: [0],
    need: 1,
    limit: 1,
  };
  const rally = driveToCards(weakStage, 44);
  assert.equal(rally.sneak, true);

  const trial = new Trial(weakStage, { seed: 45 });
  assert.equal(trial.offer(rally), true);
  const before = trial.pocket.slice();
  const target = 1;
  const result = trial.cast("1007", target);
  assert.equal(result.slot, target);
  assert.equal(result.gained, before[target]);
  assert.deepEqual(trial.loot, [], "practice props never count as loot");
  assert.deepEqual(trial.pocket, before, "the same target is available for the next attempt");
  assert.equal(trial.cast("1007", target), null, "one offered exchange may cast only one card");
});

test("feedback is held before cards, while defense, reflect, and hard each resolve once", () => {
  const stage = stageWith({ label: "直拳", skill: "ten", icon: "glove" });
  const trial = new Trial(stage, { seed: 51 });
  const rally = new Rally(stage, { origin: 0, bag: new Moves(stage, 52) });
  rally.update(rally.until);
  assert.equal(trial.offer(rally), false, "a visible cue is too early to offer a card");
  pressCurrent(rally);
  assert.equal(rally.phase, "echo");
  assert.equal(trial.offer(rally), false, "held feedback must finish before one card is shown");
  rally.update(rally.until);
  assert.equal(rally.phase, "deal");
  assert.equal(trial.offer(rally), false, "the deal animation is still before the card choice");
  rally.update(rally.until);
  assert.equal(rally.phase, "cards");
  assert.equal(trial.offer(rally), true);

  const defenseStage = stageWith(
    { label: "蓄力重拳", skill: "ken", icon: "smash" },
    { id: "defense-stage", threats: ["break"] },
  );
  const defense = new Trial(defenseStage, { seed: 61 });
  assert.equal(defense.offer(cardView(defenseStage, false)), true);
  assert.deepEqual(defense.options, ["1003", "1004", "hard"]);
  const guard = defense.cast("1003");
  assert.equal(guard.attack, false);
  assert.equal(defense.damage, 0);
  assert.equal(defense.continue(), true);

  assert.equal(defense.offer(cardView(defenseStage, false, { misses: 2 })), true);
  const reflected = defense.cast("1004");
  assert.equal(reflected.gained, null, "a break threat should be reflected without stealing a card");
  assert.equal(defense.damage, 0);
  assert.equal(defense.continue(), true);

  assert.equal(defense.offer(cardView(defenseStage, false, { misses: 3 })), true);
  assert.equal(defense.cast("hard").lost, null);
  assert.equal(defense.damage, 1);
  assert.equal(defense.continue(), true);
  assert.equal(defense.offer(cardView(defenseStage, false, { misses: 4 })), true);
  assert.equal(defense.cast("hard").lost, null);
  assert.equal(defense.damage, 2);
  assert.equal(defense.done, true);
  assert.equal(defense.won, false);
  assert.equal(defense.continue(), false);
});

test("free practice needs two wins, and one tournament shares stock across all three rivals", () => {
  const sparStage = stageWith(
    { label: "直拳", skill: "ten", icon: "glove" },
    { id: "free-practice", threats: ["steal", "rob"], need: 1 },
  );
  const practice = new Trial(sparStage, { seed: 71 });
  assert.equal(practice.mode, "spar");
  assert.equal(practice.goal, 2);
  const practiceFirst = driveToCards(sparStage, 72);
  assert.equal(practice.offer(practiceFirst), true);
  assert.equal(practice.cast("1007", 0).attack, true);
  assert.equal(practice.continue(), true);
  const practiceSecond = driveToCards(sparStage, 73);
  assert.equal(practice.offer(practiceSecond), true);
  assert.equal(practice.cast("1007", 0).attack, true);
  assert.equal(practice.won, true);
  assert.equal(practice.done, true);
  assert.equal(practice.continue(), false);

  const tournament = new Trial(RIVALS[0], { tournament: true, seed: 81 });
  const visited = [];
  const cards = ["1007", "1021", "1011"];
  for (let index = 0; index < LADDER.length; index += 1) {
    visited.push(tournament.stage.id);
    const currentStage = tournament.stage;
    const currentRally = driveToCards(currentStage, 82 + index);
    assert.equal(tournament.offer(currentRally), true);
    const result = tournament.cast(cards[index], 0);
    assert.equal(result.attack, true);
    if (index < LADDER.length - 1) {
      assert.equal(result.promoted, true);
      assert.equal(tournament.continue(), true);
    } else {
      assert.equal(result.promoted, false);
    }
  }
  assert.deepEqual(visited, LADDER);
  assert.equal(tournament.wins, LADDER.length);
  assert.equal(tournament.won, true);
  assert.equal(tournament.done, true);
  assert.equal(
    tournament.loot.some((id) => PRIZES.includes(id)),
    false,
    "a ladder win must not auto-grant an administrator card",
  );
  assert.equal(tournament.stock["1007"], STOCK["1007"] - 1);
  assert.equal(tournament.stock["1021"], STOCK["1021"] - 1);
  assert.equal(tournament.stock["1011"], STOCK["1011"] - 1);
  assert.equal(tournament.continue(), false);
});

test("every roster stage can finish a clean rally without DOM timing or a soft lock", () => {
  assert.ok(ALL.length >= 15);
  for (const [index, stage] of ALL.entries()) {
    const rally = driveToCards(stage, 1000 + index);
    assert.equal(rally.won, true, `${stage.id} should finish after enough correct tells`);
    assert.ok(rally.hits >= stage.need, `${stage.id} stopped before its goal`);
    assert.equal(rally.misses, 0, `${stage.id} accumulated an unexpected miss`);
    assert.equal(rally.waiting, undefined, `${stage.id} should not expose trial state from Rally`);
  }
});

test("rematching within one session mixes in the wider repertoire and keeps the lessons scripted", () => {
  const encounters = new Set();
  const stage = byId("hisoka");
  const first = new Trial(stage, { seed: 234, encounters });
  const rematch = new Trial(stage, { seed: 234, encounters });
  const initial = Array.from({ length: stage.order.length }, () => first.bag.next().label);
  const next = Array.from({ length: stage.moves.length }, () => rematch.bag.next().label);
  assert.deepEqual(initial.slice(0, 3), ["飞牌", "硬币攻击", "暗藏念线"]);
  assert.notDeepEqual(next.slice(0, initial.length), initial);
  assert.equal(new Set(next).size, stage.moves.length);
  const lesson = byId("sight");
  for (const seed of [12, 34]) {
    const run = new Trial(lesson, { seed, encounters });
    assert.equal(run.bag.next().skill, "ren");
    assert.equal(run.bag.next().quiz, true);
  }
});
test("the first sight challenge demonstrates the full two-charge shield without requiring a miss", () => {
  const run = driveToCards(byId("sight"), 117);
  assert.equal(run.aura, 2);
  assert.equal(run.seen, 2);
});
test("all ten figures, including a correct zero, can be seen after Gyo and only after Gyo", () => {
  const stage = stageWith({ label: "竖起食指", skill: "gyo", icon: "finger", quiz: true });
  const digits = new Set();
  for (let seed = 0; seed < 128; seed++) {
    const r = new Rally(stage, { quizSeed: seed });
    r.update(r.until);
    assert.equal(r.quiz, null);
    r.input("ren", r.begin + 0.3);
    assert.equal(r.quiz, null);
    r.input("ren", r.begin + 0.24);
    digits.add(r.quiz.digit);
    assert.equal(r.input(r.quiz.digit, r.begin + 0.52), true);
    assert.equal(r.last.number, "right");
    assert.equal(r.read, 1);
  }
  assert.deepEqual([...digits].sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("review measures tell-to-press and press-to-press separately and ignores held tutorials", () => {
  const s = stageWith({ label: "追踪", skill: "en", invisible: true });
  const r = new Rally(s);
  r.update(10);
  r.input("ren", 11.18);
  r.input("ten", 11.42);
  const hit = r.attempts[0];
  assert.deepEqual(hit.keys, ["ren", "ten"]);
  assert.equal(hit.reaction, 1180);
  assert.equal(hit.follow, 240);
  r.update(r.until);
  r.update(r.until);
  const trial = new Trial(s);
  assert(trial.offer(r));
  trial.cast("1007");
  assert.deepEqual(trial.history[0].attempts, [hit]);
  const late = new Rally(s);
  late.update(late.until);
  late.input("ren", late.begin + 0.3);
  late.update(late.until);
  assert.equal(late.attempts[0].reaction, 300);
  assert.equal(late.attempts[0].follow, null);
  assert.equal(late.attempts[0].reason, "late");
  const guide = new Rally(byId("basics"), { guide: true });
  guide.update(guide.until);
  guide.input("ten", 30);
  assert.equal(guide.attempts.length, 0);
});

test("every ren prompt explicitly addresses the player and weak moves stay distinct", () => {
  for (const stage of ALL) {
    for (const move of stage.moves) {
      if (move.skill === "ren") {
        assert.match(move.label, /^你的/, `${stage.id} ren move "${move.label}" should include player subject`);
      }
      if (move.weak) {
        assert.doesNotMatch(move.label, /气已耗尽/, `${stage.id} weak move should not collide with ren prompts`);
      }
    }
  }
});

test("Chrollo announces Bandit's Secret once per match across stolen moves and rounds", () => {
  const chrollo = byId("chrollo");
  const stolenMoves = chrollo.moves.filter((m) => m.stolen);
  assert.ok(stolenMoves.some((m) => m.label === "瞬间移动" && m.skill === "en"));
  assert.ok(stolenMoves.some((m) => m.label === "密室游鱼" && m.skill === "ken"));
  assert.ok(stolenMoves.some((m) => m.label === "一撮火药" && m.skill === "ken"));
  assert.ok(chrollo.moves.some((m) => m.label === "潜入人群" && m.skill === "en" && !m.stolen));

  const trial = new Trial(chrollo, { seed: 303 });
  const r1 = trial.rally();
  const debuts = [];
  let guard = 0;
  while (r1.phase !== "cards" && guard++ < 400) {
    if (r1.phase === "cue") {
      if (r1.stolenDebut) debuts.push(r1.move.label);
      pressCurrent(r1);
    } else if (r1.phase === "combo") {
      pressCurrent(r1);
    } else {
      r1.update(r1.until);
    }
  }
  assert.equal(debuts.length, 1, "Bandit's Secret debut should fire exactly once in round 1");
  assert.equal(r1.stolenAnnounced, true);
  assert.equal(trial.offer(r1), true);
  assert.equal(trial.stolenAnnounced, true);
  assert.ok(trial.cast("1007"));
  assert.equal(trial.continue(), true);

  // Round 2 of the same match should not repeat the first-time debut announcement.
  const r2 = trial.rally();
  guard = 0;
  while (r2.phase !== "cards" && guard++ < 400) {
    if (r2.phase === "cue") {
      assert.equal(r2.stolenDebut, false, "Bandit's Secret debut must not repeat in round 2 of the same match");
      pressCurrent(r2);
    } else if (r2.phase === "combo") {
      pressCurrent(r2);
    } else {
      r2.update(r2.until);
    }
  }

  // A brand-new match resets the debut announcement.
  const fresh = new Trial(chrollo, { seed: 304 });
  const rFresh = fresh.rally();
  rFresh.update(rFresh.until);
  assert.equal(rFresh.move.stolen, true);
  assert.equal(rFresh.stolenDebut, true);
});
