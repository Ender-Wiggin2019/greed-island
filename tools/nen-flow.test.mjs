import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

import { STAGES, makeChart, RhythmGame } from "../experiments/nen-flow/engine.js";

const ACTIONS = new Set(["attack", "guard", "focus", "ten", "number"]);
const ORDINARY_ACTIONS = new Set(["attack", "guard", "focus", "ten"]);

function firstNumber(chart) {
  const numberIndex = chart.findIndex((note) => note.action === "number");
  assert.ok(numberIndex >= 1, "a number note needs a preceding focus note");
  const number = chart[numberIndex];
  const focus = chart[numberIndex - 1];
  assert.equal(focus.action, "focus");
  assert.equal(focus.sign, true);
  return { focus, focusIndex: numberIndex - 1, number, numberIndex };
}

function firstOrdinary(chart) {
  const index = chart.findIndex((note) => ORDINARY_ACTIONS.has(note.action));
  assert.ok(index >= 0, "chart should contain an ordinary note");
  return { index, note: chart[index] };
}

function gameAt(game, index, offset = 0) {
  const note = game.chart[index];
  assert.ok(note, `chart should contain note ${index}`);
  game.advance(note.beat + offset);
  assert.equal(game.index, index);
  assert.deepEqual(game.current, note);
  return note;
}

function playChart(level, seed, { answerNumbers = true } = {}) {
  const game = new RhythmGame(level, seed);
  let guard = 0;
  while (!game.done) {
    assert.ok(++guard <= game.chart.length * 3, "playback should settle each chart note");
    const note = game.current;
    assert.ok(note, "a live game should expose its next note");
    if (note.action === "number") {
      if (answerNumbers) game.press(String(note.digit), note.beat - 0.2);
      else game.advance(note.beat + 0.7);
    } else {
      game.press(note.action, note.beat);
    }
  }
  return game;
}

test("STAGES exposes three playable BPM stages with ordinary-hit thresholds", () => {
  assert.equal(STAGES.length, 3);
  for (const stage of STAGES) {
    assert.ok(stage && typeof stage === "object");
    assert.ok(Number.isFinite(stage.bpm) && stage.bpm > 0, "stage bpm should be positive");
    assert.ok(Number.isInteger(stage.need) && stage.need > 0, "stage need should be a positive integer");
  }
});

test("makeChart is deterministic and emits ordered, labelled beat notes", () => {
  const chart = makeChart(0, 12345);
  assert.ok(chart.length >= 2);
  assert.deepEqual(chart, makeChart(0, 12345));
  assert.notDeepEqual(chart, makeChart(0, 24680));

  let previousBeat = 3;
  for (const note of chart) {
    assert.ok(note && typeof note === "object");
    assert.ok(Number.isInteger(note.beat) && note.beat >= 4);
    assert.ok(note.beat > previousBeat, "beats should be strictly increasing");
    assert.ok(ACTIONS.has(note.action), `unknown action ${note.action}`);
    assert.equal(typeof note.label, "string");
    assert.ok(note.label.length > 0, "every note should have a visible label");
    previousBeat = note.beat;
  }
});

test("level zero contains only ordinary actions and at least two signed number groups", () => {
  const chart = makeChart(0, 12345);
  const numbers = chart.filter((note) => note.action === "number");
  assert.ok(numbers.length >= 2);

  for (const note of chart) assert.ok(new Set(["attack", "guard", "focus", "number"]).has(note.action));
  for (const number of numbers) {
    const index = chart.indexOf(number);
    assert.equal(chart[index - 1]?.action, "focus");
    assert.equal(chart[index - 1]?.sign, true);
    assert.ok([1, 2, 3].includes(number.digit));
  }
});

test("higher levels add ten and contain no number notes; the final level names a pinch of gunpowder", () => {
  for (const level of [1, 2]) {
    const chart = makeChart(level, 12345);
    assert.equal(
      chart.some((note) => note.action === "ten"),
      true,
    );
    assert.equal(
      chart.some((note) => note.action === "number"),
      false,
    );
  }

  assert.equal(
    makeChart(2, 12345).some((note) => note.label.includes("一撮火药")),
    true,
  );
});

test("RhythmGame exposes the chart cursor, score counters, and empty result state", () => {
  const game = new RhythmGame(0, 12345);
  assert.deepEqual(game.chart, makeChart(0, 12345));
  assert.equal(game.index, 0);
  assert.deepEqual(game.current, game.chart[0]);
  assert.equal(game.hits, 0);
  assert.equal(game.combo, 0);
  assert.equal(game.bestCombo, 0);
  assert.equal(game.perfect, 0);
  assert.equal(game.numbers, 0);
  assert.equal(game.passed, false);
  assert.equal(game.done, false);
  assert.deepEqual(game.results, []);
});

