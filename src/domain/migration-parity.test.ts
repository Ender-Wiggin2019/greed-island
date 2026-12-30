import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  ADVENTURE_ROUTES,
  applyAdventureAction,
  prepareBookState,
} from "../adventure-actions.js";
import {
  CARD_GROWTH_VERSION,
  computeCardLevelFromExp,
  migrateLegacyExpToCopies,
  migrateV6CopiesToCurrent,
} from "./cards-catalog.ts";
import { MAIN_STORY_EVENTS } from "./event-engine.ts";
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";
import { evaluateWidgetViews } from "./widgets-engine.ts";
import { stagedOutput } from "./staged-production.ts";

const catalogById = new Map(catalog.map((c) => [String(c.id), c]));

// Untyped JS module helpers (adventure-actions.js / local-game-api.js)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const prepBook = prepareBookState as unknown as (raw: unknown, opts: Record<string, unknown>) => { bookState: any };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const runAdvAction = applyAdventureAction as unknown as (route: string, body: Record<string, unknown>, ctx: Record<string, unknown>) => any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mkLocalApi = createLocalGameApi as unknown as (opts: Record<string, unknown>) => (route: string, opts?: Record<string, unknown>) => Promise<any>;

test("legacy egg migration converts historical 12-cell hatch units exactly once", () => {
  const now = 1_760_500_000_000;
  const collection = { "037|normal": 1 };
  for (const schemaVersion of [5, 6]) {
    for (const [hatched, oldExp, expected] of [
      [false, 11, 22],
      [true, 12, 24],
    ] as const) {
      const { bookState } = prepBook({
        schemaVersion,
        growthVersion: 2,
        deck: ["037"],
        cardExp: { "037": oldExp },
        widgets: { "037": { cardId: "037", progress: oldExp, hatched, accrualAt: now } },
      }, { collection, catalog, catalogById, now });
      assert.equal(bookState.cardExp["037"], expected, `${schemaVersion} / ${hatched ? "hatched" : "unhatched"}`);
      assert.equal(bookState.widgets["037"].progress, expected);
    }
  }
});

test("017 legacy SS saves use the old five-tier input before landing at v4 max 24", () => {
  const now = 1_760_500_000_000;
  const collection = { "017|normal": 1 };
  assert.equal(migrateLegacyExpToCopies(56, undefined, false, "017"), 12);
  assert.equal(migrateV6CopiesToCurrent(15, undefined, false, "017", 1), 12);

  const legacy = prepBook({
    schemaVersion: 5,
    growthVersion: 2,
    deck: ["017"],
    cardExp: { "017": 56 },
  }, { collection, catalog, catalogById, now }).bookState;
  assert.equal(legacy.cardExp["017"], 24);
  assert.equal(computeCardLevelFromExp(legacy.cardExp["017"], 7, false, "017").level, 3);

  const schema6 = prepBook({
    schemaVersion: 6,
    growthVersion: 1,
    deck: ["017"],
    cardExp: { "017": 15 },
  }, { collection, catalog, catalogById, now }).bookState;
  assert.equal(schema6.cardExp["017"], 24);
  assert.equal(computeCardLevelFromExp(schema6.cardExp["017"], 7, false, "017").level, 3);
});

test("legacy partial egg warmth reconciles cardExp into the widget meter without double-counting", () => {
  const now = 1_760_500_000_000;
  const collection = { "037|normal": 1 };
  const { bookState } = prepBook({
    schemaVersion: 5,
    deck: ["037"],
    cardExp: { "037": 5 },
    widgets: {},
  }, { collection, catalog, catalogById, now });

  assert.equal(bookState.cardExp["037"], 10);
  assert.equal(bookState.widgets["037"].progress, 10);
  assert.equal(bookState.widgets["037"].hatched, false);
  const view = evaluateWidgetViews(bookState, { now, cardIds: ["037"] })[0];
  assert.equal(view.progressLabel, "10/24");

  const again = prepBook(bookState, { collection, catalog, catalogById, now }).bookState;
  assert.equal(again.cardExp["037"], 10);
  assert.equal(again.widgets["037"].progress, 10);
  assert.equal(again.widgets["037"].hatched, false);

  const alreadyHatched = prepBook({
    schemaVersion: 6,
    deck: ["037"],
    cardExp: { "037": 0 },
    widgets: { "037": { cardId: "037", progress: 4, hatched: true, accrualAt: now } },
  }, { collection, catalog, catalogById, now }).bookState;
  assert.equal(alreadyHatched.widgets["037"].hatched, true);
  assert.equal(alreadyHatched.widgets["037"].progress, 24);
  assert.equal(alreadyHatched.cardExp["037"] ?? 0, 0);
});

