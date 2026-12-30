import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG, getCatalogCard } from "./cards-catalog.ts";
import { getCardGrowthSpec } from "../cards/core/growth-curves.ts";
import { interactWithWidget, type WidgetEngineBookState } from "./widgets-engine.ts";

const SPELL_ID = CARD_CATALOG.find((card) => card.type === "spell")?.id || "1000";
const GM_ID = CARD_CATALOG.find((card) => card.type === "gm")?.id || "-003";
const UNKNOWN_NO_GROWTH_ID = "not-a-growth-card";
const NOW = 120_000_000;

function context(...ownedCardIds: string[]) {
  return { now: NOW, basePages: 6, ownedCardIds: new Set(ownedCardIds) };
}

function restaurantState(overrides: Partial<WidgetEngineBookState> = {}): WidgetEngineBookState {
  return {
    deck: ["063", "022"],
    widgets: { "063": { cardId: "063", cooldownUntil: 0 } },
    cardExp: {},
    ...overrides,
  };
}

function silverDogState(overrides: Partial<WidgetEngineBookState> = {}): WidgetEngineBookState {
  return {
    deck: ["098", "022"],
    widgets: { "098": { cardId: "098", custom: { silver: 100 } } },
    cardExp: {},
    ...overrides,
  };
}

function assertInvalidExpTarget(
  run: () => unknown,
  unchanged: () => void,
): void {
  assert.throws(run, (error: unknown) => {
    const e = error as { code?: string };
    return e.code === "INVALID_EXP_TARGET";
  });
  unchanged();
}

test("063 growth choice awards experience only to an owned active growing card", () => {
  const state = restaurantState();
  const result = interactWithWidget(
    state,
    { cardId: "063", action: "primary", choice: "growth", targetCardId: "022" },
    context("063", "022"),
  );

  assert.equal(result.expAwards[0]?.cardId, "022");
  assert.equal(result.expAwards[0]?.amount, 1);
  assert.equal(state.cardExp?.["022"], 1);
  assert.equal(state.widgets?.["063"]?.cooldownUntil, NOW + 8 * 60_000);
});

test("063 rejects missing, unowned, GM, spell, unknown, and maxed growth targets without cooldown", () => {
  const targets = ["", "022", GM_ID, SPELL_ID, UNKNOWN_NO_GROWTH_ID];
  for (const target of targets) {
    const state = restaurantState();
    assertInvalidExpTarget(
      () => interactWithWidget(state, { cardId: "063", action: "primary", choice: "growth", targetCardId: target }, context("063")),
      () => {
        assert.equal(state.widgets?.["063"]?.cooldownUntil, 0, `063 cooldown changed for ${target}`);
        assert.equal(state.cardExp?.[target], undefined, `experience changed for ${target}`);
      },
    );
  }

  const maxed = restaurantState({ cardExp: { "022": getCardGrowthSpec("022")!.maxExp } });
  assertInvalidExpTarget(
    () => interactWithWidget(maxed, { cardId: "063", action: "primary", choice: "exp", targetCardId: "022" }, context("063", "022")),
    () => {
      assert.equal(maxed.widgets?.["063"]?.cooldownUntil, 0);
      assert.equal(maxed.cardExp?.["022"], getCardGrowthSpec("022")!.maxExp);
    },
  );
});

test("098 growth bottle consumes silver only after resolving an owned active non-maxed target", () => {
  const state = silverDogState();
  const result = interactWithWidget(
    state,
    { cardId: "098", action: "primary", choice: "growth_bottle", targetCardId: "022" },
    context("098", "022"),
  );

  assert.equal(result.expAwards[0]?.cardId, "022");
  assert.equal(result.expAwards[0]?.amount, 2);
  assert.equal(state.cardExp?.["022"], 2);
  assert.equal(state.widgets?.["098"]?.custom?.silver, 0);
});

test("098 rejects missing, unowned, self, GM, spell, unknown, and maxed targets without consuming silver", () => {
  const targets = ["", "063", "098", GM_ID, SPELL_ID, UNKNOWN_NO_GROWTH_ID];
  for (const target of targets) {
    const state = silverDogState();
    assertInvalidExpTarget(
      () => interactWithWidget(state, { cardId: "098", action: "primary", choice: "growth_bottle", targetCardId: target }, context("098", "022")),
      () => {
        assert.equal(state.widgets?.["098"]?.custom?.silver, 100, `silver changed for ${target}`);
        assert.equal(state.cardExp?.[target], undefined, `experience changed for ${target}`);
      },
    );
  }

  const maxed = silverDogState({ cardExp: { "022": getCardGrowthSpec("022")!.maxExp } });
  assertInvalidExpTarget(
    () => interactWithWidget(maxed, { cardId: "098", action: "primary", choice: "exp", targetCardId: "022" }, context("098", "022")),
    () => {
      assert.equal(maxed.widgets?.["098"]?.custom?.silver, 100);
      assert.equal(maxed.cardExp?.["022"], getCardGrowthSpec("022")!.maxExp);
    },
  );
});

test("experience target fixtures are catalogued as expected", () => {
  assert.equal(getCatalogCard(SPELL_ID)?.type, "spell");
  assert.equal(getCatalogCard(GM_ID)?.type, "gm");
  assert.ok(getCardGrowthSpec("022"));
});
