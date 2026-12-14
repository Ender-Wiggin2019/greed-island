import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkBalance } from "./balance-check.mjs";
import { ECONOMY } from "../src/domain/economy-config.ts";

const baseline = JSON.parse(readFileSync(new URL("../docs/balance/baseline.json", import.meta.url)));
test("balance baseline matches the live economy sheet and passes the guardrails", () => {
  assert.deepEqual(checkBalance(baseline), []);
  for (const [key, value] of Object.entries(ECONOMY)) assert.equal(baseline.parameters[key], value, key);
});
test("refuse a profitable loop, a flattened formation, or unreachable premium packs", () => {
  const changed = structuredClone(baseline);
  changed.loops.combo_villager.profitableRuns = 1;
  changed.formations.forward.lv1.hour1 = changed.formations.reverse.lv1.hour1;
  changed.track.stereo.paid = 1;
  assert.equal(checkBalance(changed).length, 3);
});