test("exact ordinary input is perfect, while input one fifth of a beat early is good", () => {
  const chart = makeChart(0, 12345);
  const { index, note } = firstOrdinary(chart);

  const perfectGame = new RhythmGame(0, 12345);
  gameAt(perfectGame, index);
  perfectGame.press(note.action, note.beat);
  assert.equal(perfectGame.hits, 1);
  assert.equal(perfectGame.combo, 1);
  assert.equal(perfectGame.bestCombo, 1);
  assert.equal(perfectGame.perfect, 1);
  assert.equal(perfectGame.results.length, index + 1);
  assert.equal(perfectGame.index, index + 1);

  const goodGame = new RhythmGame(0, 12345);
  gameAt(goodGame, index, -0.21);
  goodGame.press(note.action, note.beat - 0.21);
  assert.equal(goodGame.hits, 1);
  assert.equal(goodGame.combo, 1);
  assert.equal(goodGame.perfect, 0);
  assert.equal(goodGame.results.length, index + 1);
});

test("an early ordinary press is harmless, and a wrong in-window key settles once", () => {
  const chart = makeChart(0, 12345);
  const { index, note } = firstOrdinary(chart);
  const early = new RhythmGame(0, 12345);
  gameAt(early, index, -0.5);
  early.press(note.action, note.beat - 0.5);
  assert.equal(early.index, index);
  assert.equal(early.results.length, index);
  assert.equal(early.hits, 0);
  early.press(note.action, note.beat);
  assert.equal(early.hits, 1, "the same note remains playable after an early press");

  const wrong = new RhythmGame(0, 12345);
  gameAt(wrong, index);
  const wrongKey = [...ORDINARY_ACTIONS].find((action) => action !== note.action);
  wrong.press(wrongKey, note.beat);
  assert.equal(wrong.hits, 0);
  assert.equal(wrong.combo, 0);
  assert.equal(wrong.results.length, index + 1);
  wrong.press(wrongKey, note.beat);
  wrong.press(note.action, note.beat);
  assert.equal(wrong.results.length, index + 1, "a note settles at most once");
  assert.equal(wrong.hits, 0);
});

test("advance respects the stage window, has timed out by +0.65 beats, and cannot rewind", () => {
  const game = new RhythmGame(0, 12345);
  const { index, note } = firstOrdinary(game.chart);
  gameAt(game, index, STAGES[0].window);
  assert.equal(game.results.length, index);

  game.advance(note.beat + STAGES[0].window + 0.001);
  assert.equal(game.results.length, index + 1);
  assert.equal(game.index, index + 1);
  const settled = { index: game.index, resultCount: game.results.length };

  game.advance(note.beat + 0.65);
  game.advance(note.beat - 0.1);
  assert.deepEqual({ index: game.index, resultCount: game.results.length }, settled);

  game.advance(game.chart.at(-1).beat + 0.7);
  assert.equal(game.done, true);
  assert.equal(game.passed, false);
  assert.equal(game.hits, 0);
});

test("a correct full chart passes every stage, counts only ordinary hits, and records one result per note", () => {
  for (const level of [0, 1, 2]) {
    const game = playChart(level, 24680);
    const ordinaryCount = game.chart.filter((note) => note.action !== "number").length;
    const numberCount = game.chart.filter((note) => note.action === "number").length;
    assert.equal(game.done, true);
    assert.equal(game.passed, true);
    assert.equal(game.hits, ordinaryCount);
    assert.equal(game.numbers, numberCount);
    assert.equal(game.results.length, game.chart.length);
    assert.equal(game.index, game.chart.length);
    assert.equal(game.current, null);
    assert.equal(game.combo, ordinaryCount);
    assert.equal(game.bestCombo, ordinaryCount);
    assert.ok(game.perfect >= ordinaryCount);
    assert.ok(game.hits >= STAGES[level].need);
  }
});

test("wrong or missed number answers never change ordinary hit, combo, or pass state", () => {
  const seed = 97531;
  const chart = makeChart(0, seed);
  const { focus, number, numberIndex } = firstNumber(chart);
  const wrongDigit = String(number.digit === 1 ? 2 : 1);

  const wrong = new RhythmGame(0, seed);
  gameAt(wrong, numberIndex - 1, 0);
  wrong.press("focus", focus.beat);
  const afterFocus = { hits: wrong.hits, combo: wrong.combo, numbers: wrong.numbers };
  wrong.press(wrongDigit, number.beat - 0.2);
  assert.deepEqual({ hits: wrong.hits, combo: wrong.combo, numbers: wrong.numbers }, afterFocus);
  wrong.advance(number.beat + 0.7);
  assert.deepEqual({ hits: wrong.hits, combo: wrong.combo, numbers: wrong.numbers }, afterFocus);

  const missed = playChart(0, seed, { answerNumbers: false });
  const ordinaryCount = missed.chart.filter((note) => note.action !== "number").length;
  assert.equal(missed.numbers, 0);
  assert.equal(missed.hits, ordinaryCount);
  assert.equal(missed.passed, true);
  assert.equal(missed.combo, ordinaryCount);
});

