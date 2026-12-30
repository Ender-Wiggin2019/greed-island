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

test("editing an inactive preset keeps the main deck and live timers until explicit activation", () => {
  const now = 12_000_000;
  const bookState = {
    deck: ["022"],
    activePresetId: "preset_1" as const,
    presets: {
      preset_1: { id: "preset_1" as const, name: "配置 1", deck: ["022"] },
      preset_2: { id: "preset_2" as const, name: "配置 2", deck: ["046"] },
      preset_3: { id: "preset_3" as const, name: "配置 3", deck: [] },
    },
    deckSwitchCooldownUntil: 0,
    widgets: {
      "022": { cardId: "022", charges: 1, accrualAt: now - 60_000 },
    } as Record<string, WidgetStateEntry>,
  };

  const edited = commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: ["046", "009"], now, activatePreset: false },
  );
  assert.equal(edited.ok, true);
  assert.equal(bookState.activePresetId, "preset_1");
  assert.deepEqual(bookState.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_2.deck, ["046", "009"]);
  assert.equal(bookState.widgets["022"].accrualAt, now - 60_000);

  const activated = commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: ["046", "009"], now: now + 1_000, activatePreset: true },
  );
  assert.equal(activated.ok, true);
  assert.equal(bookState.activePresetId, "preset_2");
  assert.deepEqual(bookState.deck, ["046", "009"]);
});

