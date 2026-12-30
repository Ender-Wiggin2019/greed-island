import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateActiveBuffs,
  evaluateWidgetViews,
  interactWithWidget,
  resolveCardLevelDisplay,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { computePocketState } from "../game-rules.js";
import { legacyPocketView } from "../book-engine.js";
import { commitBookPresetDraft } from "./book-presets.ts";
import { evaluateBookPipeline } from "./book-pipeline.ts";
import { useConsumableCard, ensureConsumableStock } from "./consumables.ts";
import { DESIGNATED_CARD_TRIALS } from "./designated-trials.ts";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "./cards-catalog.ts";
import { effectiveRateForPack } from "./pack-pricing.js";
import { createEmptyBookState } from "../book-engine.js";
import { applyAdventureAction, buildBookSession, resolvePackOpen } from "../adventure-actions.js";
import { findLadderPack } from "../pack-ladder.js";
import { startBattle, battleAction } from "../spell-engine.js";
import {
  buildJourneyEventView,
  resolveJourneyEventChoice,
  startJourneyStoryEvent,
} from "./journey-story-events.ts";
import { buildBinderEntries } from "../components/book/binder-model.js";

const MIN = 60_000;
const HOUR = 60 * MIN;

function owns(...ids: string[]): Record<string, number> {
  const col: Record<string, number> = {};
  for (const id of ids) col[`${id}|normal`] = 1;
  return col;
}

function makeBook(patch: Record<string, unknown> = {}): Record<string, any> {
  return {
    ...createEmptyBookState(),
    schemaVersion: 6,
    ...patch,
  };
}

test("P0-1: 022, 099 Panda delegate, 006, 008, and 059 preserve partial accrual remainder on claim", () => {
  const t0 = 1_750_000_000_000;

  // 022 Toraemon: 9m50s elapsed (1 full charge + 4m50s toward 2nd charge)
  const s022: WidgetEngineBookState = {
    deck: ["022"],
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: t0 } },
  };
  const tClaim = t0 + 9 * MIN + 50_000;
  const r022 = interactWithWidget(s022, { cardId: "022", action: "primary" }, { now: tClaim, random: () => 0.99 });
  assert.ok(r022.coinsDelta > 0);
  // 4m50s remainder preserved -> only 10s left until next charge!
  assert.equal(s022.widgets?.["022"]?.accrualAt, tClaim - (4 * MIN + 50_000));
  const vAfter10s = evaluateWidgetViews(s022, { now: tClaim + 10_000 }).find((v) => v.cardId === "022");
  assert.equal(vAfter10s?.ready, true, "next 022 charge must complete 10s later, not reset to 5m");

  // 022 at full cap (3/3): claiming resets anchor cleanly to now
  const s022Full: WidgetEngineBookState = {
    deck: ["022"],
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: t0 } },
  };
  interactWithWidget(s022Full, { cardId: "022", action: "primary" }, { now: t0 + 18 * MIN, random: () => 0.99 });
  assert.equal(s022Full.widgets?.["022"]?.accrualAt, t0 + 18 * MIN);

  // 099 Panda delegate claiming 022 + 046 + 673 preserves each sub-card's partial remainder
  const sPanda: WidgetEngineBookState = {
    deck: ["099", "022", "046", "673"],
    widgets: {
      "099": { cardId: "099", cooldownUntil: 0 },
      "022": { cardId: "022", charges: 0, accrualAt: t0 },
      "046": { cardId: "046", charges: 0, accrualAt: t0 },
      "673": { cardId: "673", charges: 0, accrualAt: t0 },
    },
  };
  const tPanda = t0 + 8 * MIN; // 022: 1 full + 3m rem; 046: 1 full + 2m rem; 673: 1 full + 3m rem
  const rPanda = interactWithWidget(sPanda, { cardId: "099", action: "primary" }, { now: tPanda, random: () => 0.99 });
  assert.ok(rPanda.coinsDelta > 0);
  assert.equal(sPanda.widgets?.["022"]?.accrualAt, tPanda - 3 * MIN);
  assert.equal(sPanda.widgets?.["046"]?.accrualAt, tPanda - 2 * MIN);
  assert.equal(sPanda.widgets?.["673"]?.accrualAt, tPanda - 3 * MIN);

  // 008 Wondrous Pond: leaves 2 seed fish (NOT 0!) and preserves partial breeding remainder
  const s008: WidgetEngineBookState = {
    deck: ["008"],
    widgets: { "008": { cardId: "008", accrualAt: t0, custom: { fishCount: 2 } } },
  };
  const t008 = t0 + 6 * MIN; // 4m interval -> 1 fish bred (3 fish total) + 2m remainder
  const r008 = interactWithWidget(s008, { cardId: "008", action: "primary" }, { now: t008, random: () => 0.99 });
  assert.ok(r008.coinsDelta > 0);
  assert.equal(s008.widgets?.["008"]?.custom?.fishCount, 2, "008 must keep 2 seed fish after harvest");
  assert.equal(s008.widgets?.["008"]?.accrualAt, t008 - 2 * MIN, "008 must keep partial breeding remainder");

  // 006 Spring of Wine: preserves partial aging remainder when below cap
  const s006: WidgetEngineBookState = {
    deck: ["006"],
    widgets: { "006": { cardId: "006", accrualAt: t0, custom: { wineUnits: 0 } } },
  };
  const t006 = t0 + 6 * MIN; // 4m interval -> 1 unit + 2m remainder
  const r006 = interactWithWidget(s006, { cardId: "006", action: "primary" }, { now: t006, random: () => 0.99 });
  assert.ok(r006.coinsDelta > 0);
  assert.equal(s006.widgets?.["006"]?.accrualAt, t006 - 2 * MIN);

  // 059 Language School: 2m per study-minute -> 10m40s = 5m stored + 40s remainder preserved
  const s059: WidgetEngineBookState = {
    deck: ["059"],
    widgets: { "059": { cardId: "059", accrualAt: t0, custom: { storedMin: 0 } } },
  };
  const t059 = t0 + 10 * MIN + 40_000;
  const r059 = interactWithWidget(s059, { cardId: "059", action: "primary" }, { now: t059, random: () => 0.99 });
  assert.equal(r059.ok, true);
  assert.equal(s059.widgets?.["059"]?.accrualAt, t059 - 40_000);
});