test("Layer-4 Save Migration: 5 historical save archetypes migrate losslessly to schemaVersion 6 with idempotency", () => {
  const now = 1_760_500_000_000;

  // Archetype 1: Fresh blank save
  const { bookState: s1 } = prepBook(null, { catalog, catalogById, now });
  assert.equal(s1.schemaVersion, 6);
  assert.equal(s1.presets.preset_1.name, "配置 1");
  assert.equal(s1.presets.preset_2.name, "配置 2");
  assert.equal(s1.presets.preset_3.name, "配置 3");
  assert.equal(s1.deckSwitchCooldownUntil, 0);
  assert.deepEqual(prepBook(s1, { catalog, catalogById, now }).bookState, s1, "prepareBookState must be strictly idempotent");

  // Archetype 2: Mid-game v5 save with legacy abstract XP (16 / 32 / 56) & old preset names + 1 custom name
  const legacyV5 = {
    schemaVersion: 5,
    deck: ["022", "013", "048"],
    cardExp: { "022": 16, "013": 32, "048": 56 },
    presets: {
      preset_1: { id: "preset_1", name: "日常产出", deck: ["022", "013"] },
      preset_2: { id: "preset_2", name: "我的速刷组", deck: ["048"] },
      preset_3: { id: "preset_3", name: "事件对战", deck: ["022"] },
    },
    activePresetId: "preset_1",
    deckSwitchCooldownUntil: now + 180_000,
    eventGauge: {
      current: 55,
      max: 100,
      completedMainStoryIds: ["story_1_first_shop", "story_2_first_duel"],
    },
  };
  const v5Col = { "022|normal": 1, "013|normal": 1, "048|normal": 1 };
  const { bookState: s2 } = prepBook(legacyV5, {
    collection: v5Col,
    catalog,
    catalogById,
    now,
  });
  assert.equal(s2.schemaVersion, 6);
  // Zero level drop: old Lv3(16)->Lv3(3), old Lv4(32)->Lv4(7), old Lv5(56)->Lv5(15)
  assert.equal(computeCardLevelFromExp(s2.cardExp["022"]).level, 3);
  assert.equal(computeCardLevelFromExp(s2.cardExp["013"]).level, 4);
  assert.equal(computeCardLevelFromExp(s2.cardExp["048"]).level, 5);
  // Old default names become neutral 配置 1 / 配置 3, while player custom name is preserved!
  assert.equal(s2.presets.preset_1.name, "配置 1");
  assert.equal(s2.presets.preset_2.name, "我的速刷组");
  assert.equal(s2.presets.preset_3.name, "配置 3");
  // Global 3-minute cooldown wiped!
  assert.equal(s2.deckSwitchCooldownUntil, 0);
  // Idempotent on second read
  assert.deepEqual(
    prepBook(s2, { collection: v5Col, catalog, catalogById, now }).bookState,
    s2,
  );

  // Archetype 3: Legacy v4 save with retired crystal/gilt affixes & old cardAffixes map
  const legacyV4 = {
    deck: ["022", "017"],
    cardAffixes: {
      "022": { unlocked: [{ id: "crystal", rank: "A" }, { id: "gilt", rank: "S" }], equipped: ["crystal"] },
    },
    vaults: { "022": { since: now - 300_000 } },
  };
  const v4Col = { "022|normal": 1, "017|normal": 1 };
  const { bookState: s3 } = prepBook(legacyV4, {
    collection: v4Col,
    catalog,
    catalogById,
    now,
  });
  assert.equal(s3.schemaVersion, 6);
  assert.deepEqual(s3.deck, ["022", "017"]);
  assert.deepEqual(
    prepBook(s3, { collection: v4Col, catalog, catalogById, now }).bookState,
    s3,
  );

  // Archetype 4: Hot mid-battle save with active consumables & paused egg elapsed ms
  const hotSave = {
    schemaVersion: 6,
    deck: ["022", "037", "032"],
    widgets: {
      "037": { cardId: "037", accrualAt: now - 3600_000, charges: 0, custom: { pausedElapsedMs: 4 * 3600_000 } },
    },
    consumables: {
      "032": { remaining: 2, max: 5, vanishedAt: null },
    },
    catalogUnlocked: ["022", "037", "032", "064"],
    catalogAltUnlocked: ["064"],
    adventure: {
      battle: { id: "b1", npcId: "pickpocket", turn: 2, maxTurns: 8, npc: { resolve: 3, maxResolve: 4 } },
    },
  };
  const hotCol = { "022|normal": 1, "037|normal": 1, "032|normal": 1 };
  const { bookState: s4 } = prepBook(hotSave, {
    collection: hotCol,
    catalog,
    catalogById,
    now,
  });
  assert.equal(s4.consumables["032"].remaining, 2);
  assert.ok(s4.catalogUnlocked.includes("064"));
  assert.ok(s4.catalogAltUnlocked.includes("064"));
  assert.equal(s4.adventure.battle.id, "b1");
  assert.equal(s4.widgets["037"].custom.pausedElapsedMs, 4 * 3600_000);

  // Archetype 5: Full 166-card endgame save with unlocked GM Easter egg
  const endgameSave = {
    schemaVersion: 6,
    deck: ["048", "001", "049", "000"],
    gmUnlocked: ["-003", "-000"],
    cushionTargetId: "049",
  };
  const endCol = { "048|normal": 1, "001|normal": 1, "049|normal": 1, "000|normal": 1 };
  const { bookState: s5 } = prepBook(endgameSave, {
    collection: endCol,
    catalog,
    catalogById,
    now,
  });
  assert.deepEqual(s5.gmUnlocked, ["-003", "-000"]);
  assert.equal(s5.cushionTargetId, "049");
});

