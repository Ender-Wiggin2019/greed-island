import assert from "node:assert/strict";
import test from "node:test";
import { PRINT_WIDTH, correctPrintSize, printSizes } from "./card-print.js";

test("card print keeps small-card proportions above the logical minimum", () => {
  const sizes = printSizes({ name: "堕落", description: "说明文字" }, false);
  assert.equal(Number((sizes.body * 108 / PRINT_WIDTH).toFixed(2)), 4.54);
  assert.ok(sizes.name > sizes.body);
  const long = printSizes({ name: "長".repeat(100), description: "字".repeat(400) }, false);
  assert.ok(long.name >= 16 && long.body >= 16);
  assert.ok(printSizes({ name: "An unusually long title", language: "en" }, true).name > long.name);
});

test("print calibration compensates inflated metrics without amplifying rounding errors", () => {
  const target = 26.88;
  assert.equal(correctPrintSize(target, target + 0.1), target);
  assert.equal(correctPrintSize(target, 0), target);
  for (const zoom of [1.3, 1.6]) {
    assert.ok(Math.abs(correctPrintSize(target, target * zoom) * zoom - target) < 0.001);
  }
});