test("P0-2: 673 Hyper Puffball costs 0 pages, pays real coins, scales with 001/levels, and works with 099", () => {
  const t0 = 1_750_000_000_000;
  const pipe = evaluateBookPipeline({ deck: ["001", "673"], basePages: 3 });
  const slot673 = pipe.byCardId.get("673");
  assert.equal(slot673?.pageCost, 0, "673 must cost 0 pages");
  assert.ok((slot673?.effectiveMult ?? 1) >= 2, "673 is a creature and receives 001 ×2 aura");

  const s673: WidgetEngineBookState = {
    deck: ["001", "673"],
    widgets: { "673": { cardId: "673", charges: 0, accrualAt: t0 } },
  };
  const view = evaluateWidgetViews(s673, { now: t0 + 10 * MIN }).find((v) => v.cardId === "673");
  assert.equal(view?.ready, true);
  const res = interactWithWidget(s673, { cardId: "673", action: "primary" }, { now: t0 + 10 * MIN, random: () => 0.99 });
  assert.ok(res.coinsDelta >= 20, `673 with 001 ×2 and 2 charges should pay >= 20 coins, got ${res.coinsDelta}`);
});

test("P0-3: preset swap preserves unexpired cooldowns, freezes 059 when benched, and keeps >default charges on re-add", () => {
  const t0 = 1_750_000_000_000;
  const bookState: WidgetEngineBookState & Record<string, any> = {
    deck: ["051", "099", "059", "022"],
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck: ["051", "099", "059", "022"] },
      preset_2: { id: "preset_2", name: "配置 2", deck: [] },
      preset_3: { id: "preset_3", name: "配置 3", deck: [] },
    },
    widgets: {
      "051": { cardId: "051", cooldownUntil: t0 + 6 * MIN, accrualAt: t0 },
      "099": { cardId: "099", cooldownUntil: t0 + 3 * MIN, accrualAt: t0 },
      "059": { cardId: "059", accrualAt: t0, custom: { storedMin: 2 } },
      "022": { cardId: "022", charges: 5, accrualAt: t0 },
    },
  };

  // Bench all cards at t0 + 2m (059 step is 2m -> banks 1 study min)
  commitBookPresetDraft(bookState as never, { presetId: "preset_1", deck: [], now: t0 + 2 * MIN, activatePreset: true });
  const w = bookState.widgets!;
  assert.equal(w["051"].cooldownUntil, t0 + 6 * MIN, "051 cooldown must NOT reset to 0 on removal");
  assert.equal(w["099"].cooldownUntil, t0 + 3 * MIN, "099 cooldown must NOT reset to 0 on removal");
  assert.equal(w["059"].custom?.storedMin, 3, "059 banks 1m before benching");

  // Re-add at t0 + 6m: cooldowns remain active, 059 did NOT accrue while benched
  commitBookPresetDraft(bookState as never, { presetId: "preset_1", deck: ["051", "099", "059"], now: t0 + 6 * MIN, activatePreset: true });
  assert.equal(w["051"].cooldownUntil, t0 + 6 * MIN, "re-adding 051 must preserve unexpired cooldown");
  assert.equal(w["099"].cooldownUntil, t0 + 3 * MIN, "re-adding 099 must preserve unexpired cooldown");
  assert.equal(w["059"].custom?.storedMin, 3, "059 must NOT gain study minutes while benched");

  // Re-adding 022 with 5 stored charges + 099 active must NOT truncate 5 down to 3
  w["022"].charges = 5;
  commitBookPresetDraft(bookState as never, { presetId: "preset_1", deck: ["099", "022"], now: t0 + 2 * MIN, activatePreset: true });
  assert.equal(w["022"].charges, 5, "re-adding 022 must not truncate stored charges to base 3");
});

