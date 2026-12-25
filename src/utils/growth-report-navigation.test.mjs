import test from "node:test";
import assert from "node:assert/strict";
import { growthReportView, dismissGrowthBatch } from "../components/growth-report-navigation.js";

test("multi-card growth lands on one summary and opens only the requested row", () => {
  const entries = [{ cardId: "022" }, { cardId: "049" }, { cardId: "055" }];
  assert.equal(growthReportView(entries, true).kind, "guide");
  assert.equal(growthReportView(entries, false).kind, "summary");
  assert.deepEqual(growthReportView(entries, false, "049"), { kind: "spot", entry: entries[1], position: "2/3" });
  assert.equal(growthReportView(entries, false, null).kind, "summary");
  assert.equal(growthReportView(entries, false, "missing").kind, "summary");
});

test("single-card growth opens one detail with no next-page operation", () => {
  const entry = { cardId: "022" };
  assert.deepEqual(growthReportView([entry], false), { kind: "spot", entry, position: "" });
  assert.equal(growthReportView([], false), null);
});

test("dismissing any growth page closes the entire batch and marks the guide once", () => {
  const calls = [];
  dismissGrowthBatch({ kind: "guide" }, {
    onGuideSeen: () => calls.push("guide"),
    onClose: () => calls.push("close"),
  });
  assert.deepEqual(calls, ["guide", "close"]);

  calls.length = 0;
  dismissGrowthBatch({ kind: "spot" }, {
    onGuideSeen: () => calls.push("guide"),
    onClose: () => calls.push("close"),
  });
  assert.deepEqual(calls, ["close"]);
});
