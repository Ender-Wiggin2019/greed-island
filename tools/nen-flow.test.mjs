import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

import { Duel } from "../experiments/nen-flow/engine.js";

const PHASES = new Set(["count", "cue", "digit", "resolve", "book", "cast", "end"]);
const MOVE_KINDS = new Set(["strike", "guard", "focus", "feint", "sign"]);

function finishPhase(duel) {
  assert.ok(Number.isFinite(duel.remaining), `phase ${duel.phase} should have a finite duration`);
  assert.ok(duel.remaining >= 0, `phase ${duel.phase} should not have negative remaining time`);
  duel.step(Math.max(1, duel.remaining));
}

function finishCue(duel, move, mode = "correct") {
  assert.equal(duel.phase, "cue");
  assert.ok(move && MOVE_KINDS.has(move.kind), "cue exposes a documented move kind");

  if (mode === "correct") {
    if (move.kind === "sign") {
      assert.equal(Number.isInteger(move.digit) && move.digit >= 1 && move.digit <= 3, true);
      assert.equal(duel.press("focus"), true);
      assert.equal(duel.phase, "digit");
      assert.equal(duel.press(String(move.digit)), true);
    } else if (move.kind !== "feint") {
      assert.equal(duel.press(move.kind), true);
    }
  } else if (mode === "first" && move.kind !== "sign" && move.kind !== "feint") {
    assert.equal(duel.press(move.kind), true);
  }

  if (duel.phase === "cue") finishPhase(duel);
  assert.equal(duel.phase, "resolve");
  finishPhase(duel);
}

function playRound(duel, mode = "correct") {
  const round = duel.round;
  if (duel.phase === "count") finishPhase(duel);

  const moves = [];
  let firstActionDone = false;
  while (duel.phase !== "book") {
    assert.equal(duel.phase, "cue");
    const move = { ...duel.move };
    moves.push(move);
    const cueMode = mode === "first" && firstActionDone ? "none" : mode;
    finishCue(duel, move, cueMode);
    if (mode === "first" && move.kind !== "sign" && move.kind !== "feint") firstActionDone = true;
  }
  assert.equal(duel.round, round);
  return moves;
}

function castAndAdvance(duel, id) {
  assert.equal(duel.phase, "book");
  assert.equal(duel.cast(id), true, `spell ${id} should be available in BOOK`);
  assert.equal(duel.phase, "cast");
  finishPhase(duel);
}

function playAll(duel, mode = "correct", chooseSpell = () => "1021") {
  const rounds = [];
  while (duel.phase !== "end") {
    rounds.push(playRound(duel, mode));
    castAndAdvance(duel, chooseSpell(duel, rounds.length));
  }
  return rounds;
}

function chartSignature(level, seed, mode = "none") {
  const duel = new Duel(level, seed);
  return playAll(duel, mode).map((round) => round.map(({ kind, digit }) => ({ kind, digit })));
}

function publicSnapshot(duel) {
  return {
    phase: duel.phase,
    time: duel.time,
    remaining: duel.remaining,
    round: duel.round,
    hits: duel.hits,
    attempts: duel.attempts,
    numbers: duel.numbers,
    loot: duel.loot.map((card) => card?.id ?? card),
    paused: duel.paused,
  };
}

test("Duel exposes the documented phase and score surface", () => {
  const duel = new Duel(0, 123);
  assert.equal(duel.phase, "count");
  assert.equal(duel.round, 1);
  assert.equal(duel.hits, 0);
  assert.equal(duel.attempts, 0);
  assert.equal(duel.numbers, 0);
  assert.deepEqual(duel.loot, []);
  assert.equal(duel.time, 0);
  assert.equal(duel.paused, false);
  assert.ok(PHASES.has(duel.phase));
});