test("P0-4: 036 blocks concurrent repair, 055 rejects grudge >= 5 and grants 0 journey progress, 102 rejects full 017", () => {
  const t0 = 1_750_000_000_000;
  const s036: WidgetEngineBookState = {
    deck: ["036"],
    consumables: {
      "032": { remaining: 2, max: 5, lockedByRepair: false },
      "033": { remaining: 3, max: 10, lockedByRepair: false },
    },
    widgets: { "036": { cardId: "036", accrualAt: t0, custom: {} } },
  };
  interactWithWidget(s036, { cardId: "036", action: "primary", targetCardId: "032" }, { now: t0, ownedCardIds: ["032", "033", "036"] });
  assert.throws(
    () => interactWithWidget(s036, { cardId: "036", action: "primary", targetCardId: "033" }, { now: t0 + 1000, ownedCardIds: ["032", "033", "036"] }),
    (err: { code?: string }) => err.code === "REPAIR_IN_PROGRESS",
  );

  // 055 Revenge Shop: 0 event progress + blocked at 5/5 grudge
  const s055: WidgetEngineBookState = {
    deck: ["055"],
    widgets: { "055": { cardId: "055", custom: { grudge: 4 } } },
  };
  const r5 = interactWithWidget(s055, { cardId: "055", action: "primary" }, { now: t0, walletCoins: 500 });
  assert.equal(r5.eventProgressDelta, 0, "055 payment must not farm journey gauge");
  assert.equal(s055.widgets?.["055"]?.custom?.grudge, 5);
  assert.equal(r5.rewards[0]?.amount, 1, "4/5 payment only adds the final grudge layer");
  assert.throws(
    () => interactWithWidget(s055, { cardId: "055", action: "primary" }, { now: t0, walletCoins: 500 }),
    (err: { code?: string }) => err.code === "GRUDGE_FULL",
  );

  // 102 Ticket cannot waste itself accelerating an already-full 017 sanctuary
  const s102: WidgetEngineBookState = {
    deck: ["102", "017"],
    widgets: {
      "017": { cardId: "017", accrualAt: t0 - 25 * HOUR, custom: {} },
    },
  };
  assert.throws(
    () =>
      interactWithWidget(
        s102,
        { cardId: "102", action: "primary" },
        { now: t0, ownedCardIds: ["102", "017"], collection: { "102|normal": 1, "017|normal": 1 } },
      ),
    (err: { code?: string }) => err.code === "SANCTUARY_ALREADY_READY",
  );
});

