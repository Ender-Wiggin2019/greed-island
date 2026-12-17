import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

import { STAGES, makeChart, replayPhrase, RhythmGame } from "../experiments/nen-flow/engine.js";

const ROUNDS = 3;
const EPSILON = 1e-9;
const MISS_EPSILON = 1e-5;
const ACTIONS = new Set(["attack", "guard", "focus", "ten", "number"]);
const ORDINARY = new Set(["attack", "guard", "focus", "ten"]);
const biskyIndex = STAGES.findIndex((stage) => stage.id === "bisky");
const hisokaIndex = STAGES.findIndex((stage) => stage.id === "hisoka");
const genthruIndex = STAGES.findIndex((stage) => stage.id === "genthru");

function ordinary(chart) {
  return chart.filter((note) => ORDINARY.has(note.action));
}

function wrongDigit(note) {
  return String(note.digit === 1 ? 2 : 1);
}

function finishBonus(game, mode = "wrong") {
  const note = game.current;
  assert.equal(note?.action, "number");
  if (!game.reading) {
    game.advance(note.closes + MISS_EPSILON);
    return null;
  }
  const key = mode === "correct" ? String(note.digit) : wrongDigit(note);
  return game.press(key, note.beat);
}

function runOutcomes(level, seed, outcomes, round = 1, bonusMode = "wrong") {
  const game = new RhythmGame(level, seed, round);
  let ordinaryIndex = 0;
  while (!game.done && ordinaryIndex < outcomes.length) {
    const note = game.current;
    if (note.action === "number") {
      finishBonus(game, bonusMode);
      continue;
    }
    const outcome = outcomes[ordinaryIndex++];
    if (outcome === "hit") assert.ok(game.press(note.action, note.beat));
    else game.advance(note.closes + MISS_EPSILON);
  }
  assert.equal(ordinaryIndex, outcomes.length);
  assert.equal(game.done, true, "the supplied hit/miss sequence should decide the phrase");
  return game;
}

function assertDynamicEnd(game) {
  assert.ok(game.done);
  assert.equal(game.endBeat, Math.ceil(game.last.at) + 2);
  assert.equal(game.total, game.hits + game.misses);
  assert.equal(game.total, game.results.filter((result) => result.note.action !== "number").length);
}

test("the shared domain has 13 named opponents and dynamic stance thresholds", () => {
  assert.equal(STAGES.length, 13);
  assert.equal(new Set(STAGES.map((stage) => stage.id)).size, 13);
  assert.equal(new Set(STAGES.map((stage) => stage.person)).size, 13);
  assert.equal(STAGES[biskyIndex].need, 4);
  assert.equal(STAGES[biskyIndex].limit, 4);
  assert.equal(STAGES[hisokaIndex].need, 5);
  assert.equal(STAGES[hisokaIndex].limit, 3);
  assert.ok(
    STAGES.filter((stage) => stage.band === 0 && stage.id !== "bisky").every(
      (stage) => stage.need === 4 && stage.limit === 3,
    ),
    "early opponents should break at four hits or three misses",
  );
  for (const stage of STAGES) assert.equal(stage.count, stage.need + stage.limit - 1);
});

test("charts are deterministic, leave room for exactly the maximum ordinary cues, and share home labels/icons", () => {
  for (let level = 0; level < STAGES.length; level++) {
    const stage = STAGES[level];
    for (let round = 1; round <= ROUNDS; round++) {
      const chart = makeChart(level, 20261217, round);
      assert.deepEqual(chart, makeChart(level, 20261217, round));
      const moves = ordinary(chart);
      assert.equal(moves.length, stage.count);
      assert.ok(moves.length <= stage.need + stage.limit - 1);

      let previousBeat = 3;
      let previousMove = null;
      for (const note of chart) {
        assert.ok(ACTIONS.has(note.action));
        assert.ok(Number.isInteger(note.beat) && note.beat >= 4);
        assert.ok(note.beat > previousBeat);
        assert.equal(typeof note.label, "string");
        assert.ok(note.label.length > 0);
        if (ORDINARY.has(note.action)) {
          if (previousMove) assert.ok(note.beat - previousMove.beat >= 4, "ordinary cues cannot overlap");
          assert.ok(Number.isFinite(note.opens) && Number.isFinite(note.closes));
          assert.ok(note.opens < note.beat && note.beat < note.closes);
          assert.ok(
            Object.values(stage.calls).some(([label, icon]) => label === note.label && icon === note.icon),
            "chart art should use the same call mapping shown at home",
          );
          if (previousMove) assert.ok(previousMove.closes < note.opens, "ordinary windows must not overlap");
          previousMove = note;
        }
        previousBeat = note.beat;
      }

      assert.equal(chart.filter((note) => note.action === "number").length, level === biskyIndex ? 1 : 0);
    }
  }
});

test("Bisky's bonus question follows a signed focus and arrives before the earliest possible ending", () => {
  const stage = STAGES[biskyIndex];
  for (let round = 1; round <= ROUNDS; round++) {
    const chart = makeChart(biskyIndex, 9137, round);
    const numberIndex = chart.findIndex((note) => note.action === "number");
    assert.ok(numberIndex > 0);
    assert.equal(chart[numberIndex - 1].action, "focus");
    assert.equal(chart[numberIndex - 1].sign, true);
    assert.ok([1, 2, 3].includes(chart[numberIndex].digit));
    assert.ok(ordinary(chart.slice(0, numberIndex)).length < stage.need);
  }
});