test("number input is gated until its signed focus succeeds, then accepts a slightly early answer", () => {
  const seed = 13579;
  const chart = makeChart(0, seed);
  const { focus, number, focusIndex, numberIndex } = firstNumber(chart);
  const game = new RhythmGame(0, seed);
  gameAt(game, focusIndex);

  const beforeFocus = { index: game.index, results: game.results.length, numbers: game.numbers };
  game.press(String(number.digit), focus.beat - 0.05);
  assert.deepEqual({ index: game.index, results: game.results.length, numbers: game.numbers }, beforeFocus);

  game.press("focus", focus.beat);
  assert.equal(game.index, numberIndex);
  const afterFocus = { hits: game.hits, combo: game.combo, numbers: game.numbers };
  game.press(String(number.digit), number.beat - 0.2);
  assert.equal(game.numbers, afterFocus.numbers + 1);
  assert.equal(game.hits, afterFocus.hits, "number answers are not ordinary hits");
  assert.equal(game.combo, afterFocus.combo, "number answers do not break a combo");
});

test("ten is a normal playable action on both higher levels", () => {
  for (const level of [1, 2]) {
    const game = new RhythmGame(level, 86420);
    const { index } = firstOrdinary(game.chart);
    const tenIndex = game.chart.findIndex((note) => note.action === "ten");
    assert.ok(tenIndex >= 0);
    const ten = game.chart[tenIndex];
    gameAt(game, tenIndex);
    assert.equal(game.current.action, "ten");
    game.press("ten", ten.beat);
    assert.equal(game.hits, 1);
    assert.equal(game.combo, 1);
    assert.equal(game.results.length, tenIndex + 1);
    assert.ok(index >= 0);
  }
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

test("each lesson shuffles 1, 2 and 3 without changing its musical cues", () => {
  const permutations = new Set();
  const beats = new Set();
  for (let i = 0; i < 100; i++) {
    const chart = makeChart(0, i * 16069);
    beats.add(chart.map((n) => n.action + n.beat).join(" "));
    const digits = chart.filter((n) => n.action === "number").map((n) => n.digit);
    permutations.add(digits.join(""));
    assert.deepEqual(digits.sort(), [1, 2, 3]);
  }
  assert.equal(permutations.size, 6);
  assert.equal(beats.size, 1);
});

test("a missed or wrong focus never reveals a number, even with a guessed digit", () => {
  for (const tap of [null, "guard"]) {
    const game = new RhythmGame(0, 627);
    const { focus, number } = firstNumber(game.chart);
    if (tap) game.press(tap, focus.beat);
    game.advance(focus.beat + 0.6);
    assert.equal(game.reading, false);
    assert.equal(game.open, false);
    assert.equal(game.press(String(number.digit), number.beat), null);
    assert.equal(game.numbers, 0);
    game.advance(number.beat + 0.6);
    assert.equal(game.last.grade, "skip");
    assert.equal(game.current.action, "guard");
    assert.equal(game.press("guard", game.current.beat).grade, "perfect");
  }
});

test("the illuminated window counts both edges once, then closes for the next note", () => {
  for (const [level, stage] of STAGES.entries()) {
    for (const side of [-1, 1]) {
      const g = new RhythmGame(level, 41);
      const note = g.current;
      g.advance(note.beat - stage.window - 0.0001);
      assert.equal(g.open, false);
      const at = note.beat + side * stage.window;
      g.advance(at);
      assert.equal(g.open, true);
      assert.equal(g.press(note.action, at).grade, "good");
      assert.equal(g.press(note.action, at), null);
      assert.equal(g.index, 1);
      assert.equal(g.open, false);
    }
  }
});

test("the clear threshold only counts ordinary hits and requires finishing the chart", () => {
  for (const [level, stage] of STAGES.entries()) {
    for (const target of [stage.need, stage.need - 1]) {
      const g = new RhythmGame(level, 376);
      for (const n of g.chart) {
        if (g.hits === target) break;
        if (n.action !== "number") g.press(n.action, n.beat);
      }
      assert.equal(g.passed, false);
      g.advance(g.endBeat);
      assert.equal(g.hits, target);
      assert.equal(g.passed, target === stage.need);
      assert.equal(g.results.length, g.chart.length);
    }
  }
});