test("P0-5: 018 stacks multiplicatively with deck discounts, 035 grows Lv.1..7 directly, and 092/064/032 consumable bugs are fixed", () => {
  const t0 = 1_750_000_000_000;

  // 018 streak discount + deck discount stacks multiplicatively ("折上折"): 1 - 0.65 * 0.80 = 0.48
  const effRate = effectiveRateForPack("relic", 0.35, { packId: "relic", pct: 20 } as never, null, t0);
  assert.equal(effRate, 0.48);

  // 035 Lv.3 (cardExp: 4 on S-curve [0,1,3,7,13,21,32]) now copies at 58%;
  // 049's level-1 20% and the Lv.3 copied contribution settle at 1.328×.
  const pipe035 = evaluateBookPipeline({
    deck: ["049", "035"],
    cardExp: { "035": 4 },
    widgets: { "035": { cardId: "035", targetCardId: "049" } },
  });
  assert.equal(pipe035.byCardId.get("035")?.effectiveLevel, 3);
  const buffs035 = evaluateActiveBuffs({
    deck: ["049", "035"],
    cardExp: { "035": 4 },
    widgets: { "035": { cardId: "035", targetCardId: "049" } },
  }, { now: t0 });
  assert.equal(buffs035.treasuryCoinMult, 1.328);

  // 064 rejects reserved event cards
  const b064: WidgetEngineBookState = { deck: ["064"] };
  ensureConsumableStock(b064, "064");
  assert.throws(
    () => useConsumableCard(b064, { cardId: "064", targetCardId: "000" }, { ownedCardIds: new Set(["064"]), now: t0 }),
    (err: { code?: string }) => err.code === "INVALID_TARGET",
  );

  // 092 rejects passive cards and boosts 031 by 9 minutes (30% of 30m), NOT 1.8 hours
  const b092: WidgetEngineBookState = {
    deck: ["092", "031", "001"],
    // Shadow Ticket must have real elapsed sanctuary progress; an exact-now
    // anchor has no benefit and is correctly rejected as an invalid target.
    widgets: { "031": { cardId: "031", accrualAt: t0 - MIN, custom: {} } },
  };
  ensureConsumableStock(b092, "092");
  assert.throws(
    () => useConsumableCard(b092, { cardId: "092", targetCardId: "001" }, { ownedCardIds: new Set(["092", "001"]), now: t0 }),
    (err: { code?: string }) => err.code === "INVALID_TARGET",
  );
  useConsumableCard(b092, { cardId: "092", targetCardId: "031" }, { ownedCardIds: new Set(["092", "031"]), now: t0 });
  assert.equal(b092.widgets?.["031"]?.custom?.pausedElapsedMs, 9 * MIN);

  // 032 feeding Master Egg (+1 copy) syncs widgets[egg].progress to 12 and clears cooldown so hatch ceremony is ready
  const b032: WidgetEngineBookState = {
    deck: ["032", "037"],
    cardExp: { "037": 11 },
    widgets: { "037": { cardId: "037", progress: 11, cooldownUntil: t0 + 3 * MIN, hatched: false } },
  };
  ensureConsumableStock(b032, "032");
  useConsumableCard(b032, { cardId: "032", targetCardId: "037" }, { ownedCardIds: new Set(["032", "037"]), now: t0 });
  assert.equal(b032.widgets?.["037"]?.progress, 12);
  assert.equal(b032.widgets?.["037"]?.cooldownUntil, 0);
});

