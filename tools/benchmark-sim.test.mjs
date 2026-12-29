import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHETYPE_IDS,
  ARCHETYPES,
  SCENARIOS,
  compareBenchmarks,
  formatMarkdownReport,
  runBenchmark,
  simulatePlayer,
} from "./benchmark-sim.mjs";

test("simulatePlayer is deterministic for the same seed and completes with zero softlocks", () => {
  const a = simulatePlayer({ archetype: "shop_default", seed: 7, duration: 30, checkpoints: [0, 10, 30], recordTrace: true });
  const b = simulatePlayer({ archetype: "shop_default", seed: 7, duration: 30, checkpoints: [0, 10, 30], recordTrace: true });
  assert.deepEqual(a.checkpoints, b.checkpoints);
  assert.deepEqual(a.unlockAt, b.unlockAt);
  assert.equal(a.softlockErrors, 0);
  assert.ok(a.trace.length >= 5, "trace records realistic player steps");
  assert.equal(a.checkpoints[0].unlockedPacks, 1, "minute-0 has zero snowball unlocks (only relic starter open)");
  assert.equal(a.checkpoints[0].freePacks, 0, "minute-0 opens zero free packs for shop_default");
});

test("shop_default can roll 025 past the max-level threshold without maxing it", () => {
  const run = simulatePlayer({ archetype: "shop_default", seed: 1, duration: 60, checkpoints: [60] });
  const hour = run.checkpoints[60];
  assert.ok(hour.diceRolls >= 18);
  assert.ok(hour.diceExp < 18);
});

test("runBenchmark covers all 6 archetypes, produces health scorecard, markdown, and baseline comparisons", () => {
  assert.equal(ARCHETYPE_IDS.length, 6);
  assert.ok(SCENARIOS.burst && SCENARIOS.early && SCENARIOS.standard && SCENARIOS.endgame);

  const base = runBenchmark({
    scenario: "early",
    archetypes: ["shop_default", "casual", "relic_grinder", "no_book_clicker"],
    seeds: 3,
    duration: 20,
    checkpoints: [0, 10, 20],
  });
  assert.equal(base.meta.seeds, 3);
  assert.ok(base.health.length >= 4);
  assert.equal(base.health.find((h) => h.id === "ZERO_SOFTLOCKS")?.status, "PASS");
  assert.equal(base.health.find((h) => h.id === "M0_NO_SNOWBALL")?.status, "PASS");
  assert.equal(base.archetypes.no_book_clicker.checkpoints[20].widgetActions, 0);

  // What-if override test + A/B comparison
  const tighter = runBenchmark({
    scenario: "early",
    archetypes: ["shop_default", "casual", "relic_grinder", "no_book_clicker"],
    seeds: 3,
    duration: 20,
    checkpoints: [0, 10, 20],
    overrides: { starterCoins: 50 },
    includeTrace: true,
  });
  const diffs = compareBenchmarks(tighter, base);
  assert.ok(diffs.length > 0);
  const m0Diff = diffs.find((d) => d.archetype === "shop_default" && d.minute === 0);
  assert.ok(m0Diff && m0Diff.paidPacksDelta > 0, "raising starterCoins from 0 to 50 increases minute-0 paid packs");

  const md = formatMarkdownReport(tighter, diffs);
  assert.match(md, /节奏健康度评分卡/);
  assert.match(md, /与基线对比/);
  assert.match(md, /单局玩家行为实录/);
  assert.ok(Object.keys(ARCHETYPES).every((id) => typeof ARCHETYPES[id].label === "string"));
});