test("copy-growth hotfix migrates schema-6 progress once and pre-v6 progress directly to the new scale", () => {
  const now = 1_760_500_000_000;
  const schema6 = {
    schemaVersion: 6,
    cardExp: { "022": 7, "013": 10, "048": 15 },
    deck: ["022", "013", "048"],
  };
  const collection = { "022|normal": 1, "013|normal": 1, "048|normal": 1 };
  const first = prepBook(schema6, { collection, catalog, catalogById, now }).bookState;

  assert.equal(first.growthVersion, CARD_GROWTH_VERSION);
  // A-rank V3 thresholds: [0, 1, 3, 6, 11, 18, 27] — preserves Lv.4 / Lv.4 mid / Lv.5!
  assert.deepEqual(first.cardExp, { "022": 12, "013": 16, "048": 22 });
  assert.equal(computeCardLevelFromExp(first.cardExp["022"], 7, false, "022").level, 4);
  assert.equal(computeCardLevelFromExp(first.cardExp["013"], 7, false, "013").level, 4);
  assert.equal(computeCardLevelFromExp(first.cardExp["048"], 7, false, "048").level, 5);

  const reloaded = prepBook(JSON.parse(JSON.stringify(first)), { collection, catalog, catalogById, now }).bookState;
  assert.deepEqual(reloaded, first, "the persisted growth marker makes the migration idempotent");

  const legacy = prepBook({ schemaVersion: 5, cardExp: { "022": 32 } }, {
    collection: { "022|normal": 1 }, catalog, catalogById, now,
  }).bookState;
  assert.equal(legacy.growthVersion, CARD_GROWTH_VERSION);
  assert.equal(legacy.cardExp["022"], 12, "pre-v6 XP maps directly to current Lv.4 progress");

  const future = prepBook({ schemaVersion: 6, growthVersion: 9, cardExp: { "022": 7 } }, {
    collection: { "022|normal": 1 }, catalog, catalogById, now,
  }).bookState;
  assert.equal(future.growthVersion, 9, "a newer imported marker remains monotonic");
  assert.equal(future.cardExp["022"], 7, "a future growth scale is not rewritten by this runtime");
});