test("P0-6: all 6 Designated Trial perkCardIds match real cards, and 024 TV confirm still triggers Designated Trials", () => {
  const expectedPerks: Record<string, string> = {
    trial_008_wondrous_pond: "009",
    trial_035_chameleon_cat: "1001",
    trial_031_postcard_dead: "085",
    trial_077_beauty_emerald: "1031",
    trial_092_shadow_ticket: "1003",
    trial_015_fickle_genie: "1031",
  };
  for (const [trialId, expectedCard] of Object.entries(expectedPerks)) {
    const t = DESIGNATED_CARD_TRIALS.find((x) => x.id === trialId);
    assert.ok(t, `missing trial ${trialId}`);
    assert.equal(t.perkCardId, expectedCard, `${trialId} perkCardId mismatch`);
  }
  const trial092 = DESIGNATED_CARD_TRIALS.find((x) => x.id === "trial_092_shadow_ticket");
  assert.ok(trial092?.winEffect?.spellPool?.includes("1003"), "trial_092 spellPool must contain 1003 防壁");

  // 024 If-TV preview -> confirm can trigger an eligible Designated Trial
  const t0 = 1_750_000_000_000;
  const col = owns("022", "024", "001", "002", "003", "004", "005", "006", "009", "010", "011", "012", "013", "014");
  const bookState = makeBook({
    deck: ["024"],
    firstSpellDuelCompleted: true,
    unlockedPacks: ["relic", "spell", "dorias"],
    eventGauge: {
      current: 100,
      max: 100,
      ready: true,
      overflowStored: 0,
      eventsCompleted: 2,
      completedMainStoryIds: [
        "story_02_wilds_forest",
        "story_03_spell_shop",
        "story_04_dorias_dice",
        "story_05_binder_page_4",
        "story_antokiba_rps",
        "story_06_specified_vault",
        "story_07_rare_auction",
        "story_09_specified_trio",
        "story_10_full_art_sanctuary",
        "story_soufrabi_dodgeball",
        "story_limeiro_quiz",
        "story_bisky_trial",
      ],
      nextMainStoryId: null,
      waitingSince: t0,
    },
    stats: { eventsDone: 5 },
    nenArena: { profile: { done: ["basics"], wins: [], seen: 1, known: [] } },
  });
  const ctx = {
    bookState,
    collection: col,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    coins: 500,
    luck: 10,
    paidPacksCount: 15,
    now: t0,
    random: () => 0.99,
  };
  const preview = applyAdventureAction("events/trigger", { interactive: true }, ctx as never) as { response: Record<string, any> };
  assert.equal(preview.response.journey.kind, "tv_preview", "first tap with 024 previews the journey");
  const confirmed = applyAdventureAction("events/trigger", { interactive: true, tvAction: "confirm" }, ctx as never) as { response: Record<string, any> };
  assert.equal(confirmed.response.journey.kind, "designated_trial", "confirming 024 preview must allow designated trials");
});

test("P0-7: 1020 voucher opens locked pure_slot, 064/1030 aren't burned by Spell Pack, and v4 leaks stay out of v6", () => {
  const t0 = 1_750_000_000_000;
  const pureSlotPack = findLadderPack("pure_slot");
  const spellPack = findLadderPack("spell");
  assert.ok(pureSlotPack && spellPack);

  // 1020 voucher opens locked pure_slot
  const bookLocked = makeBook({
    unlockedPacks: ["relic", "spell"],
    freePacks: { pure_slot: 1 },
  });
  const resPure = resolvePackOpen({
    bookState: bookLocked,
    pack: pureSlotPack,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    collection: owns("022"),
    coins: 0,
    luck: 0,
    paidPacksCount: 0,
    random: () => 0.5,
    now: t0,
  } as never);
  assert.equal(resPure.freePackUsed, true);
  assert.equal(resPure.draws.length > 0, true);
  assert.equal(bookLocked.freePacks.pure_slot, undefined);

  // 064 Love Potion & 1030 Signpost targeting slot card "022" are NOT burned by opening a Spell Pack
  const bookSpell = makeBook({
    unlockedPacks: ["relic", "spell"],
    firstSpellPackOpened: true,
    activeOverlays: [{ kind: "love_potion_wishlist", targetCardId: "022", chargesLeft: 2 }],
    effects: { signpost: { cardId: "022", packsLeft: 3 }, nextPack: { extraCards: 0, unownedBoost: false }, clue: null },
  });
  resolvePackOpen({
    bookState: bookSpell,
    pack: spellPack,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    collection: owns("022"),
    coins: 500,
    luck: 0,
    paidPacksCount: 5,
    random: () => 0.5,
    now: t0,
  } as never);
  assert.equal(bookSpell.activeOverlays[0]?.chargesLeft, 2, "064 must not be burned on Spell Pack");
  assert.equal(bookSpell.effects.signpost?.packsLeft, 3, "1030 signpost must not be burned on Spell Pack");

  // v4 leaks (038/041/071/004/102) must NOT leak into v6 buildBookSession
  const bookV6LeakCheck = makeBook({
    deck: ["038", "041", "004", "071", "102"],
    cardExp: { "038": 6, "041": 5 },
  });
  const session = buildBookSession({
    bookState: bookV6LeakCheck,
    collection: owns("038", "041", "004", "071", "102"),
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    coins: 100,
    paidPacksCount: 0,
    now: t0,
  } as never);
  assert.equal(session.book.altMult, 1, "unhatched 038 and un-burst 004 must not leak v4 altMult");
  assert.equal(session.book.extraDrawChance, 0, "unhatched 041 and empty 071 must not leak v4 extraDrawChance");
  assert.equal(session.book.encoreChancePct, 0, "102/071 must not leak v4 encoreChancePct");
});

