import test from "node:test";
import assert from "node:assert/strict";
import {
  DECK_SWAP_COOLDOWN_MS,
  DEFAULT_PRESET_NAMES,
  commitBookPresetDraft,
  createDefaultPresets,
  diffDeckResetImpact,
} from "./book-presets.ts";

test("default presets match exact names: 日常产出 / 孵化成长 / 事件对战", () => {
  const presets = createDefaultPresets(["022"]);
  assert.equal(presets.preset_1.name, "日常产出");
  assert.equal(presets.preset_2.name, "孵化成长");
  assert.equal(presets.preset_3.name, "事件对战");
  assert.deepEqual(DEFAULT_PRESET_NAMES, {
    preset_1: "日常产出",
    preset_2: "孵化成长",
    preset_3: "事件对战",
  });
});

test("diffDeckResetImpact keeps unchanged cards and flags added/removed timed cards with unclaimed output", () => {
  const catalog = {
    "022": { name: "脱拉A梦" },
    "049": { name: "掌上人鱼" },
    "009": { name: "丰收之树" },
  };
  const diff = diffDeckResetImpact(["022", "049"], ["022", "009"], {
    catalogById: catalog,
    vaults: { "022": { stored: 20 } },
    widgets: { "049": { cardId: "049", charges: 1 } },
  });

  assert.equal(diff.changed, true);
  assert.deepEqual(diff.keptIds, ["022"]);
  assert.deepEqual(diff.addedIds, ["009"]);
  assert.deepEqual(diff.removedIds, ["049"]);
  assert.equal(diff.hasUnclaimedLoss, true);
  assert.equal(diff.resetItems.length, 2);
  const removedItem = diff.resetItems.find((i) => i.cardId === "049");
  assert.ok(removedItem && removedItem.reason === "removed" && removedItem.hasUnclaimedOutput);
});

import type { WidgetStateEntry } from "./types.ts";

test("commitBookPresetDraft preserves kept widget timers, resets added/removed timers, and enforces 3-min swap CD (halved with 099)", () => {
  const now = 1_000_000;
  const widgets: Record<string, WidgetStateEntry> = {
    "022": { cardId: "022", progress: 0.8, charges: 2, accrualAt: now - 120_000 },
    "049": { cardId: "049", progress: 0.9, charges: 1, accrualAt: now - 90_000, stance: "abyss" },
  };
  const bookState = {
    deck: ["022", "049"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["022", "049"]),
    deckSwitchCooldownUntil: 0,
    widgets,
  };

  const commit = commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: ["022", "009"], now },
    {},
  );
  assert.equal(commit.ok, true);
  assert.equal(bookState.activePresetId, "preset_2");
  // Kept card 022 keeps exact progress & accrualAt!
  assert.equal(bookState.widgets["022"].charges, 2);
  assert.equal(bookState.widgets["022"].accrualAt, now - 120_000);
  // Removed card 049 resets charges & progress to 0 (retaining stance preference)
  assert.equal(bookState.widgets["049"].charges, 0);
  assert.equal(bookState.widgets["049"].accrualAt, now);
  assert.equal(bookState.widgets["049"].stance, "abyss");
  // Added card 009 starts fresh at 0:00
  assert.equal(bookState.widgets["009"].charges, 0);
  assert.equal(bookState.widgets["009"].accrualAt, now);
  // 3-minute cooldown enforced
  assert.equal(bookState.deckSwitchCooldownUntil, now + DECK_SWAP_COOLDOWN_MS);

  // Attempting another roster change inside CD fails with DECK_SWAP_COOLDOWN
  const blocked = commitBookPresetDraft(
    bookState,
    { presetId: "preset_1", deck: ["022", "049"], now: now + 30_000 },
    {},
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, "DECK_SWAP_COOLDOWN");

  // With 099 佣人熊猫 active, swap cooldown is halved to 90s!
  const withPanda = commitBookPresetDraft(
    bookState,
    { presetId: "preset_3", deck: ["022", "099"], now: now + DECK_SWAP_COOLDOWN_MS + 1000 },
    {},
  );
  assert.equal(withPanda.ok, true);
  assert.equal(
    bookState.deckSwitchCooldownUntil,
    now + DECK_SWAP_COOLDOWN_MS + 1000 + DECK_SWAP_COOLDOWN_MS / 2,
  );
});