test("pre-v4 pond migration marks unfinished legacy fish without touching new 32/128/2048 pools", () => {
  const now = 1_760_500_000_000;
  const interval = 4 * 60_000;
  const collection = { "008|normal": 1 };
  for (const fishCount of [2, 4, 8, 16, 22, 24]) {
    const { bookState } = prepBook({
      schemaVersion: 6,
      growthVersion: 3,
      deck: ["008"],
      widgets: { "008": { cardId: "008", accrualAt: now - interval, custom: { fishCount } } },
    }, { collection, catalog, catalogById, now });
    const entry = bookState.widgets["008"];
    assert.equal(entry.custom.growthMode, "linear-v1", `legacy ${fishCount} marker`);
    assert.equal(stagedOutput("008", entry, now, interval, 7).fish, Math.min(24, fishCount + 2), `legacy ${fishCount} growth`);
  }

  for (const fishCount of [32, 128, 2048]) {
    const { bookState } = prepBook({
      schemaVersion: 6,
      growthVersion: CARD_GROWTH_VERSION,
      deck: ["008"],
      widgets: { "008": { cardId: "008", accrualAt: now - interval, custom: { fishCount } } },
    }, { collection, catalog, catalogById, now });
    const entry = bookState.widgets["008"];
    assert.equal(entry.custom.growthMode, undefined, `new ${fishCount} has no legacy marker`);
    assert.equal(stagedOutput("008", entry, now, interval, 7).fish, Math.min(2048, fishCount * 2), `new ${fishCount} growth`);
  }
});

test("Layer-4 Double-Click & Concurrency Safety: hatch, last consumable, 036 repair lock, and 024 TV reroll cannot double-fire", () => {
  const now = 1_760_600_000_000;
  const rng = () => 0.42;

  // 1. Double-clicking egg hatch on ready 037 (12/12 manual warms complete)
  const eggCol = { "037|normal": 1 };
  const { bookState: bookEgg } = prepBook({
    schemaVersion: 6,
    deck: ["037"],
    widgets: {
      "037": { cardId: "037", progress: 12, accrualAt: now, charges: 0, hatched: false, custom: {} },
    },
  }, { collection: eggCol, catalog, catalogById, now });
  const eggCtx = { bookState: bookEgg, collection: eggCol, coins: 100, luck: 0, paidPacksCount: 5, catalog, catalogById, now, random: rng };
  const firstHatch = runAdvAction("widgets/interact", { cardId: "037", action: "hatch" }, eggCtx);
  assert.equal(firstHatch.response.widget.ok, true);
  assert.equal(bookEgg.widgets["037"].hatched, true);
  assert.equal(firstHatch.response.widget.meta?.unifiedHatchAnimation, true);
  const secondHatch = runAdvAction("widgets/interact", { cardId: "037", action: "hatch" }, eggCtx);
  assert.equal(secondHatch.response.widget.eventProgressDelta, 0, "2nd hatch click must grant 0 progress");
  assert.equal(secondHatch.response.widget.rewards.length, 0, "2nd hatch click must grant 0 duplicate rewards");
  assert.ok(!secondHatch.response.widget.meta?.unifiedHatchAnimation, "2nd hatch click must not re-fire crack animation");

  // 2. Double-clicking last charge of consumable 065 (1 remaining -> empty 0/3 stays in deck for 036 recovery -> 2nd click blocked!)
  const consCol = { "022|normal": 1, "065|normal": 1 };
  const { bookState: bookCons } = prepBook({
    schemaVersion: 6,
    deck: ["022", "065"],
    widgets: {
      // 065 is a workbench timer aid; give the fixture one genuinely started
      // active timer so the first click is a legal use rather than a no-op.
      "022": { cardId: "022", accrualAt: now, charges: 0, cooldownUntil: 0, custom: {} },
    },
    consumables: { "065": { remaining: 1, max: 3, vanishedAt: null } },
  }, { collection: consCol, catalog, catalogById, now });
  const consCtx = { bookState: bookCons, collection: consCol, coins: 100, luck: 0, paidPacksCount: 5, catalog, catalogById, now, random: rng };
  const firstUse = runAdvAction("widgets/interact", { cardId: "065", action: "use" }, consCtx);
  assert.equal(firstUse.response.widget.ok, true);
  assert.equal(bookCons.consumables["065"].remaining, 0);
  assert.ok(bookCons.deck.includes("065"), "Depleted consumable stays in deck as empty bottle for 036 recovery");
  assert.throws(
    () => runAdvAction("widgets/interact", { cardId: "065", action: "use" }, consCtx),
    /为空|耗尽|回收屋|STOCK/,
    "Double-clicking empty consumable must refuse cleanly without negative stock",
  );
  assert.equal(bookCons.consumables["065"].remaining, 0);

  // 3. 036 Repair Shop locks target consumable during repair (cannot be used while repairing)
  const repairCol = { "036|normal": 1, "032|normal": 1 };
  const { bookState: bookRepair } = prepBook({
    schemaVersion: 6,
    deck: ["036", "032"],
    consumables: { "032": { remaining: 2, max: 5, vanishedAt: null } },
  }, { collection: repairCol, catalog, catalogById, now });
  const repairCtx = { bookState: bookRepair, collection: repairCol, coins: 100, luck: 0, paidPacksCount: 5, catalog, catalogById, now, random: rng };
  const startRep = runAdvAction("widgets/interact", { cardId: "036", action: "start_repair", targetCardId: "032" }, repairCtx);
  assert.equal(startRep.response.widget.ok, true);
  assert.throws(
    () => runAdvAction("widgets/interact", { cardId: "032", action: "use" }, repairCtx),
    /修复|回收屋|LOCKED/,
    "Consumable locked inside 036 Repair Shop must reject use",
  );
  assert.equal(bookRepair.consumables["032"].remaining, 2);

  // 4. 024 If-TV allows at most ONE reroll per trigger (2nd reroll rejected!)
  const tvCol = { "024|normal": 1 };
  const { bookState: bookTv } = prepBook({
    schemaVersion: 6,
    deck: ["024"],
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    eventGauge: {
      current: 100,
      max: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((story) => story.id),
    },
  }, { collection: tvCol, catalog, catalogById, now });
  const tvCtx = { bookState: bookTv, collection: tvCol, coins: 100, luck: 0, paidPacksCount: 50, catalog, catalogById, now, random: rng };
  const p1 = runAdvAction("events/trigger", {}, tvCtx);
  assert.equal(p1.response.journey.kind, "tv_preview");
  assert.equal(p1.response.journey.preview.rerolled, false);
  const p2 = runAdvAction("events/trigger", { tvAction: "reroll" }, tvCtx);
  assert.equal(p2.response.journey.kind, "tv_preview");
  assert.equal(p2.response.journey.preview.rerolled, true);
  assert.throws(
    () => runAdvAction("events/trigger", { tvAction: "reroll" }, tvCtx),
    /换台|REROLL|仅可/,
    "2nd TV reroll must throw/refuse cleanly",
  );
});