test("P0-8: 1010 increments cardExp, 1037 refills empty B-rank consumables, 1034 pays 25g on 072, 1031 caps at 3, 1027 reveals, 055 doubles 1st steal only", () => {
  const t0 = 1_750_000_000_000;
  const col = { ...owns("022", "032", "072", "055", "1010", "1037", "1034", "1031", "1027", "1021", "1005"), "1021|normal": 3 };
  const bookState = makeBook({
    cardExp: { "022": 1 },
    consumables: { "032": { remaining: 0, max: 5, lockedByRepair: false } },
    widgets: { "072": { cardId: "072", custom: { broken: true } } },
    effects: { signpost: null, nextPack: { extraCards: 3, unownedBoost: false }, clue: null },
  });
  const ctx = {
    bookState,
    collection: col,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    coins: 500,
    luck: 0,
    paidPacksCount: 5,
    now: t0,
    random: () => 0.5,
  };

  // 1010 Mimic increments cardExp on target
  applyAdventureAction("spells/cast", { spellId: "1010", cardId: "022" }, ctx as never);
  assert.equal(bookState.cardExp["022"], 2, "1010 Mimic must increment target cardExp by +1");

  // 1037 Recycle refills B-rank consumable even from remaining === 0
  applyAdventureAction("spells/cast", { spellId: "1037", cardId: "032" }, ctx as never);
  assert.equal(bookState.consumables["032"].remaining, 5, "1037 must refill empty B-rank consumable");

  // 1034 Purify repairs broken 072 AND awards 25 coins
  const res1034 = applyAdventureAction("spells/cast", { spellId: "1034" }, ctx as never);
  assert.equal(bookState.widgets["072"].custom.broken, false);
  assert.equal(res1034.coinDelta, 25);

  // 1031 Analysis rejects casting past extraCards >= 3
  assert.throws(
    () => applyAdventureAction("spells/cast", { spellId: "1031" }, ctx as never),
    (err: { code?: string }) => err.code === "SPELL_CAP_REACHED",
  );

  // 1027 Track reveals enemy pouch immediately when tracking lastNpc
  const battleBook = makeBook({
    adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: "rookie", goldDust: 0 },
  });
  const spellCtx = {
    collection: col,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    regularCards: CARD_CATALOG.filter((c) => c.type === "slot"),
    coins: 500,
    now: t0,
    random: () => 0.5,
    battleMods: { revengeReady: true },
  };
  startBattle(battleBook as never, { mode: "track" }, spellCtx as never);
  const bState = battleBook.adventure.battle as {
    pouch: { cards: Array<{ revealed?: boolean }> };
    loot: { cards: unknown[] };
    flags: { revengeUsed?: boolean };
  };
  assert.ok(bState.pouch.cards.every((c) => c.revealed), "1027 tracked duel must reveal all enemy cards");

  // 055 Revenge doubles ONLY first steal, then sets revengeUsed = true
  battleAction(battleBook as never, { kind: "spell", spellId: "1021" } as never, spellCtx as never);
  assert.equal(bState.flags.revengeUsed, true);
  assert.ok(bState.loot.cards.length >= 2 || bState.pouch.cards.length === 0, "first steal doubled by 055");

  // 085 Substitute Armor blocks mischief_pack_ambush
  const eventBook = makeBook({ deck: ["085"] });
  const jCtx = {
    bookState: eventBook,
    collection: owns("085"),
    owned: new Set(["085"]),
    alts: new Set<string>(),
    coins: 100,
    activeDeck: ["085"],
    mods: { immuneEventNegative: true } as never,
    now: t0,
    random: () => 0.5,
  };
  const evState = startJourneyStoryEvent(eventBook as never, {
    nature: "negative",
    eventId: "mischief_pack_ambush",
    ctx: jCtx,
  });
  const evView = buildJourneyEventView(evState, jCtx);
  assert.ok(evView && evView.choices.length > 0);
  const choiceRes = resolveJourneyEventChoice(eventBook as never, { choiceId: evView.choices[0].id }, jCtx);
  assert.ok(choiceRes.outcome.delta.coins >= 0, "085 must prevent coin loss in mischief_pack_ambush");

  // Binder model shows hatched Master Eggs (045/039) as awakened at 12, not 12/500 or 12/15
  const binder = buildBinderEntries({
    cards: [...CARD_CATALOG] as never,
    owned: new Map([["045-normal", 1], ["039-normal", 1]]) as never,
    deck: ["045", "039"] as never,
    cardExp: { "045": 12, "039": 12 },
    altPrimaryBoost: undefined,
    widgets: {
      "045": { cardId: "045", progress: 12, hatched: true },
      "039": { cardId: "039", progress: 12, hatched: true },
    },
  });
  const b045 = binder.find((e) => e.id === "045");
  const b039 = binder.find((e) => e.id === "039");
  assert.equal(b045?.growth?.awakened, true);
  assert.equal(b045?.growth?.level, 1);
  assert.equal(b045?.growth?.maxLevel, 7);
  assert.equal(b045?.growth?.nextExp, 13);
  assert.equal(b039?.growth?.awakened, true);
  assert.equal(b039?.growth?.level, 1);
  assert.equal(b039?.growth?.maxLevel, 5);
  assert.equal(b039?.growth?.nextExp, 15);
});