test("actual response windows are 3100 ms for Bisky, 2800 ms for Hisoka, and at least 2650 ms for Genthru", () => {
  const expected = new Map([
    [biskyIndex, 3100],
    [hisokaIndex, 2800],
  ]);
  for (const [level, minimum] of [
    [biskyIndex, 3100],
    [hisokaIndex, 2800],
    [genthruIndex, 2650],
  ]) {
    const stage = STAGES[level];
    const note = ordinary(makeChart(level, 41, 1))[0];
    const availableMs = ((note.closes - note.opens) * 60000) / stage.bpm;
    if (expected.has(level)) assert.ok(Math.abs(availableMs - expected.get(level)) < 1);
    else assert.ok(availableMs >= minimum - 1e-6);
  }
});

test("both window boundaries accept a key within epsilon, while an earlier key is harmless", () => {
  for (const level of [biskyIndex, hisokaIndex, genthruIndex]) {
    const first = ordinary(makeChart(level, 41, 1))[0];
    const early = new RhythmGame(level, 41, 1);
    assert.equal(early.press(first.action, first.opens - EPSILON).ok, true);

    const late = new RhythmGame(level, 41, 1);
    assert.equal(late.press(first.action, first.closes + EPSILON).ok, true);

    const tooEarly = new RhythmGame(level, 41, 1);
    assert.equal(tooEarly.press(first.action, first.opens - 0.0001), null);
    assert.equal(tooEarly.index, 0);
  }
});

test("uninterrupted success ends as soon as need hits are reached", () => {
  for (let level = 0; level < STAGES.length; level++) {
    const stage = STAGES[level];
    const game = runOutcomes(level, 24680, Array(stage.need).fill("hit"), 1, "correct");
    assert.equal(game.passed, true);
    assert.equal(game.hits, stage.need);
    assert.equal(game.misses, 0);
    assert.equal(game.total, stage.need);
    assert.ok(game.total < stage.count, "success should finish before consuming the maximum chart");
    assertDynamicEnd(game);
  }
});

test("all misses fail at limit without subtracting hits or counting the bonus question", () => {
  for (const level of [biskyIndex, 1, hisokaIndex, genthruIndex]) {
    const stage = STAGES[level];
    const game = runOutcomes(level, 97531, Array(stage.limit).fill("miss"));
    assert.equal(game.passed, false);
    assert.equal(game.hits, 0);
    assert.equal(game.misses, stage.limit);
    assert.equal(game.numbers, 0);
    assertDynamicEnd(game);
  }
});

test("mixed hit/miss sequences decide on the last possible ordinary cue", () => {
  for (const level of [biskyIndex, 1, hisokaIndex]) {
    const stage = STAGES[level];
    const pass = runOutcomes(level, 376, [
      ...Array(stage.limit - 1).fill("miss"),
      ...Array(stage.need).fill("hit"),
    ]);
    assert.equal(pass.hits, stage.need);
    assert.equal(pass.misses, stage.limit - 1);
    assert.equal(pass.passed, true);
    assert.equal(pass.total, stage.count);
    assertDynamicEnd(pass);

    const fail = runOutcomes(level, 377, [
      ...Array(stage.need - 1).fill("hit"),
      ...Array(stage.limit).fill("miss"),
    ]);
    assert.equal(fail.hits, stage.need - 1);
    assert.equal(fail.misses, stage.limit);
    assert.equal(fail.passed, false);
    assert.equal(fail.total, stage.count);
    assertDynamicEnd(fail);
  }
});

test("a wrong Bisky number answer is only a bonus miss and cannot change the stance result", () => {
  const wrong = runOutcomes(biskyIndex, 627, Array(STAGES[biskyIndex].need).fill("hit"), 1, "wrong");
  const correct = runOutcomes(biskyIndex, 627, Array(STAGES[biskyIndex].need).fill("hit"), 1, "correct");
  assert.equal(wrong.hits, correct.hits);
  assert.equal(wrong.misses, correct.misses);
  assert.equal(wrong.passed, correct.passed);
  assert.equal(wrong.numbers, 0);
  assert.equal(correct.numbers, 1);
});

test("replayPhrase recomputes valid taps and rejects any tap after the decisive result", () => {
  const outcomes = [
    ...Array(STAGES[biskyIndex].limit - 1).fill("miss"),
    ...Array(STAGES[biskyIndex].need).fill("hit"),
  ];
  const source = runOutcomes(biskyIndex, 13579, outcomes, 1, "wrong");
  const replay = replayPhrase(new RhythmGame(biskyIndex, 13579, 1), source.taps);
  assert.deepEqual(replay, source.score);

  const afterDecisive = [...source.taps, { key: source.chart[0].action, at: source.last.at + 0.1 }];
  assert.equal(replayPhrase(new RhythmGame(biskyIndex, 13579, 1), afterDecisive), null);
  assert.equal(replayPhrase(new RhythmGame(biskyIndex, 13579, 1), [{ key: "not-a-key", at: 4 }]), null);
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

test("missing the raised palm removes the unused finger prompt without delaying or shortening the next tell", () => {
  const g = new RhythmGame(0, 123, 1);
  while (!g.current.sign) g.press(g.current.action, g.current.beat);
  const palm = g.current;
  g.press("guard", palm.beat);
  assert.equal(g.misses, 1);
  assert.equal(g.reading, false);
  assert.notEqual(g.current.action, "number");
  assert.equal(g.current.beat - palm.beat, 4);
  assert.ok(Math.abs(((g.current.closes - g.current.opens) * 60000) / g.stage.bpm - 3100) < 0.01);
  while (!g.done) g.press(g.current.action, g.current.beat);
  assert.deepEqual(replayPhrase(new RhythmGame(0, 123, 1), g.taps), g.score);
});