test("difficulty levels have 4, 5, and 6 combat beats plus one independent digit beat per round", () => {
  for (const [level, expectedBeats] of [
    [0, 4],
    [1, 5],
    [2, 6],
  ]) {
    const rounds = playAll(new Duel(level, 123), "none");
    assert.equal(rounds.length, 3);
    for (const moves of rounds) {
      assert.equal(moves.filter((move) => move.kind !== "sign").length, expectedBeats);
      assert.equal(moves.filter((move) => move.kind === "sign").length, 1);
      assert.ok(moves.every((move) => MOVE_KINDS.has(move.kind)));
      assert.ok(moves.filter((move) => move.kind === "sign").every((move) => move.digit >= 1 && move.digit <= 3));
    }
    if (level === 0)
      assert.equal(
        rounds.flat().some((move) => move.kind === "feint"),
        false,
      );
    else
      assert.equal(
        rounds.every((moves) => moves.some((move) => move.kind === "feint")),
        true,
      );
  }
});

test("the seed is deterministic, and changing it changes the generated chart", () => {
  const first = chartSignature(2, 123);
  assert.deepEqual(first, chartSignature(2, 123));
  assert.notDeepEqual(first, chartSignature(2, 98765));
});

test("correct play resolves every combat beat, answers all digits, and earns the three prizes", () => {
  const duel = new Duel(0, 123);
  playAll(duel, "correct");

  assert.equal(duel.phase, "end");
  assert.equal(duel.round, 3);
  assert.equal(duel.hits, 4 * 3);
  assert.equal(duel.attempts, 4 * 3);
  assert.equal(duel.numbers, 3);
  assert.equal(duel.loot.length, 3);
  assert.ok(duel.time > 0);
});

test("no input times out each cue without combat hits or digit answers", () => {
  const duel = new Duel(0, 123);
  playAll(duel, "none");

  assert.equal(duel.phase, "end");
  assert.equal(duel.hits, 0);
  assert.equal(duel.attempts, 4 * 3);
  assert.equal(duel.numbers, 0);
  assert.deepEqual(duel.loot, []);
});

test("digit answers stay invariant when combat inputs change", () => {
  const correct = chartSignature(1, 456, "correct");
  const empty = chartSignature(1, 456, "none");
  assert.deepEqual(correct, empty);
});

test("step advances linearly across exact boundaries and jittered deltas", () => {
  const linear = new Duel(0, 123);
  const jittered = new Duel(0, 123);

  linear.step(4_200);
  for (const delta of [1, 17, 333, 719, 1_200, 930, 1_000]) jittered.step(delta);
  assert.deepEqual(publicSnapshot(jittered), publicSnapshot(linear));
  assert.equal(linear.phase, "cue");
  assert.equal(linear.round, 1);

  const before = publicSnapshot(linear);
  linear.step(0);
  linear.step(-10);
  linear.step(Number.NaN);
  linear.step(Number.POSITIVE_INFINITY);
  assert.deepEqual(publicSnapshot(linear), before);
});

test("pause freezes active time and resume continues from the same remaining window", () => {
  const duel = new Duel(0, 123);
  duel.step(500);
  const beforePause = publicSnapshot(duel);

  duel.pause();
  assert.equal(duel.paused, true);
  duel.pause();
  duel.step(10_000);
  assert.deepEqual(publicSnapshot(duel), { ...beforePause, paused: true });

  duel.resume();
  assert.equal(duel.paused, false);
  duel.resume();
  duel.step(beforePause.remaining);
  assert.equal(duel.phase, "cue");
  assert.equal(duel.time, beforePause.time + beforePause.remaining);
});

test("press accepts one cue action, rejects duplicates and boundary keys, and settles once", () => {
  const duel = new Duel(0, 123);
  finishPhase(duel);
  assert.equal(duel.phase, "cue");
  const move = { ...duel.move };
  assert.notEqual(move.kind, "sign");

  assert.equal(duel.press("not-a-key"), false);
  assert.equal(duel.press(move.kind), true);
  assert.equal(duel.press(move.kind), false);
  assert.equal(duel.attempts, 0);
  assert.equal(duel.hits, 0);
  finishPhase(duel);
  assert.equal(duel.phase, "resolve");
  assert.equal(duel.attempts, 1);
  assert.equal(duel.hits, 1);
  assert.equal(duel.press(move.kind), false);
  finishPhase(duel);
});

