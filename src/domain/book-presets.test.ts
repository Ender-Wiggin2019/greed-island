import test from "node:test";
import assert from "node:assert/strict";
import {
  DECK_SWAP_COOLDOWN_MS,
  DEFAULT_PRESET_NAMES,
  commitBookPresetDraft,
  createDefaultPresets,
  diffDeckResetImpact,
  normalizeBookPresets,
  purgeCardFromAllPresets,
  renameBookPreset,
} from "./book-presets.ts";
import type { WidgetStateEntry } from "./types.ts";

test("default presets use neutral names (配置 1/2/3), migrate old prescriptive names, and allow custom renaming", () => {
  const presets = createDefaultPresets(["022"]);
  assert.deepEqual(DEFAULT_PRESET_NAMES, {
    preset_1: "配置 1",
    preset_2: "配置 2",
    preset_3: "配置 3",
  });
  assert.equal(presets.preset_1.name, "配置 1");

  // Legacy default names migrate silently while user custom names stay intact
  const migrated = normalizeBookPresets(
    {
      preset_1: { id: "preset_1", name: "日常产出", deck: ["022"] },
      preset_2: { id: "preset_2", name: "我的奇兽流", deck: ["001", "049"] },
      preset_3: { id: "preset_3", name: "事件对战", deck: [] },
    },
    "preset_1",
    ["022"],
  );
  assert.equal(migrated.presets.preset_1.name, "配置 1");
  assert.equal(migrated.presets.preset_2.name, "我的奇兽流");
  assert.equal(migrated.presets.preset_3.name, "配置 3");

  const state = { deck: ["022"], activePresetId: "preset_1" as const, presets };
  renameBookPreset(state, "preset_1", "挂机暴富组");
  assert.equal(state.presets.preset_1.name, "挂机暴富组");
});

test("zero global swap CD; short-cycle output resets on removal while long-cycle sanctuaries/eggs PAUSE cleanly", () => {
  assert.equal(DECK_SWAP_COOLDOWN_MS, 0);
  const now = 10_000_000;
  const widgets: Record<string, WidgetStateEntry> = {
    "022": { cardId: "022", progress: 0.8, charges: 2, accrualAt: now - 120_000 },
    "009": { cardId: "009", progress: 0.9, charges: 3, accrualAt: now - 180_000 },
    "017": { cardId: "017", progress: 0.2, charges: 0, accrualAt: now - 3_600_000, custom: { pausedElapsedMs: 0 } },
  };
  const bookState = {
    deck: ["022", "009", "017"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["022", "009", "017"]),
    deckSwitchCooldownUntil: 0,
    widgets,
  };

  // Diff flags short-cycle 009 unclaimed output, does NOT flag long-cycle 017!
  const diff = diffDeckResetImpact(["022", "009", "017"], ["022"], { widgets });
  assert.equal(diff.hasUnclaimedLoss, true);
  assert.equal(diff.resetItems.some((i) => i.cardId === "009"), true);
  assert.equal(diff.resetItems.some((i) => i.cardId === "017"), false);

  // Commit removing 009 & 017 -> 009 resets, 017 snapshots 1h pausedElapsedMs, cooldown is 0!
  const commit1 = commitBookPresetDraft(bookState, { presetId: "preset_2", deck: ["022"], now });
  assert.equal(commit1.ok, true);
  assert.equal(commit1.deckSwitchCooldownUntil, 0);
  assert.equal(bookState.widgets["009"].charges, 0);
  assert.equal(bookState.widgets["017"].custom?.pausedElapsedMs, 3_600_000);
  assert.equal(bookState.widgets["017"].custom?.isPaused, true);

  // Immediately switch back 10s later (ZERO CD!) and re-add 017 after 5 hours away: progress conserved!
  const later = now + 5 * 3_600_000;
  const commit2 = commitBookPresetDraft(bookState, { presetId: "preset_1", deck: ["022", "017"], now: later });
  assert.equal(commit2.ok, true);
  assert.equal(bookState.widgets["017"].custom?.pausedElapsedMs, 3_600_000);
  assert.equal(bookState.widgets["017"].custom?.isPaused, false);
  assert.equal(bookState.widgets["017"].accrualAt, later);
});

test("purgeCardFromAllPresets removes depleted consumable cleanly from active deck and all 3 presets", () => {
  const bookState = {
    deck: ["022", "032"],
    activePresetId: "preset_1" as const,
    presets: {
      preset_1: { id: "preset_1" as const, name: "配置 1", deck: ["022", "032"] },
      preset_2: { id: "preset_2" as const, name: "配置 2", deck: ["032", "049"] },
      preset_3: { id: "preset_3" as const, name: "配置 3", deck: ["032"] },
    },
    cushionTargetId: "032",
  };
  purgeCardFromAllPresets(bookState, "032");
  assert.deepEqual(bookState.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_1.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_2.deck, ["049"]);
  assert.deepEqual(bookState.presets.preset_3.deck, []);
  assert.equal(bookState.cushionTargetId, null);
});
