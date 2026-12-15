import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkBalance, checkSafety } from "./balance-check.mjs";
import { ECONOMY } from "../src/domain/economy-config.ts";

const baseline = JSON.parse(readFileSync(new URL("../docs/balance/baseline.json", import.meta.url)));
test("balance baseline matches the live economy sheet and passes the guardrails", () => {
  assert.deepEqual(checkBalance(baseline), []);
  assert.deepEqual(checkSafety(baseline), []);
  for (const [key, value] of Object.entries(ECONOMY)) assert.equal(baseline.parameters[key], value, key);
});

test("safety-only guard catches softlocks and profitable loops while ignoring subjective pacing tweaks", () => {
  const pacingOnly = structuredClone(baseline);
  pacingOnly.track.full.p50 = 30; // subjective pacing change — should NOT fail checkSafety
  pacingOnly.formations.forward.lv1.hour1 = pacingOnly.formations.reverse.lv1.hour1;
  assert.deepEqual(checkSafety(pacingOnly), []);

  const exploit = structuredClone(baseline);
  exploit.loops.combo_villager.profitableRuns = 1;
  exploit.health.ZERO_SOFTLOCKS = "FAIL";
  assert.equal(checkSafety(exploit).length, 2);
});
test("refuse a profitable loop, a flattened formation, or unreachable premium packs", () => {
  const changed = structuredClone(baseline);
  changed.loops.combo_villager.profitableRuns = 1;
  changed.formations.forward.lv1.hour1 = changed.formations.reverse.lv1.hour1;
  changed.track.stereo.paid = 1;
  assert.equal(checkBalance(changed).length, 3);
});

test("avoid masking a long wait when a saver never triggers another journey", async () => {
  const { journeyCadence } = await import("./balance-track.mjs");
  const times = Array.from({ length: 45 }, (_, i) => i);
  const late = journeyCadence([{
    journeyMinutes: [...times, 44, 50], duration: 90, unlockAt: { stereo_art: { minute: 46 } }, firstPaid: {},
  }]);
  assert.equal(late.lateWorst, 40);
  assert.equal(late.savingWorst, 40);
  assert.equal(late.savingP50, null);
  const changed = structuredClone(baseline);
  changed.track.journeys.active = late;
  assert.ok(checkBalance(changed).some(message => message.includes("旅途触发间隔")));
});