test("digit input accepts only one answer after focus and settles once", () => {
  const duel = new Duel(0, 123);
  finishPhase(duel);

  while (duel.move.kind !== "sign") {
    const move = { ...duel.move };
    finishCue(duel, move, "correct");
    assert.notEqual(duel.phase, "end");
  }

  const digit = String(duel.move.digit);
  assert.equal(duel.press("focus"), true);
  assert.equal(duel.phase, "digit");
  assert.equal(duel.press("focus"), false);
  assert.equal(duel.press("0"), false);
  assert.equal(duel.press(digit), true);
  assert.equal(duel.phase, "resolve");
  assert.equal(duel.press(digit), false);
  assert.equal(duel.numbers, 1);
  finishPhase(duel);
});

test("1021 steals a prize after a ready round", () => {
  const duel = new Duel(0, 123);
  playRound(duel, "correct");
  assert.deepEqual(duel.loot, []);
  castAndAdvance(duel, "1021");
  assert.equal(duel.loot.length, 1);
  assert.equal(duel.round, 2);
});

test("1015 previews the next round and doubles the next successful steal", () => {
  const duel = new Duel(0, 123);
  playRound(duel, "correct");
  castAndAdvance(duel, "1015");
  assert.equal(duel.loot.length, 0);

  playRound(duel, "correct");
  castAndAdvance(duel, "1021");
  assert.equal(duel.loot.length, 2);
});

test("1004 reflects a loss-risk round into one additional prize", () => {
  const duel = new Duel(0, 123);
  playRound(duel, "correct");
  castAndAdvance(duel, "1021");
  const beforeReflect = duel.loot.length;

  playRound(duel, "first");
  assert.equal(duel.round, 2);
  assert.equal(duel.cast("1004"), true);
  assert.equal(duel.loot.length, beforeReflect + 1);
  finishPhase(duel);
});

test("1039 leaves immediately while preserving existing loot", () => {
  const duel = new Duel(0, 123);
  playRound(duel, "correct");
  castAndAdvance(duel, "1021");
  const lootBeforeLeave = duel.loot.map((card) => card.id);

  playRound(duel, "none");
  assert.equal(duel.cast("1039"), true);
  assert.deepEqual(
    duel.loot.map((card) => card?.id ?? card),
    lootBeforeLeave,
  );
  finishPhase(duel);
  assert.equal(duel.phase, "end");
});

test("terminal state has no time, input, pause, or cast leaks", () => {
  const events = [];
  const duel = new Duel(0, 123, (event) => events.push(event));
  playAll(duel, "correct");
  assert.equal(duel.phase, "end");
  const before = publicSnapshot(duel);
  const eventCount = events.length;

  duel.step(100_000);
  duel.pause();
  duel.resume();
  assert.equal(duel.press("strike"), false);
  assert.equal(duel.cast("1021"), false);

  assert.deepEqual(publicSnapshot(duel), before);
  assert.equal(events.length, eventCount);
});

test("wrong, skipped and correct quizzes preserve all combat and loot decisions", () => {
  const play = (answer) => {
    const d = new Duel(2, 350);
    while (d.phase !== "end") {
      if (d.phase === "cue") {
        if (d.move.kind === "sign") {
          d.press("focus");
          const n = d.move.digit;
          if (answer !== "skip") d.press(String(answer === "wrong" ? (n % 3) + 1 : n));
        } else if (d.move.kind !== "feint") d.press(d.move.kind);
      } else if (d.phase === "book") {
        assert.equal(d.cast("1021"), true);
      }
      finishPhase(d);
    }
    return {
      hits: d.hits,
      combo: d.bestCombo,
      ledger: d.ledger,
      loot: d.loot,
      quizzes: d.quizzes,
      numbers: d.numbers,
    };
  };
  const good = play("correct");
  assert.equal(good.numbers, 3);
  assert.deepEqual(play("wrong"), { ...good, numbers: 0 });
  assert.deepEqual(play("skip"), { ...good, numbers: 0 });
});