test("User Bug 1: hatched 039 大政治家的蛋 grants +2 pages past old 14-page cap, supports 035 mimic, and syncs on candy/dup EXP", () => {
  // Deck already at 6 base + 002(+4) + 057(+2) + 035(+1 own +2 mimicked 057) = 15 pages; hatched 039 must add full +2 -> 17 (not clamped at 14!)
  const unhatchedPipe = evaluateBookPipeline({
    deck: ["002", "057", "035", "039"],
    basePages: 6,
    cardExp: {},
    widgets: { "039": { cardId: "039", progress: 11, hatched: false } },
  });
  const pipe = evaluateBookPipeline({
    deck: ["002", "057", "035", "039"],
    basePages: 6,
    cardExp: { "039": 12 },
    widgets: { "039": { cardId: "039", progress: 12, hatched: true } },
  });
  assert.equal(unhatchedPipe.totalCapacity, 15);
  assert.equal(pipe.totalCapacity, 17);
  assert.equal(pipe.byCardId.get("039")?.bonusPages, 2);

  // Maxed 039 (Lv.5, exp=39) grants +4 pages and stays capped at +4 even with 000 Ruler's Blessing (+1 level)
  const maxPipe = evaluateBookPipeline({
    deck: ["000", "039"],
    basePages: 6,
    cardExp: { "039": 39 },
    widgets: { "039": { cardId: "039", progress: 12, hatched: true } },
  });
  assert.equal(maxPipe.byCardId.get("039")?.bonusPages, 4);
  assert.equal(maxPipe.totalCapacity, 10);

  // Hatched 039 works via widgets["039"].hatched alone even if cardExp wasn't yet synced
  const widgetOnlyPipe = evaluateBookPipeline({
    deck: ["022", "039"],
    basePages: 6,
    cardExp: {},
    widgets: { "039": { cardId: "039", progress: 12, hatched: true } },
  });
  assert.equal(widgetOnlyPipe.byCardId.get("039")?.bonusPages, 2);
  assert.equal(widgetOnlyPipe.totalCapacity, 8);

  // Feeding EXP to 039 via 032 黄莺糖 syncs widgets["039"].progress & hatched when reaching 12
  const t0 = 1_750_000_000_000;
  const eggBook: WidgetEngineBookState = {
    deck: ["032", "039"],
    cardExp: { "039": 11 },
    widgets: { "039": { cardId: "039", progress: 11, hatched: false } },
    consumables: { "032": { remaining: 5, max: 5, lockedByRepair: false } },
  };
  useConsumableCard(eggBook, { cardId: "032", targetCardId: "039" }, { now: t0, ownedCardIds: new Set(["032", "039"]) });
  assert.equal(eggBook.widgets?.["039"]?.progress, 12);
  assert.equal(eggBook.widgets?.["039"]?.hatched, true);
});

