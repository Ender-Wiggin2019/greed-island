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
  assert.equal(effectLineAtLevel("收益提升 +20%～+50%", 1, 5).text, "收益提升 +20%");
  assert.equal(effectLineAtLevel("收益提升 +20%～+50%", 5, 5).text, "收益提升 +50%");
  assert.equal(effectLineAtLevel("权重提升 ×1.4～×2.0", 3, 5).value, "×1.7");
  assert.equal(effectLineAtLevel("30%～65% 概率重播", 2, 5).value, "39%");
  assert.equal(effectLineAtLevel("没有区间的效果", 3).value, null);
});

test("buildGrowthEntry walks every level crossed on Phase B unified curves", () => {
  // 022 (A-rank): thresholds [0, 1, 3, 6, 11, 18, 27]; 0 -> 4 exp = Lv.1 -> Lv.3 (1/3 into Lv.3)
  const e = buildGrowthEntry("022", 0, 4);
  assert.ok(e);
  assert.equal(e.fromLevel, 1);
  assert.equal(e.toLevel, 3);
  assert.equal(e.maxLevel, 7);
  assert.equal(e.leveledUp, true);
  assert.deepEqual(
    e.segments.map((s) => [s.level, s.levelUp]),
    [[1, true], [2, true], [3, false]],
  );
  assert.equal(e.segments.at(-1)?.to, 0.333);
  assert.equal(e.toNext, 2);
  assert.deepEqual(e.stat && [e.stat.from, e.stat.to, e.stat.unit], ["16", "20", "coin"]);
});

test("a gain without level-up keeps one partial segment", () => {
  const e = buildGrowthEntry("022", 3, 4);
  assert.ok(e);
  assert.equal(e.leveledUp, false);
  assert.equal(e.segments.length, 1);
  assert.equal(e.segments[0].from, 0);
  assert.equal(e.segments[0].to, 0.333);
});

test("maxing out ends on a full MAX bar (Lv.7 for A-rank, Lv.3 for SS-rank)", () => {
  const e = buildGrowthEntry("022", 20, 27);
  assert.ok(e);
  assert.equal(e.toLevel, 7);
  assert.equal(e.maxed, true);
  assert.equal(e.toNext, null);
  assert.equal(e.segments.at(-1)?.to, 1);

  // SS card (002) maxes at Lv.3 with 12 EXP (4 / 8)
  const ss = buildGrowthEntry("002", 0, 12);
  assert.ok(ss);
  assert.equal(ss.toLevel, 3);
  assert.equal(ss.maxLevel, 3);
  assert.equal(ss.maxed, true);
});

test("diffCardGrowth reports 055 copies, skips unhatched eggs, and tracks hatched Master Eggs post-12 EXP", () => {
  assert.equal(isGrowthTracked("037"), false);
  assert.equal(isGrowthTracked("037", 6), false);
  assert.equal(isGrowthTracked("037", 13), true);
  assert.equal(isGrowthTracked("007", 20), false);
  assert.equal(isGrowthTracked("055"), true);
  assert.equal(diffCardGrowth({}, { "055": 1 })[0].toLevel, 2);
  const list = diffCardGrowth({ "022": 1, "037": 0, "009": 5 }, { "022": 3, "037": 6, "009": 2, "049": 1 });
  assert.deepEqual(list.map((e) => e.cardId), ["022", "049"]);
  // Hatched 7-tier master egg 040 (12 -> 15 EXP) reports Lv.1 -> Lv.3; 5-tier 039 (12 -> 39) reports Lv.1 -> Lv.5 (+2 -> +4 pages)
  const eggGrowth = diffCardGrowth({ "040": 12 }, { "040": 15 });
  assert.equal(eggGrowth.length, 1);
  assert.equal(eggGrowth[0].fromLevel, 1);
  assert.equal(eggGrowth[0].toLevel, 3);
  const capEggGrowth = diffCardGrowth({ "039": 12 }, { "039": 39 });
  assert.equal(capEggGrowth.length, 1);
  assert.equal(capEggGrowth[0].fromLevel, 1);
  assert.equal(capEggGrowth[0].toLevel, 5);
  assert.equal(capEggGrowth[0].stat?.from, "+2 页");
  assert.equal(capEggGrowth[0].stat?.to, "+4 页");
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

test("the growth report uses the same final Lv.7 base values as the current workbench", () => {
  for (const [id, maxExp, expected] of [
    ["022", 27, "28"],
    ["046", 27, "42"],
    ["009", 32, "26"],
    ["069", 24, "27"],
    ["078", 24, "40"],
    ["097", 27, "58"],
    ["008", 32, "13"],
    ["006", 27, "×1.48"],
    ["093", 24, "×1.6"],
  ] as const) {
    assert.equal(buildGrowthEntry(id, 0, maxExp)?.stat?.to, expected, id);
  }
});
