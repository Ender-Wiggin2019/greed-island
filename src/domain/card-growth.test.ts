import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGrowthEntry,
  diffCardGrowth,
  effectLineAtLevel,
  isGrowthTracked,
  mergeGrowthEntries,
} from "./card-growth.ts";

test("effectLineAtLevel resolves ranges to the level value", () => {
  assert.equal(effectLineAtLevel("收益提升 +20%～+50%", 1).text, "收益提升 +20%");
  assert.equal(effectLineAtLevel("收益提升 +20%～+50%", 5).text, "收益提升 +50%");
  assert.equal(effectLineAtLevel("权重提升 ×1.4～×2.0", 3).value, "×1.7");
  assert.equal(effectLineAtLevel("30%～65% 概率重播", 2).value, "39%");
  assert.equal(effectLineAtLevel("没有区间的效果", 3).value, null);
});

test("buildGrowthEntry walks every level crossed as a bar segment", () => {
  // 022: thresholds [0,1,3,8,18]; 0 → 4 exp = Lv.1 → Lv.3 (1/5 into Lv.3)
  const e = buildGrowthEntry("022", 0, 4);
  assert.ok(e);
  assert.equal(e.fromLevel, 1);
  assert.equal(e.toLevel, 3);
  assert.equal(e.leveledUp, true);
  assert.deepEqual(
    e.segments.map((s) => [s.level, s.levelUp]),
    [[1, true], [2, true], [3, false]],
  );
  assert.equal(e.segments.at(-1)?.to, 0.2);
  assert.equal(e.toNext, 4);
  assert.deepEqual(e.stat && [e.stat.from, e.stat.to, e.stat.unit], ["16", "20", "coin"]);
});

test("a gain without level-up keeps one partial segment", () => {
  const e = buildGrowthEntry("022", 3, 4);
  assert.ok(e);
  assert.equal(e.leveledUp, false);
  assert.equal(e.segments.length, 1);
  assert.equal(e.segments[0].from, 0);
  assert.equal(e.segments[0].to, 0.2);
});

test("maxing out ends on a full MAX bar", () => {
  const e = buildGrowthEntry("022", 14, 20);
  assert.ok(e);
  assert.equal(e.maxed, true);
  assert.equal(e.toNext, null);
  assert.equal(e.segments.at(-1)?.to, 1);
});

test("diffCardGrowth reports 055 copies and ignores eggs and drops", () => {
  assert.equal(isGrowthTracked("037"), false);
  assert.equal(isGrowthTracked("007"), false);
  assert.equal(isGrowthTracked("055"), true);
  assert.equal(diffCardGrowth({}, { "055": 1 })[0].toLevel, 2);
  const list = diffCardGrowth({ "022": 1, "037": 0, "009": 5 }, { "022": 3, "037": 6, "009": 2, "049": 1 });
  assert.deepEqual(list.map((e) => e.cardId), ["022", "049"]);
  assert.equal(diffCardGrowth(null, { "022": 3 }).length, 0);
});

test("mergeGrowthEntries keeps the earliest before and latest after", () => {
  const a = diffCardGrowth({ "022": 0 }, { "022": 1 });
  const b = diffCardGrowth({ "022": 1 }, { "022": 3 });
  const m = mergeGrowthEntries(a, b);
  assert.equal(m.length, 1);
  assert.equal(m[0].beforeExp, 0);
  assert.equal(m[0].afterExp, 3);
  assert.equal(m[0].toLevel, 3);
});

test("the growth report uses the same final base values as the current workbench", () => {
  for (const [id, expected] of Object.entries({
    "022": "24", "046": "36", "009": "22", "069": "23", "078": "34",
    "097": "44", "008": "11", "006": "×1.36", "093": "×1.32",
  })) assert.equal(buildGrowthEntry(id, 0, 18)?.stat?.to, expected, id);
});