test("User Bug 2: small-tile and enlarged-detail levels stay unified for 035, 000/067 boosts, and Master Eggs", () => {
  const now = 1_750_000_000_000;
  // 035 at Lv.2 (exp=1, 3-tier): baseLevel must stay 2 (not 3/3 maxed!), levelBonus=0 without 000/067
  const book035: WidgetEngineBookState = {
    deck: ["048", "035"],
    cardExp: { "035": 1 },
    widgets: { "035": { cardId: "035", targetCardId: "048" } },
  };
  const buffs035 = evaluateActiveBuffs(book035, { now, basePages: 6, ownedCardIds: new Set(["048", "035"]) });
  const [view035] = evaluateWidgetViews(book035, { now, basePages: 6, ownedCardIds: new Set(["048", "035"]), cardIds: ["035"] });
  const disp035 = resolveCardLevelDisplay("035", book035, buffs035.pipeline);
  assert.equal(view035.baseLevel, 2);
  assert.equal(view035.maxLevel, 7);
  assert.equal(view035.levelBonus, 0);
  assert.equal(disp035.baseLevel, 2);
  assert.equal(disp035.levelBonus, 0);

  // Regular card 022 at Lv.2 (exp=1) boosted by 000 (+1): baseLevel=2, levelBonus=1 on both tile & detail helper
  const bookBoost: WidgetEngineBookState = {
    deck: ["000", "022"],
    cardExp: { "022": 1 },
  };
  const buffsBoost = evaluateActiveBuffs(bookBoost, { now, basePages: 6, ownedCardIds: new Set(["000", "022"]) });
  const [view022] = evaluateWidgetViews(bookBoost, { now, basePages: 6, ownedCardIds: new Set(["000", "022"]), cardIds: ["022"] });
  const disp022 = resolveCardLevelDisplay("022", bookBoost, buffsBoost.pipeline);
  assert.equal(view022.baseLevel, 2);
  assert.equal(view022.levelBonus, 1);
  assert.equal(disp022.baseLevel, 2);
  assert.equal(disp022.levelBonus, 1);

  // Master Egg warmed to 7/12 in widgets (cardExp=0): detail helper reads 7/12 instead of 0/12
  const eggState: WidgetEngineBookState = {
    deck: ["039"],
    cardExp: {},
    widgets: { "039": { cardId: "039", progress: 7, hatched: false } },
  };
  const dispEgg = resolveCardLevelDisplay("039", eggState);
  assert.equal(dispEgg.isMasterEgg, true);
  assert.equal(dispEgg.eggProgress, 7);
  assert.equal(dispEgg.hatched, false);
});

test("User Bug 3: A22 pocket never shows full on null anchor and stays synced after v6 workbench claim", () => {
  const t0 = 1_750_000_000_000;
  // Regression for Number(null) === 0 (1970 epoch -> always full!)
  const nullAnchor = computePocketState({ unlocked: true, pocketAccrualAt: null, now: t0 });
  assert.equal(nullAnchor.charges, 0);
  assert.equal(nullAnchor.isFull, false);

  // legacyPocketView emits a real ISO pocketAccrualAt matching current units & nextInMs
  const pView = legacyPocketView(
    [{ cardId: "022", active: true, units: 1, maxUnits: 3, amount: 10, maxAmount: 30, speed: 1, nextInMs: 3 * MIN }],
    t0,
  );
  assert.ok(typeof pView.pocketAccrualAt === "string", "pocketAccrualAt must be a real ISO timestamp");
  const liveFromLegacy = computePocketState({
    unlocked: true,
    pocketAccrualAt: Date.parse(pView.pocketAccrualAt as string) as never,
    now: t0,
    intervalMs: pView.intervalMs,
    coinsPerCharge: pView.coinsPerCharge,
    maxCharges: pView.maxCharges,
  });
  assert.equal(liveFromLegacy.charges, 1);
  assert.equal(liveFromLegacy.isFull, false);
  assert.equal(liveFromLegacy.nextInMs, 3 * MIN);

  // Claiming 022 via v6 widgets/interact at 7m keeps 2m partial progress AND syncs vaults["022"] so pocket is NOT full
  const col = owns("022");
  const book = makeBook({
    deck: ["022"],
    vaults: { "022": { banked: 3, stored: 0, anchor: t0 - 30 * MIN } },
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: t0 - 7 * MIN } },
  });
  applyAdventureAction("widgets/interact", { cardId: "022", action: "primary" }, {
    bookState: book,
    collection: col,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins: 0,
    now: t0,
  } as never);
  const sess = buildBookSession({
    bookState: book,
    collection: col,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins: 16,
    now: t0,
  } as never);
  assert.equal(sess.pocket.charges, 0);
  assert.equal(sess.pocket.isFull, false);
  assert.ok(sess.pocket.nextInMs > 2 * MIN && sess.pocket.nextInMs <= 3 * MIN + 1000);
});