test("zero global swap CD; preset switches preserve earned full short-cycle charges & pause long-cycle sanctuaries", () => {
  assert.equal(DECK_SWAP_COOLDOWN_MS, 0);
  const now = 10_000_000;
  const widgets: Record<string, WidgetStateEntry> = {
    "022": { cardId: "022", progress: 0.8, charges: 2, accrualAt: now - 120_000 },
    "009": { cardId: "009", progress: 0.9, charges: 3, accrualAt: now - 180_000 },
    "069": { cardId: "069", progress: 0.4, charges: 0, accrualAt: now - 60_000, custom: { hairStacks: 4 } },
    "017": { cardId: "017", progress: 0.2, charges: 0, accrualAt: now - 3_600_000, custom: { pausedElapsedMs: 0 } },
  };
  const bookState = {
    deck: ["022", "009", "017"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["022", "009", "017"]),
    deckSwitchCooldownUntil: 0,
    widgets,
  };

  // Switching away from 009 preserves earned full charges (zero coin-loss warning!), while 069 warns about hairStacks!
  const diff = diffDeckResetImpact(["022", "009", "017"], ["022"], { widgets });
  assert.equal(diff.hasUnclaimedLoss, false);
  assert.equal(diff.resetItems.some((i) => i.cardId === "009"), true);
  assert.equal(diff.resetItems.some((i) => i.cardId === "017"), false);
  const hairDiff = diffDeckResetImpact(["022", "069"], ["022"], { widgets });
  assert.equal(hairDiff.hasUnclaimedLoss, true);

  // Commit removing 009 & 017 -> 009 preserves its 3 full charges (only partial progress resets), 017 pauses 1h elapsed!
  const commit1 = commitBookPresetDraft(bookState, { presetId: "preset_2", deck: ["022"], now });
  assert.equal(commit1.ok, true);
  assert.equal(commit1.deckSwitchCooldownUntil, 0);
  assert.equal(bookState.widgets["009"].charges, 3);
  assert.equal(bookState.widgets["009"].progress, 0);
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

test("014/015 first placement anchors two hours and removal/re-add preserves the existing anchor", () => {
  const now = 20_000_000;
  const bookState = {
    deck: [],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets([]),
    deckSwitchCooldownUntil: 0,
    widgets: {} as Record<string, WidgetStateEntry>,
  };
  commitBookPresetDraft(bookState, { presetId: "preset_1", deck: ["014", "015"], now });
  const readyAt = now + 2 * 60 * 60_000;
  assert.equal(bookState.widgets["014"].cooldownUntil, readyAt);
  assert.equal(bookState.widgets["015"].cooldownUntil, readyAt);

  commitBookPresetDraft(bookState, { presetId: "preset_1", deck: [], now: now + 60_000 });
  commitBookPresetDraft(bookState, { presetId: "preset_1", deck: ["014", "015"], now: now + 3 * 60 * 60_000 });
  assert.equal(bookState.widgets["014"].cooldownUntil, readyAt);
  assert.equal(bookState.widgets["015"].cooldownUntil, readyAt);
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

test("commitBookPresetDraft preserves speed-multiplied elapsed time for removed and kept sanctuaries/eggs", () => {
  const now = 20_000_000;
  const bookState = {
    deck: ["047", "037", "017"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["047", "037", "017"]),
    deckSwitchCooldownUntil: 0,
    widgets: {
      "037": { cardId: "037", progress: 0, charges: 0, accrualAt: now - 10 * 60_000, custom: { pausedElapsedMs: 0 } },
      "017": { cardId: "017", progress: 0, charges: 0, accrualAt: now - 60 * 60_000, custom: { pausedElapsedMs: 0 } },
    } as Record<string, WidgetStateEntry>,
  };
  const speedByCardId = new Map<string, number>([
    ["037", 1.5],
    ["017", 1.5],
  ]);
  // Remove 047 & 017 while keeping 037: both must bake 1.5x boosted elapsed ms!
  commitBookPresetDraft(bookState, { presetId: "preset_2", deck: ["037"], now }, { speedByCardId });
  assert.equal(bookState.widgets["037"].custom?.pausedElapsedMs, 15 * 60_000);
  assert.equal(bookState.widgets["037"].accrualAt, now);
  assert.equal(bookState.widgets["017"].custom?.pausedElapsedMs, 90 * 60_000);
  assert.equal(bookState.widgets["017"].custom?.isPaused, true);
});

test("short-cycle removal banks old-deck speed and the real storage cap", () => {
  const now = 30_000_000;
  const bookState = {
    deck: ["062", "022"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["062", "022"]),
    widgets: {
      "022": { cardId: "022", charges: 0, accrualAt: now - 6 * 150_000 },
    } as Record<string, WidgetStateEntry>,
  };

  // 062 makes 022 run every 150 s. The old hard-coded 300 s interval would
  // bank only 3 here; the old deck actually earned 6, capped by the real 4-slot
  // capacity supplied by the active 099/sub-affix pipeline.
  commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: ["062"], now },
    { shortCycleByCardId: { "022": { oldIntervalMs: 150_000, maxCharges: 4 } } },
  );
  assert.equal(bookState.widgets["022"].charges, 4);
  assert.equal(bookState.widgets["022"].accrualAt, now);
});

test("short-cycle fish and wine bank with supplied old intervals, while unload stops future growth", () => {
  const now = 40_000_000;
  const bookState = {
    deck: ["008", "006"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["008", "006"]),
    widgets: {
      "008": { cardId: "008", custom: { fishCount: 2 }, accrualAt: now - 6 * 120_000 },
      "006": { cardId: "006", charges: 1, accrualAt: now - 5 * 120_000 },
    } as Record<string, WidgetStateEntry>,
  };

  commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: [], now },
    {
      shortCycleByCardId: {
        "008": { oldIntervalMs: 120_000, maxCustomValue: 24, customGrowthPerCycle: 2 },
        "006": { oldIntervalMs: 120_000, maxCharges: 6 },
      },
    },
  );
  assert.equal(bookState.widgets["008"].custom?.fishCount, 14);
  assert.equal(bookState.widgets["008"].accrualAt, now);
  assert.equal(bookState.widgets["006"].charges, 6);
  assert.equal(bookState.widgets["006"].accrualAt, now);

  // Re-adding later must not replay the time spent off Book!.
  const later = now + 10 * 120_000;
  commitBookPresetDraft(bookState, { presetId: "preset_1", deck: ["008", "006"], now: later }, {
    shortCycleByCardId: {
      "008": { oldIntervalMs: 120_000, maxCustomValue: 24, customGrowthPerCycle: 2 },
      "006": { oldIntervalMs: 120_000, maxCharges: 6 },
    },
  });
  assert.equal(bookState.widgets["008"].custom?.fishCount, 14);
  assert.equal(bookState.widgets["008"].accrualAt, later);
  assert.equal(bookState.widgets["006"].charges, 6);
  assert.equal(bookState.widgets["006"].accrualAt, later);
});

test("kept short-cycle cards checkpoint old speed on reorder and carry fractional progress into the new interval", () => {
  const now = 50_000_000;
  const bookState = {
    deck: ["062", "022"],
    activePresetId: "preset_1" as const,
    presets: createDefaultPresets(["062", "022"]),
    widgets: {
      "022": { cardId: "022", charges: 0, accrualAt: now - 210_000 },
    } as Record<string, WidgetStateEntry>,
  };

  // Old interval 150 s: one full cycle + 60 s remainder. Reordering moves
  // 022 before 062 (new interval 300 s), so the 60 s old fraction becomes
  // 120 s of the new cycle instead of replaying all 210 s at the slower speed.
  commitBookPresetDraft(
    bookState,
    { presetId: "preset_2", deck: ["022", "062"], now },
    {
      shortCycleByCardId: {
        "022": { oldIntervalMs: 150_000, nextIntervalMs: 300_000, maxCharges: 3 },
      },
    },
  );
  assert.equal(bookState.widgets["022"].charges, 1);
  assert.equal(bookState.widgets["022"].accrualAt, now - 120_000);
});
