import test from "node:test";
import assert from "node:assert/strict";
import { interactWithWidget, type WidgetEngineBookState } from "./widgets-engine.ts";

const NOW = 1_000_000;

function context(state: WidgetEngineBookState, basePages = 6) {
  return { now: NOW, basePages, ownedCardIds: new Set(state.deck || []) };
}

test("051 only accepts primary and cannot borrow another card's cooldown bypass action", () => {
  const state: WidgetEngineBookState = {
    deck: ["051", "069"],
    widgets: {
      "051": { cardId: "051", cooldownUntil: 0, accrualAt: NOW },
      "069": { cardId: "069", charges: 0, accrualAt: NOW },
    },
  };
  const ctx = context(state);

  interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "069" }, ctx);
  const dragonCooldown = state.widgets?.["051"]?.cooldownUntil || 0;
  const targetAnchor = state.widgets?.["069"]?.accrualAt;
  assert.ok(dragonCooldown > NOW);

  assert.throws(
    () => interactWithWidget(state, { cardId: "051", action: "pond_harvest" }, ctx),
    { code: "INVALID_WIDGET_ACTION" },
  );
  assert.equal(state.widgets?.["051"]?.cooldownUntil, dragonCooldown);
  assert.equal(state.widgets?.["069"]?.accrualAt, targetAnchor);
});

test("051 rejects an empty pond target without consuming its own cooldown", () => {
  const state: WidgetEngineBookState = {
    deck: ["051", "008"],
    widgets: {
      "051": { cardId: "051", cooldownUntil: 0, accrualAt: NOW },
      "008": { cardId: "008", accrualAt: NOW, custom: { fishCount: 0 } },
    },
  };

  assert.throws(
    () => interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "008" }, context(state)),
    { code: "INVALID_REFRESH_TARGET" },
  );
  assert.equal(state.widgets?.["051"]?.cooldownUntil || 0, 0);
  assert.equal(state.widgets?.["008"]?.custom?.fishCount, 0);
});

test("051 rejects an overflow target without consuming its own cooldown", () => {
  const state: WidgetEngineBookState = {
    deck: ["051", "006", "069", "078"],
    widgets: {
      "051": { cardId: "051", cooldownUntil: 0, accrualAt: NOW },
      "006": { cardId: "006", accrualAt: NOW },
      "069": { cardId: "069", charges: 0, accrualAt: NOW },
    },
  };

  assert.throws(
    () => interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "078" }, context(state, 3)),
    { code: "INVALID_REFRESH_TARGET" },
  );
  assert.equal(state.widgets?.["051"]?.cooldownUntil || 0, 0);
  assert.equal(state.widgets?.["078"], undefined);
});

test("051 may refresh an active timed card whose legacy save has no widget entry", () => {
  const state: WidgetEngineBookState = {
    deck: ["051", "006"],
    widgets: { "051": { cardId: "051", cooldownUntil: 0, accrualAt: NOW } },
  };

  interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "006" }, context(state));
  assert.ok((state.widgets?.["006"]?.accrualAt || NOW) < NOW);

  const wine = interactWithWidget(state, { cardId: "006", action: "primary" }, context(state));
  assert.ok(wine.coinsDelta > 0, "the refresh should make one output immediately claimable");
});

test("051 with no eligible target is a no-op and does not start a cooldown", () => {
  const state: WidgetEngineBookState = {
    deck: ["051"],
    widgets: { "051": { cardId: "051", cooldownUntil: 0, accrualAt: NOW }, },
  };

  const result = interactWithWidget(state, { cardId: "051", action: "primary" }, context(state));
  assert.equal(result.eventProgressDelta, 0);
  assert.equal(state.widgets?.["051"]?.cooldownUntil || 0, 0);
});