test("Layer-4 Local & Server Route Parity: all v6 adventure routes are registered and executable via Local API", async () => {
  for (const r of ["presets/rename", "book/bind-cushion", "consumables/use", "gm/toy", "widgets/interact", "events/trigger", "easter-egg/trigger"]) {
    assert.ok(ADVENTURE_ROUTES.includes(r), `Missing shared route: ${r}`);
  }

  const store = createMemorySnapshotStore();
  const api = mkLocalApi({ store });
  const guest = await api("auth/guest", { method: "POST" });
  assert.ok(guest.user?.id);
  const starter = await api("starter/open", {
    method: "POST",
    headers: { "Idempotency-Key": "parity-starter-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(starter.cards[0].id, "022");

  // Rename preset_1 via Local API
  const renamed = await api("presets/rename", {
    method: "POST",
    body: { presetId: "preset_1", name: "奇兽冲刺组" },
  });
  assert.equal(renamed.session.bookState.presets.preset_1.name, "奇兽冲刺组");

  // Save deck twice back-to-back with zero swap CD!
  const d1 = await api("book/deck", {
    method: "POST",
    body: { deck: ["022"], presetId: "preset_1", enforceCooldown: true },
  });
  assert.deepEqual(d1.book.deck, ["022"]);
  const d2 = await api("book/deck", {
    method: "POST",
    body: { deck: [], presetId: "preset_2", enforceCooldown: true },
  });
  assert.deepEqual(d2.book.deck, []);
});