test("master conceals true and false starts, then reveals both before the deadline", () => {
  const d = new Duel(2, 771);
  const seen = new Set();
  finishPhase(d);
  while (d.phase !== "book") {
    if (["guard", "feint"].includes(d.move.kind)) {
      seen.add(d.move.kind);
      assert.equal(d.masked, true);
      d.step(d.duration * 0.4);
      assert.equal(d.masked, false);
      assert.ok(d.remaining > 500);
    }
    finishCue(d, d.move);
  }
  assert.deepEqual([...seen].sort(), ["feint", "guard"]);
});

test("sight shows next round immediately and expires after the following spell", () => {
  const d = new Duel(2, 12);
  playRound(d);
  castAndAdvance(d, "1015");
  finishPhase(d);
  while (d.phase !== "book") {
    assert.equal(d.masked, false);
    if (d.move.kind !== "sign") assert.ok(d.remaining > d.config.window);
    finishCue(d, d.move);
  }
  castAndAdvance(d, "1021");
  assert.equal(d.loot.length, 2);
  assert.equal(d.sight, false);
  assert.equal(d.showHelp, false);
  playRound(d);
  assert.equal(d.cast("1015"), false);
  assert.equal(d.cast("1004"), false);
  assert.equal(d.cast("1021"), true);
  assert.equal(d.cast("1021"), false);
  assert.equal(d.loot.length, 3);
});

test("idle feints alone cannot unlock reflection, and an unguarded steal loses the last prize", () => {
  const d = new Duel(2, 88);
  playRound(d);
  castAndAdvance(d, "1021");
  playRound(d, "none");
  assert.ok(d.roundHits > 0);
  assert.equal(d.activeHits, 0);
  assert.equal(d.cast("1004"), false);
  assert.equal(d.cast("1021"), true);
  assert.equal(d.lastCast.lost.id, "051");
  assert.equal(d.loot.length, 0);
  assert.equal(d.cast("1039"), false);
});

test("one reflection per match even after a paused cast", () => {
  const d = new Duel(0, 235);
  playRound(d, "first");
  assert.equal(d.cast("1039"), false);
  assert.equal(d.cast("1004"), true);
  d.step(200);
  d.pause();
  const snapshot = publicSnapshot(d);
  d.step(1e5);
  assert.deepEqual(publicSnapshot(d), snapshot);
  d.resume();
  finishPhase(d);
  playRound(d, "first");
  assert.equal(d.cast("1004"), false);
  assert.equal(d.loot.length, 1);
});

test("standalone build inlines code, styles, WebP art and fonts", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "nen-flow-test-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const dest = join(tmp, "双端对练 1.html");
  execFileSync(process.execPath, [fileURLToPath(new URL("./build-nen-flow.mjs", import.meta.url)), dest]);
  const html = readFileSync(dest, "utf8");
  assert.match(html, /<script>[\s\S]+<\/script>/i);
  assert.doesNotMatch(html, /<script[^>]+\bsrc=|<link[^>]+rel="stylesheet"|<!-- STYLE -->/i);
  assert.match(html, /data:image\/webp;base64,/);
  const style = html.match(/<style>([\s\S]+?)<\/style>/i)?.[1] || "";
  assert.match(style, /data:font\/woff2;base64,/);
  for (const [, url] of style.matchAll(/url\(\s*["']?([^"')]+)/g)) {
    assert.match(url, /^data:/, "CSS still depends on a separate file");
  }
});
