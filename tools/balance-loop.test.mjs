import test from "node:test";
import assert from "node:assert/strict";
import {
  BALANCE_LOOP_SCHEMA,
  PURCHASES_PER_RUN,
  runBalanceLoop,
} from "./balance-loop.mjs";

test("balance loop is deterministic and keeps the fixed 220-pack contract", async () => {
  const first = await runBalanceLoop({ seeds: [7], scenarios: ["villager"] });
  const second = await runBalanceLoop({ seeds: [7], scenarios: ["villager"] });
  assert.deepEqual(first, second);
  assert.equal(first.schema, BALANCE_LOOP_SCHEMA);
  assert.equal(first.sampleCount, 1);
  assert.equal(first.purchasesPerRun, PURCHASES_PER_RUN);
  const result = first.scenarios.villager;
  assert.equal(result.sampleCount, 1);
  assert.equal(result.runs[0].paidPacks, PURCHASES_PER_RUN);
  assert.equal(result.runs[0].sustained, true);
  assert.equal(result.runs[0].net, result.runs[0].accountingNet);
  assert.ok(Number.isFinite(result.meanNetPer220));
});
test("targeted scenarios expose gate metrics and honest journey/bounty accounting", async () => {
  const report = await runBalanceLoop({ seeds: [1], scenarios: ["villager", "combo", "combo_villager"] });
  for (const id of ["villager", "combo", "combo_villager"]) {
    const result = report.scenarios[id];
    assert.equal(result.sampleCount, 1);
    assert.equal(result.runs.length, 1);
    assert.equal(result.runs[0].paidPacks, PURCHASES_PER_RUN);
    assert.equal(result.runs[0].finalCoins - result.runs[0].initialCoins, result.runs[0].net);
    assert.ok(result.runs[0].journeys >= 0);
    assert.ok(result.runs[0].freePacks >= 0);
    assert.ok(result.sustainRate >= 0 && result.sustainRate <= 1);
    assert.ok(result.profitRate >= 0 && result.profitRate <= 1);
  }
  assert.ok(report.scenarios.combo.runs[0].bountyClaims >= 0);
  assert.ok(report.methodology.persistence.includes("in-memory"));
});
test("six-card order controls are legal, bounded, and backward-compatible", async () => {
  const report = await runBalanceLoop({
    seeds: [1, 2],
    scenarios: ["six_ordered", "six_scrambled", "six_static"],
  });
  assert.deepEqual(report.scenarios.six_ordered.deck, ["081", "048", "263", "076", "011", "018"]);
  assert.deepEqual(report.scenarios.six_scrambled.deck, ["263", "076", "011", "018", "081", "048"]);
  assert.deepEqual(report.scenarios.six_static.deck, ["081", "048", "263", "076", "011", "018"]);
  assert.equal(report.scenarios.six_ordered.moveRuby, true);
  assert.equal(report.scenarios.six_scrambled.moveRuby, true);
  assert.equal(report.scenarios.six_static.moveRuby, false);
  for (const id of ["six_ordered", "six_scrambled", "six_static"]) {
    const result = report.scenarios[id];
    assert.equal(result.sampleCount, 2);
    for (const run of result.runs) {
      assert.equal(run.paidPacks, PURCHASES_PER_RUN);
      assert.equal(run.sustained, true);
      assert.equal(run.net, run.accountingNet);
    }
  }
});
