import test from "node:test";
import assert from "node:assert/strict";
import { advanceCountTime, COUNT_DURATION, endingCountAt, endingFanIds } from "./ending-count.js";
import { REGULAR_ENDING_CARD_IDS } from "../domain/endings.js";

test("first-clear roll starts empty, visits every slot at 60 Hz and waits at 166 before GAME CLEAR", () => {
  assert.deepEqual(endingCountAt(500), { count: 0, beat: 0, done: false });
  const frames = Array.from({ length: Math.ceil(COUNT_DURATION * 60 / 1000) }, (_, i) => endingCountAt(i * 1000 / 60));
  assert.deepEqual([...new Set(frames.map(f => f.count))], Array.from({ length: 167 }, (_, i) => i));
  assert.deepEqual([...new Set(frames.map(f => f.beat))], Array.from({ length: 17 }, (_, i) => i));
  assert.ok(frames.every((f, i) => !f.done && (!i || f.count >= frames[i - 1].count)));
  assert.deepEqual(endingCountAt(COUNT_DURATION - 1000), { count: 166, beat: 16, done: false });
  assert.deepEqual(endingCountAt(COUNT_DURATION), { count: 166, beat: 16, done: true });
  assert.deepEqual(endingCountAt(60000), endingCountAt(COUNT_DURATION));
});

test("the final four cards land on separate, progressively slower beats", () => {
  const starts = [];
  for (let ms = 0; ms < COUNT_DURATION; ms++) {
    const { count, beat } = endingCountAt(ms);
    if (count >= 162) {
      assert.equal(beat, count - 150);
      starts[count - 162] ??= ms;
    }
  }
  assert.equal(starts.length, 5);
  const gaps = starts.slice(1).map((ms, i) => ms - starts[i]);
  assert.ok(gaps.every((gap, i) => gap > (gaps[i - 1] ?? 200)));
});

test("the fan recalls the registered first and last cards, excluding duplicates, GM and the island gift", () => {
  const ids = [...REGULAR_ENDING_CARD_IDS].reverse();
  const fan = endingFanIds(["-001", ids[0], ...ids, "island-owner", "bogus", ids[0]]);
  assert.equal(fan[0], ids[0]);
  assert.deepEqual(fan.slice(-4), ids.slice(-4));
  assert.equal(new Set(fan).size, 16);
  assert.ok(fan.every(id => ids.includes(id)));
  assert.equal(endingFanIds().length, 16);
});

test("a 30 Hz screen and a suspended frame still show every count in order", () => {
  let elapsed = 0;
  const values = new Set([0]);
  for (let i = 0; i < 330 && elapsed < COUNT_DURATION; i++) {
    elapsed = advanceCountTime(elapsed, i === 111 ? 4000 : 1000 / 30);
    values.add(endingCountAt(elapsed).count);
  }
  assert.deepEqual([...values], Array.from({ length: 167 }, (_, i) => i));
  assert.ok(endingCountAt(elapsed).done);
});
