/* ============================================================================
 * GREED ISLAND v2 — 8-Chapter Strict Progressive Main Story & 3-State Events (v6)
 *
 * Key v6 redesign upgrades:
 *  - Removed redundant old Chapter 1 ("初临玛莎多拉集市") and ALL stray "+luck" rewards!
 *    First-time players simply drag starter 022 脱拉A梦 into Book! via light onboarding.
 *  - Strictly sequential 8-chapter progression: Chapter k+1 NEVER qualifies until Chapter k
 *    is completed! Chapter 7 tracks paid pack weight or resolved encounters after Chapter 6.
 *  - Three explicit encounter natures for 024 如果电视 preview & 1-time channel reroll:
 *      - "fortune"  (正面 · 福缘)
 *      - "negative" (负面 · 波折)
 *      - "duel"     (战斗 · 猎人交锋, strictly protected by the 2-tier 0-spell hard gate!)
 *  - Seamless 011 黄金天秤 integration (boosts fortune odds, raises reward tiers, marks best).
 * ============================================================================ */

import type { EventGauge, MainStoryEventSpec, PendingEventPreview } from "./types.ts";
import {
  evaluateDuelGate,
  type DuelGateCheck,
} from "./duel-engine.ts";
import { CARD_CATALOG } from "./cards-catalog.ts";
import { ARENA_SITE, BISKY_INTRO, BISKY_STORY, ENCOUNTERS, meetingForStage, realNpc, rememberMeeting } from "./arena-encounters.js";
import { ECONOMY } from "./economy-config.ts";
import { FULL_ART_PACK_WIDGET_COINS, RARE_PACK_WIDGET_COINS } from "../pack-ladder.js";
import {
  RULER_QUIZ_SLOT_TARGET,
  countNonRulerSlots,
  unlockIslandMapState,
  type DiscoverableMapSiteId,
} from "./island-map.ts";
import {
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_BUBBLE_EVENT_ID,
  ONBOARDING_EVENT1_MAX,
  ONBOARDING_EVENT2_MAX,
  isOnboardingFirstJourney,
  pendingOnboardingJourneyKind,
  type OnboardingBookLike,
} from "./onboarding-script.ts";

export const EVENT_GAUGE_MAX = 100;
export const EVENT_GAUGE_MAX_OVERFLOW = 2;
export const VILLAGER_JOURNEY_COINS = 8;
const RUBY_MOVED_COINS = ECONOMY.rubyMoved;
const RUBY_STAYED_COINS = ECONOMY.rubyStayed;

export type EventProgressAction =
  | "pack_open"
  | "widget_interact"
  | "card_level_up"
  | "egg_hatch"
  | "bonus_journey"
  | "move_spell"
  | "custom";

export interface MainStoryFacts {
  uniqueOwned: number;
  slotOwned?: number;
  altOwned?: number;
  paidPacksCount: number;
  packCoinsSpent?: number;
  widgetActions?: number;
  widgetCoinsTotal?: number;
  eventsDone?: number;
  storyPackCounter?: number;
  firstSpellDuelCompleted?: boolean;
  firstSpellPackOpened?: boolean;
  arenaHistory?: boolean;
  catalogCount?: number;
  ownedCardIds?: Set<string>;
  /**
   * Permanent map landmarks already unlocked by their one-time journey event.
   * This is optional so old callers and compact saves remain wire-compatible.
   */
  unlockedMapSiteIds?: readonly string[] | ReadonlySet<string>;
}

interface MainStoryDefinition extends MainStoryEventSpec {
  prereqId: string | null;
  /** Independent key story milestone: never freezes earlier/later linear chapters and always backfills for veteran saves. */
  independentMilestone?: boolean;
  /** Auto-triggered directly by a collection milestone (e.g. 99/100 Ruler's Quiz summons), never queued behind the Journey gauge. */
  autoTriggeredOnMap?: boolean;
  /** Optional permanent Island Map minigame site unlocked by this chapter. */
  unlockMapSiteId?: DiscoverableMapSiteId;
  alreadyUnlockedCoins?: number;
  rewardVoucherCount?: number;
  packShortName?: string;
  qualifies: (facts: MainStoryFacts, gauge: EventGauge) => boolean;
}

function packSpendOf(facts: MainStoryFacts): number {
  const explicit = Math.max(0, Math.floor(Number(facts.packCoinsSpent) || 0));
  const fallback = Math.max(0, Math.floor(Number(facts.paidPacksCount) || 0)) * 10;
  return Math.max(explicit, fallback);
}

function countSlotOwned(facts: MainStoryFacts): number {
  if (typeof facts.slotOwned === "number" && Number.isFinite(facts.slotOwned)) return facts.slotOwned;
  if (!facts.ownedCardIds) return 0;
  let n = 0;
  for (const id of facts.ownedCardIds) {
    if (/^0\d\d$/.test(id)) n += 1;
  }
  return n;
}

function withMapSiteFacts(facts: MainStoryFacts, islandMap: unknown): MainStoryFacts {
  const sites = (islandMap as { unlockedSites?: unknown } | null)?.unlockedSites;
  if (!Array.isArray(sites) || !sites.length) return facts;
  return { ...facts, unlockedMapSiteIds: new Set([...(facts.unlockedMapSiteIds || []), ...sites.map(String)]) };
}

export const ANTOKIBA_TRADE_UNLOCK_CARDS = 12;
export const DORIAS_CASINO_UNLOCK_CARDS = 14;

/**
 * A deterministic early-game guarantee for the Antokiba exchange shop.
 *
 * Unlocks once the map is open and the player has collected at least 12 unique
 * collectible cards, right after the spell stall & Bisky open the Atlas.
 */
export function shouldGuaranteeAntokibaTrade(
  bookState: {
    islandMap?: unknown;
    unlockedPacks?: string[];
    stats?: { eventsDone?: number };
  } | null | undefined,
  facts: Pick<MainStoryFacts, "uniqueOwned" | "eventsDone">,
): boolean {
  const map = bookState?.islandMap as { unlocked?: unknown; unlockedSites?: unknown } | null | undefined;
  if (map?.unlocked !== true) return false;
  const sites = Array.isArray(map.unlockedSites) ? map.unlockedSites.map(String) : [];
  if (sites.includes("antokiba_trade")) return false;

  const uniqueOwned = Math.max(0, Math.floor(Number(facts.uniqueOwned) || 0));
  const packs = Array.isArray(bookState?.unlockedPacks) ? bookState.unlockedPacks : [];
  return uniqueOwned >= ANTOKIBA_TRADE_UNLOCK_CARDS || packs.includes("pure_slot") || packs.includes("rare");
}

/**
 * Early-game guarantee for the Dorias Risky Dice casino introduction, ordered
 * before the player pulls #025 from packs so the minigame introduces the die
 * instead of colliding with it in mid-game.
 */
export function shouldGuaranteeDoriasDice(
  bookState: {
    islandMap?: unknown;
    unlockedPacks?: string[];
    stats?: { eventsDone?: number };
  } | null | undefined,
  facts: Pick<MainStoryFacts, "uniqueOwned" | "eventsDone">,
): boolean {
  const map = bookState?.islandMap as { unlocked?: unknown; unlockedSites?: unknown } | null | undefined;
  if (map?.unlocked !== true) return false;
  const sites = Array.isArray(map.unlockedSites) ? map.unlockedSites.map(String) : [];
  if (sites.includes("dorias_casino")) return false;

  const uniqueOwned = Math.max(0, Math.floor(Number(facts.uniqueOwned) || 0));
  const packs = Array.isArray(bookState?.unlockedPacks) ? bookState.unlockedPacks : [];
  return uniqueOwned >= DORIAS_CASINO_UNLOCK_CARDS || packs.includes("dorias");
}

/** Older saves can unlock a site without recording its chapter. Keep later chapters available. */
function completedStoryIds(gauge: EventGauge, facts: MainStoryFacts): Set<string> {
  const done = new Set(gauge.completedMainStoryIds);
  const unlocked = new Set(facts.unlockedMapSiteIds);
  for (const story of MAIN_STORY_EVENTS) {
    if (story.autoTriggeredOnMap) continue;
    if (story.unlockMapSiteId && unlocked.has(story.unlockMapSiteId)) done.add(story.id);
  }
  return done;
}

export const STORY_CH7_PACK_WEIGHT_TARGET = 30;

function awaitingChapter7(completed: string[]): boolean {
  return completed.includes("story_07_rare_auction") && !completed.includes("story_09_specified_trio");
}

// A story interlude, independent of the eight economic chapters. It needs
// neither a full travel gauge nor a battle, even on returning-player saves.
const biskyTrial: MainStoryDefinition = {
  id: BISKY_STORY, order: 2.5, prereqId: null, independentMilestone: true,
  unlockMapSiteId: ARENA_SITE, unlockPackId: null,
  title: BISKY_INTRO.title, subtitle: BISKY_INTRO.subtitle,
  triggerDescription: "完成玛莎多拉咒语书摊后相遇，老旅人会补上这次约定",
  narration: BISKY_INTRO.narration,
  rewardText: "地图上新增「岩石荒地战斗场」。三课教学随时可来。", rewardCoins: 0,
  qualifies: (f, gauge) => Boolean(f.firstSpellPackOpened || f.firstSpellDuelCompleted || f.arenaHistory ||
    f.uniqueOwned >= 24 || gauge.completedMainStoryIds.some((id) => id !== "story_02_wilds_forest" && id !== BISKY_STORY)),
};
export const MAIN_STORY_EVENTS: readonly MainStoryDefinition[] = Object.freeze([
  {
    // Stable story ID: existing players keep chapter completion and prerequisites.
    id: "story_02_wilds_forest",
    order: 1,
    prereqId: null,
    title: "荒野林间的奇兽足迹",
    subtitle: "旅途第一章 · 林间相遇",
    unlockPackId: null,
    triggerDescription: "收录 7 种非咒语卡且照料秘宝 1 次触发",
    narration: "沿着溪边湿润的足印前行，你偶遇在灌木间嬉戏的掌上奇兽群。林间向导送你一袋旅途盘缠，叮嘱你回玛莎多拉的魔法商店挑些新包。",
    rewardText: "获赠 +25 金币",
    rewardCoins: 25,
    qualifies: (f) => f.uniqueOwned >= 7 && (Number(f.widgetActions) || 0) >= 1,
  },
  {
    id: "story_03_spell_shop",
    order: 2,
    prereqId: "story_02_wilds_forest",
    title: "玛莎多拉咒语书摊",
    subtitle: "旅途第二章 · 解锁咒语包",
    unlockPackId: "spell",
    packShortName: "咒语包",
    triggerDescription: "完成第 1 章，收录 10 种非咒语卡且照料秘宝 2 次",
    narration: "拐角处的老魔导士掀开绒布，亮出闪烁念光的咒语卡匣：「想要在岛上抢占先机，先拆开你的第一包咒语卡吧！」",
    rewardText: "解锁「咒语包」并获赠咒语包券 ×1（首包必含念视+强夺+同行）",
    rewardFreePack: "spell",
    alreadyUnlockedCoins: 30,
    qualifies: (f) => f.uniqueOwned >= 10 && (Number(f.widgetActions) || 0) >= 2,
  },
  biskyTrial,
  {
    id: "story_04_dorias_dice",
    order: 3,
    prereqId: "story_03_spell_shop",
    title: "多利亚斯的奇运酒馆",
    subtitle: "旅途第三章 · 解锁奇运包",
    unlockPackId: "dorias",
    packShortName: "奇运包",
    triggerDescription: "完成第 2 章，累计购包 180 金币且秘宝产出 90 金币",
    narration: "悬赏都市多利亚斯的霓虹亮起，桌上的黑曜石二十面骰叮当作响。掌柜向你开放了汇集命运秘宝的【奇运包】！",
    rewardText: "解锁「奇运包」并获赠奇运包券 ×1",
    rewardFreePack: "dorias",
    alreadyUnlockedCoins: 35,
    qualifies: (f) => packSpendOf(f) >= 180 && (Number(f.widgetCoinsTotal) || 0) >= 90,
  },
  {
    id: "story_05_binder_page_4",
    order: 4,
    prereqId: "story_04_dorias_dice",
    title: "集卡书的念力共鸣",
    subtitle: "旅途第四章 · Book! 扩至 4 页",
    unlockPackId: null,
    unlockPages: 4,
    triggerDescription: "完成第 3 章且收录 22 种非咒语卡",
    narration: "随着藏卡日渐丰盈，手中的集卡书发出清脆金鸣，全新的第 4 页出战卡槽在光芒中展开！",
    rewardText: "Book! 扩至 4 页，获赠 +40 金币",
    rewardCoins: 40,
    qualifies: (f) => f.uniqueOwned >= 22,
  },
  {
    // Key Early-Mid Main Story Milestone: fires right after Book! 4-page expansion AND backfills for all mid/late veteran saves!
    id: "story_antokiba_rps",
    order: 5,
    prereqId: null,
    independentMilestone: true,
    unlockMapSiteId: "antokiba_rps",
    title: "悬赏都市的猜拳大会告示",
    subtitle: "前中期主线 · 开启岛屿地图与每日猜拳",
    unlockPackId: null,
    triggerDescription: "完成第 4 章且收录 24 种非咒语卡（老存档收录 ≥ 24 种即可直接触发）",
    narration: "悬赏都市安多奇拔广场搭起了绯红木擂台，摇铃裁判高声宣告每日猜拳大会开锣！连胜八轮即可登上今日拳王宝座。",
    rewardText: "永久开启「地图」页面与常驻小游戏「安多奇拔 · 每日猜拳大会」",
    rewardCoins: 0,
    qualifies: (f) => f.uniqueOwned >= 24,
  },
  {
    id: "story_06_specified_vault",
    order: 6,
    prereqId: "story_05_binder_page_4",
    title: "指定口袋密室线索",
    subtitle: "旅途第五章 · 解锁指定包",
    unlockPackId: "pure_slot",
    packShortName: "指定包",
    triggerDescription: "完成第 4 章，拥有 20 种指定卡且完成 10 次岛屿旅途",
    narration: "你在旧石碑背面拓下了指定口袋秘宝的分布图。玛莎多拉柜台随之为你解锁了纯净的【指定包】货架！",
    rewardText: "解锁「指定包」并获赠指定包券 ×1",
    rewardFreePack: "pure_slot",
    alreadyUnlockedCoins: 40,
    qualifies: (f) => countSlotOwned(f) >= 20 && (Number(f.eventsDone) || 0) >= 10,
  },
  {
    id: "story_07_rare_auction",
    order: 7,
    prereqId: "story_06_specified_vault",
    title: "寿富拉比的珍品展",
    subtitle: "旅途第六章 · 解锁稀有包",
    unlockPackId: "rare",
    packShortName: "稀有包",
    triggerDescription: `完成第 5 章，收录 38 种非咒语卡且秘宝产出 ${RARE_PACK_WIDGET_COINS} 金币`,
    narration: "海风吹拂港城寿富拉比，你在海滨鉴宝会上赢得席位，受邀踏入只陈列 A/S/SS 珍品的【稀有包】贵宾区！",
    rewardText: "解锁「稀有包」并获赠稀有包券 ×1",
    rewardFreePack: "rare",
    alreadyUnlockedCoins: 55,
    qualifies: (f) => f.uniqueOwned >= 38 && (Number(f.widgetCoinsTotal) || 0) >= RARE_PACK_WIDGET_COINS,
  },
  {
    id: "story_09_specified_trio",
    order: 8,
    prereqId: "story_07_rare_auction",
    title: "老猎人的三连秘契",
    subtitle: "旅途第七章 · Book! 扩至 5 页 & 解锁指定三连",
    unlockPackId: "slot_trio",
    packShortName: "指定三连",
    unlockPages: 5,
    triggerDescription: `完成第 6 章后，累计购包进度 ${STORY_CH7_PACK_WEIGHT_TARGET} 点或再经历 ${ECONOMY.chapter7Journeys} 次旅途`,
    narration: "资深猎人将编组手记与金封【指定三连】特许令一并相赠——Book! 扩至第 5 页，并可一次连开三张指定卡！",
    rewardText: "Book! 扩至 5 页，解锁「指定三连」并获赠指定三连券 ×1",
    rewardFreePack: "slot_trio",
    alreadyUnlockedCoins: 70,
    qualifies: (f, gauge) => (Number(f.storyPackCounter) || 0) >= STORY_CH7_PACK_WEIGHT_TARGET
      || (gauge.chapter7Journeys ?? 0) >= ECONOMY.chapter7Journeys,
  },
  {
    id: "story_10_full_art_sanctuary",
    order: 9,
    prereqId: "story_09_specified_trio",
    title: "全幅星辉殿堂",
    subtitle: "旅途第八章 · Book! 扩至 6 页 & 解锁全幅包",
    unlockPackId: "full_art",
    packShortName: "全幅包",
    unlockPages: 6,
    triggerDescription: `完成第 7 章，收录 54 种非咒语卡且秘宝产出 ${FULL_ART_PACK_WIDGET_COINS} 金币（或拥有 5 张全幅异画）`,
    narration: "岛屿中央的星辉高塔为你敞开大门，珍稀的全幅异画在穹顶下流光溢彩——Book! 扩至第 6 页，【全幅包】正式开放！",
    rewardText: "Book! 扩至 6 页，解锁「全幅包」并获赠全幅包券 ×1",
    rewardFreePack: "full_art",
    alreadyUnlockedCoins: 120,
    qualifies: (f) =>
      (f.uniqueOwned >= 54 && (Number(f.widgetCoinsTotal) || 0) >= FULL_ART_PACK_WIDGET_COINS) || (Number(f.altOwned) || 0) >= 5,
  },
  {
    // Key Endgame Main Story Milestone: fires in true endgame alongside Stereo Full-Art (80+ cards / 15+ alt) AND backfills for endgame veteran saves!
    id: "story_soufrabi_dodgeball",
    order: 10,
    prereqId: null,
    independentMilestone: true,
    unlockMapSiteId: "soufrabi_dodgeball",
    title: "寿富拉比灯塔的海岸之约",
    subtitle: "大后期主线 · 磊札躲避球场",
    unlockPackId: null,
    triggerDescription: "大后期收录 80 种非咒语卡或 15 张全幅异画触发（含老存档补发）",
    narration: "海风卷过寿富拉比灯塔，魁梧的岛屿守关人磊札手托念力排球向你发出最终战帖——踏入海岸球场，迎击三波魔球反杀试炼！",
    rewardText: "永久开启地图常驻动作小游戏「寿富拉比 · 磊札躲避球场」",
    rewardCoins: 0,
    qualifies: (f) => f.uniqueOwned >= 80 || (Number(f.altOwned) || 0) >= 15,
  },
  {
    // True 99/100 Designated Pocket Milestone: Limeiro Castle Ruler's Quiz auto-triggers immediately upon collecting all 99 other slot cards (001–099), never via the Journey gauge!
    id: "story_limeiro_quiz",
    order: 11,
    prereqId: null,
    independentMilestone: true,
    autoTriggeredOnMap: true,
    unlockMapSiteId: "limeiro_quiz",
    title: "支配者问答大会",
    subtitle: "",
    unlockPackId: null,
    triggerDescription: "集齐除 № 000 之外的全部 99 张指定口袋卡（001–099）后自动触发全岛召请",
    narration: "你已集齐 99 张指定口袋卡！云海之上的利梅罗白城发来召请，登殿参加支配者问答大会。",
    rewardText: "自动开启地图常驻终局试炼「支配者问答大会」",
    rewardCoins: 0,
    qualifies: (f) => countNonRulerSlots(f.ownedCardIds) >= RULER_QUIZ_SLOT_TARGET,
  },
]);

export function createEmptyEventGauge(): EventGauge {
  return {
    current: 0,
    max: EVENT_GAUGE_MAX,
    overflowStored: 0,
    maxOverflow: EVENT_GAUGE_MAX_OVERFLOW,
    ready: false,
    lockedNextType: null,
    nextMainStoryId: null,
    completedMainStoryIds: [],
    spotlightActive: false,
  };
}

export function normalizeEventGauge(raw?: Partial<EventGauge> | null): EventGauge {
  const base = createEmptyEventGauge();
  if (!raw || typeof raw !== "object") return base;
  const max = Math.max(10, Math.floor(Number(raw.max) || EVENT_GAUGE_MAX));
  const maxOverflow = Math.max(1, Math.floor(Number(raw.maxOverflow) || EVENT_GAUGE_MAX_OVERFLOW));
  const current = Math.max(0, Math.min(max, Math.floor(Number(raw.current) || 0)));
  const overflowStored = Math.max(0, Math.min(maxOverflow, Math.floor(Number(raw.overflowStored) || 0)));
  const locked =
    raw.lockedNextType === "fortune" || raw.lockedNextType === "duel" || raw.lockedNextType === "story"
      ? raw.lockedNextType
      : null;
  // Cleanly strip obsolete legacy story_01_masadora_gate & story_08_binder_page_5 while mapping completed state
  const rawDone = Array.isArray(raw.completedMainStoryIds) ? raw.completedMainStoryIds.map(String) : [];
  const validIds = new Set(MAIN_STORY_EVENTS.map((m) => m.id));
  const cleanedDone = Array.from(new Set(rawDone.filter((id) => validIds.has(id))));

  return {
    ...(awaitingChapter7(cleanedDone) ? {
      chapter7Journeys: Math.max(0, Math.min(ECONOMY.chapter7Journeys, Math.floor(Number(raw.chapter7Journeys) || 0))),
    } : {}),
    ...(typeof raw.waitingSince === "number" && Number.isFinite(raw.waitingSince) && raw.waitingSince >= 0
      ? { waitingSince: raw.waitingSince } : {}),
    current,
    max,
    overflowStored,
    maxOverflow,
    ready: current >= max || overflowStored > 0,
    lockedNextType: locked,
    nextMainStoryId: typeof raw.nextMainStoryId === "string" && validIds.has(raw.nextMainStoryId) ? raw.nextMainStoryId : null,
    completedMainStoryIds: cleanedDone,
    spotlightActive: Boolean(raw.spotlightActive),
  };
}

export function journeyGaugeMax(
  eventsDone = 0,
  thresholdMult = 1,
  opts?: { firstJourneyShort?: boolean },
): number {
  let base = EVENT_GAUGE_MAX;
  if (opts?.firstJourneyShort) {
    if (eventsDone === 0) base = ONBOARDING_EVENT1_MAX;
    else if (eventsDone === 1) base = ONBOARDING_EVENT2_MAX;
  }
  if (eventsDone >= 45) base = 220;
  else if (eventsDone >= 25) base = 170;
  else if (eventsDone >= 10) base = 130;
  const modifier = Number(thresholdMult);
  return Number.isFinite(modifier) && modifier > 0 ? Math.max(1, Math.round(base * modifier)) : base;
}

function addJourneyProgress(gauge: EventGauge, gain: number): void {
  let pool = gauge.current + gain;
  while (pool >= gauge.max && gauge.overflowStored < gauge.maxOverflow) {
    if (pool === gauge.max && gauge.overflowStored === 0) break;
    pool -= gauge.max;
    gauge.overflowStored += 1;
  }
  gauge.current = Math.min(pool, gauge.max);
  gauge.ready = gauge.current >= gauge.max || gauge.overflowStored > 0;
}

export function journeyGaugeForPhase(
  raw?: Partial<EventGauge> | null,
  eventsDone = 0,
  thresholdMult = 1,
  opts?: { firstJourneyShort?: boolean },
): EventGauge {
  const gauge = normalizeEventGauge(raw);
  const max = journeyGaugeMax(eventsDone, thresholdMult, opts);
  if (gauge.max === max) return gauge;
  // A full bar is already a departure. Preserve it and any stored departures.
  const wasFull = gauge.current === gauge.max;
  gauge.max = max;
  if (wasFull) gauge.current = max;
  else if (gauge.current >= max) addJourneyProgress(gauge, 0);
  return gauge;
}

/** Finds the next qualified Main Story Chapter (linear chapters stay strictly sequential; independent key milestones never block the chain and always backfill for veterans!). */
export function findNextMainStory(
  gauge: EventGauge,
  facts: MainStoryFacts,
): MainStoryDefinition | null {
  const done = completedStoryIds(gauge, facts);
  if (!done.has(BISKY_STORY) && biskyTrial.qualifies(facts, gauge)) return biskyTrial;
  for (const story of MAIN_STORY_EVENTS) {
    if (story.autoTriggeredOnMap) continue;
    if (done.has(story.id)) continue;
    if (story.prereqId && !done.has(story.prereqId)) {
      if (story.independentMilestone) continue;
      return null;
    }
    if (story.qualifies(facts, gauge)) return story;
    if (story.independentMilestone) continue;
    return null;
  }
  return null;
}

/** Advances the independent Chapter 7 counter ONLY after Chapter 6 (`story_07_rare_auction`) is complete. */
export function incrementStoryPackCounter(
  bookState: {
    eventGauge?: Partial<EventGauge> | null;
    storyPackCounter?: number;
  },
  weight = 1,
): number {
  const gauge = normalizeEventGauge(bookState.eventGauge);
  const delta = Math.max(1, Math.floor(Number(weight) || 1));
  if (awaitingChapter7(gauge.completedMainStoryIds)) {
    bookState.storyPackCounter = Math.min(
      STORY_CH7_PACK_WEIGHT_TARGET,
      (Math.floor(Number(bookState.storyPackCounter) || 0)) + delta,
    );
  }
  return Number(bookState.storyPackCounter) || 0;
}

/**
 * Unified pure progression function supporting 101 详细岛屿地图 (-20% max threshold).
 */
export function advanceEventProgress(
  bookState: {
    eventGauge?: Partial<EventGauge> | null;
    stats?: { eventsDone?: number };
    pendingEventPreview?: unknown;
    islandMap?: unknown;
    tutorial?: OnboardingBookLike["tutorial"];
  },
  action: EventProgressAction,
  ctx: { cardsCount?: number; amount?: number; eventGaugeGain?: number; facts?: MainStoryFacts; now?: number; fullJourney?: boolean } = {},
  bookMods: { eventProgressMult?: number; eventGaugeThresholdMult?: number } = {},
): { gauge: EventGauge; delta: number; becameReady: boolean } {
  const firstJourneyShort = isOnboardingFirstJourney(bookState);
  const gauge = journeyGaugeForPhase(
    bookState.eventGauge,
    bookState.stats?.eventsDone ?? ctx.facts?.eventsDone,
    bookMods.eventGaugeThresholdMult,
    { firstJourneyShort },
  );
  const storyFacts = ctx.facts ? withMapSiteFacts(ctx.facts, bookState.islandMap) : undefined;
  if (storyFacts) gauge.completedMainStoryIds = [...completedStoryIds(gauge, storyFacts)];
  const wasReady = gauge.ready;
  const mult = Math.max(0.5, Number(bookMods.eventProgressMult) || 1);

  let rawGain = 0;
  switch (action) {
    case "pack_open": {
      const explicitGain = Number(ctx.eventGaugeGain ?? ctx.amount);
      if (Number.isFinite(explicitGain) && explicitGain > 0) {
        rawGain = Math.round(explicitGain * mult);
      } else {
        const n = Math.max(1, Math.floor(Number(ctx.cardsCount) || 1));
        const base = n >= 3 ? 20 : n === 2 ? 16 : 12;
        rawGain = Math.round(base * mult);
      }
      if (ctx.fullJourney) rawGain = Math.max(gauge.max, rawGain);
      break;
    }
    case "widget_interact": {
      const base = Number.isFinite(Number(ctx.amount)) ? Number(ctx.amount) : 10;
      rawGain = Math.round(Math.max(0, base) * mult);
      break;
    }
    case "card_level_up":
      rawGain = Math.round(15 * mult);
      break;
    case "egg_hatch":
      rawGain = Math.round(30 * mult);
      break;
    case "bonus_journey":
      rawGain = gauge.max;
      break;
    case "move_spell":
      rawGain = gauge.current >= gauge.max ? gauge.max : gauge.max - gauge.current;
      break;
    case "custom":
      rawGain = Math.round(Math.max(0, Number(ctx.amount) || 0) * mult);
      break;
  }

  // One catch-up per wait, only on a real action. Never mint a queue
  // of offline trips or accelerate the zero-time pack/refund loop.
  const eventsDone = bookState.stats?.eventsDone ?? ctx.facts?.eventsDone ?? 0;
  if ((action === "pack_open" || action === "widget_interact") && rawGain > 0 &&
      eventsDone >= ECONOMY.journeyCatchUpAfter && ctx.now != null && Number.isFinite(ctx.now)) {
    // Existing saves start timing on their first eligible action.
    gauge.waitingSince = Math.min(gauge.waitingSince ?? ctx.now, ctx.now);
    if (!wasReady && !bookState.pendingEventPreview && ctx.now - gauge.waitingSince >= ECONOMY.journeyCatchUpMinutes * 60_000) {
      rawGain = Math.max(rawGain, gauge.max - gauge.current);
    }
  }
  addJourneyProgress(gauge, rawGain);
  if (storyFacts) {
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
  }

  bookState.eventGauge = gauge;
  return {
    gauge,
    delta: rawGain,
    becameReady: !wasReady && gauge.ready,
  };
}

export function primeEventSpotlight(bookState: { eventGauge?: Partial<EventGauge> | null }): EventGauge {
  const gauge = normalizeEventGauge(bookState.eventGauge);
  gauge.current = gauge.max;
  gauge.ready = true;
  gauge.spotlightActive = true;
  bookState.eventGauge = gauge;
  return gauge;
}

/* ---------- 3-State Dynamic Encounter Pools (NO stray luck handouts!) ---------- */

const POSITIVE_FORTUNES = Object.freeze([
  { id: "fort_merchant", title: "玛莎多拉流动货郎", narration: "路边热心的货郎见你是认真集卡的猎人，慷慨送上旅途盘缠与补给。", coins: 28, freePack: null as string | null, spells: [] as string[], cards: [] as string[], consumable: null as string | null },
  { id: "fort_courier", title: "迷路的商会信使", narration: "你替商会信使指明了前往寿富拉比的近路，他递来一张基础包券致谢。", coins: 10, freePack: "relic", spells: [], cards: [], consumable: null as string | null },
  { id: "fort_spell_chest", title: "遗落的咒语皮囊", narration: "你在溪滩礁石缝中捡到一只无主皮囊，里面完好收着两张实用咒语卡！", coins: 10, freePack: null as string | null, spells: ["1039", "1002"], cards: [], consumable: null as string | null },
  { id: "fort_apothecary", title: "林间药师的赠礼", narration: "偶遇摆摊的岛屿药师，她见你行囊轻盈，笑吟吟送上一份便携消耗珍品。", coins: 10, freePack: null as string | null, spells: [], cards: [], consumable: "032" },
  { id: "fort_wine_cellar", title: "产酒之泉的封坛礼", narration: "你在悬赏都市外的小泉边替酒商收好一坛陈酿。老板以岛上卡牌与咒语作谢，叮嘱这份酒香还能在城里派上用场。", coins: 18, freePack: null as string | null, spells: ["1003"], cards: ["006"], consumable: null as string | null },
  { id: "fort_auction_tip", title: "港城鉴宝红利", narration: "你在寿富拉比集市一眼挑中蒙尘古匣，转手便赚得一笔可观金币。", coins: 36, freePack: null as string | null, spells: [], cards: [], consumable: null as string | null },
]);

const NEGATIVE_TWISTS = Object.freeze([
  { id: "neg_monkey", title: "爱恶作剧的山猴", narration: "调皮的小猴从树冠扑下来抢走了你几枚零钱——幸好口袋里的卡牌毫发无损。", coinPenalty: 12 },
  { id: "neg_fog", title: "迷雾森林的陷阱", narration: "林中白雾骤起，你在岔路踩中了旧猎人留下的绊脚阵，狼狈丢下些许盘缠脱身。", coinPenalty: 15 },
  { id: "neg_forger", title: "黑市赝品摊主", narration: "街角摊主向你兜售金光闪闪的神秘礼盒，付完定金才发觉只是空盒！", coinPenalty: 18 },
]);

export interface JourneyEventMods {
  growthExpBonusByCardId?: Readonly<Record<string, number>>;
  eventPositiveBias?: number;
  eventRewardMult?: number;
  eventGaugeThresholdMult?: number;
  hasIfTvPreview?: boolean;
  ifTvRerolls?: number;
  ifTvFinalPositive?: boolean;
  hasDarkJade?: boolean;
  darkJadeCoins?: number;
  hasAlexandrite?: boolean;
  alexandriteMult?: number;
  hasRulerInvite?: boolean;
  hasTrueSword?: boolean;
  immuneEventNegative?: boolean;
  hasSignatureBoard?: boolean;
  hasHealthyVillagers?: boolean;
  villagerCount?: number;
  villagerCoinUnits?: number;
  hasBlankMap?: boolean;
  hasWanderingRuby?: boolean;
  /** Ruby deposits are snapshotted when the journey occurs, before a later claim. */
  wanderingRubyMovedCoins?: number;
  wanderingRubyStayedCoins?: number;
  /** Active-slot index of the source, including a 035 -> 076 mimic. */
  wanderingRubySlotIdx?: number;
  /** 010 is consumed by the dynamic story selector; keep the live value in the journey context. */
  rareStoryWeightMult?: number;
  activeDeck?: string[];
  gmExcludedIds?: string[];
}

export interface TriggerJourneyResult {
  rubyMoved?: boolean;
  kind: "main_story" | "fortune" | "spell_supply" | "twist" | "duel" | "tv_preview" | "interactive_event";
  nature?: "fortune" | "negative" | "duel" | "story";
  title: string;
  subtitle?: string;
  narration: string;
  rewardText: string;
  coinsDelta: number;
  luckDelta: number;
  freePacks: Record<string, number>;
  grantedCards: Array<{ id: string; variant: "normal" }>;
  unlockedPackId?: string | null;
  unlockPages?: number | null;
  storyId?: string | null;
  meetingId?: string;
  meetingMode?: "magnet" | "clash" | null;
  /** Optional forced dynamic event ID (e.g. onboarding first affix shrine). */
  eventId?: string | null;
  interactiveStory?: boolean;
  storyCoreReward?: {
    coinsDelta: number;
    freePacks: Record<string, number>;
    unlockedPackId?: string | null;
    unlockPages?: number | null;
    rewardText: string;
  } | null;
  battle?: null;
  preview?: PendingEventPreview | null;
  gate: DuelGateCheck;
  gauge: EventGauge;
}

function rollDynamicNature(
  random: () => number,
  gate: DuelGateCheck,
  mods: JourneyEventMods,
  excludeNature?: "fortune" | "negative" | "duel",
): "fortune" | "negative" | "duel" {
  // Base odds: 65% fortune, 15% negative, 20% duel (or spell supply when tierBlocked === 2!)
  let fortuneW = 65 + Math.round((Number(mods.eventPositiveBias) || 0) * 100);
  let negativeW = Math.max(3, 15 - Math.round((Number(mods.eventPositiveBias) || 0) * 40));
  let duelW = gate.tierBlocked === 1 ? 0 : 20;

  if (excludeNature === "fortune") fortuneW = Math.max(10, Math.floor(fortuneW * 0.25));
  if (excludeNature === "negative") negativeW = 0;
  if (excludeNature === "duel") duelW = 0;

  const total = fortuneW + negativeW + duelW;
  const r = random() * Math.max(1, total);
  if (r < fortuneW) return "fortune";
  if (r < fortuneW + negativeW) return "negative";
  return gate.tierBlocked === 1 ? "fortune" : "duel";
}

function makePreview(kind: "fortune" | "negative" | "duel", rerolled: boolean, random: () => number): PendingEventPreview {
  const seed = Math.floor(random() * 1_000_000);
  if (kind === "duel") {
    return { id: `tv-${seed}`, kind, title: "旅途相遇频道", hint: "前方有猎人出没，打个招呼即可继续，想切磋再去地图赴约。", rerolled, seed };
  }
  if (kind === "negative") {
    return { id: `tv-${seed}`, kind, title: "岛屿波折频道", hint: "雪花屏透出小麻烦的气息，可按遥控器换台或靠秘宝化解。", rerolled, seed };
  }
  return { id: `tv-${seed}`, kind, title: "福缘奇遇频道", hint: "暖金色信号，前方是一场稳赚不赔的岛屿好礼奇遇。", rerolled, seed };
}

/** Applies post-event passive side effects & unspoiled canon hidden easter eggs (163 sick villagers, 100 blank map, 263 healthy villagers, 076 wandering ruby). */
export function applyPostEventPassives(
  bookState: {
    deck?: string[];
    unlockedPacks?: string[];
    blankMapProgress?: number;
    blankMapCompleted?: boolean;
    villagerHealed?: boolean;
    widgets?: Record<string, { cardId: string; custom?: Record<string, unknown> }>;
  },
  res: TriggerJourneyResult,
  mods: JourneyEventMods,
  ownedCardIds?: Set<string>,
): void {
  const placed = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  const deck = mods.activeDeck ?? placed;
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set<string>();

  // Unspoiled hidden easter egg: 100 空白岛屿地图 silently fills over 8 journeys once owned -> 101 详细岛屿地图 + voucher!
  const ownsBlankMap = owned.has("100") || mods.hasBlankMap || deck.includes("100");
  if (ownsBlankMap && !owned.has("101") && !bookState.blankMapCompleted) {
    const nextProg = Math.min(8, (Math.floor(Number(bookState.blankMapProgress) || 0)) + 1);
    if (nextProg >= 8) {
      bookState.blankMapProgress = 0;
      bookState.blankMapCompleted = true;
      res.grantedCards.push({ id: "101", variant: "normal" });
      const unlocked = Array.isArray(bookState.unlockedPacks) ? bookState.unlockedPacks : null;
      const rewardPackId = !unlocked || unlocked.includes("pure_slot") ? "pure_slot" : "relic";
      const rewardPackLabel = rewardPackId === "pure_slot" ? "指定包券" : "基础包券";
      res.freePacks[rewardPackId] = (res.freePacks[rewardPackId] || 0) + 1;
      res.narration += `\n\n【隐藏彩蛋】随身携带的「100 空白岛屿地图」在八次岛屿旅途中悄然绘满全岛航线，蜕变为「101 详细岛屿地图」，并附赠 1 张${rewardPackLabel}！`;
      res.rewardText += ` · 隐藏彩蛋：空白地图绘满蜕变为「详细岛屿地图」+${rewardPackLabel} ×1`;
    } else {
      bookState.blankMapProgress = nextProg;
    }
  }

  // Unspoiled hidden easter egg: 163 生病的村民 secretly cured into 263 健康的村民 when traveling with 084 圣骑士的首饰 or 017 大天使的气息!
  const hasHealer = deck.includes("084") || deck.includes("017");
  if (hasHealer && owned.has("163") && !owned.has("263") && !bookState.villagerHealed) {
    bookState.villagerHealed = true;
    res.grantedCards.push({ id: "263", variant: "normal" });
    res.coinsDelta += 25;
    const healerName = deck.includes("017") ? "大天使的气息" : "圣骑士的首饰";
    res.narration += `\n\n【隐藏彩蛋】Book! 中的「${healerName}」悄然泛起微光，驱散了「163 生病的村民」身上的怪疾！康复的村民化作「263 健康的村民」，满怀感激地送上 25 金币谢礼！`;
    res.rewardText += " · 隐藏彩蛋：「生病的村民」痊愈为「健康的村民」+25 金币";
  }

  const villagerCopies = Math.max(
    Math.floor(Number(mods.villagerCount) || 0),
    mods.hasHealthyVillagers || deck.includes("263") ? 1 : 0,
  );
  if (villagerCopies > 0) {
    const scaledUnits = Number(mods.villagerCoinUnits);
    const villagerCoins = scaledUnits > 0
      ? Math.round(VILLAGER_JOURNEY_COINS * scaledUnits)
      : VILLAGER_JOURNEY_COINS * villagerCopies;
    res.coinsDelta += villagerCoins;
    res.rewardText += ` · 村民感恩 +${villagerCoins} 金币`;
  }
  if (mods.hasWanderingRuby || deck.includes("076")) {
    if (!bookState.widgets) bookState.widgets = {};
    const w76 = bookState.widgets["076"] || { cardId: "076", custom: {} };
    const configuredIdx = Number(mods.wanderingRubySlotIdx);
    const idx = Number.isInteger(configuredIdx) && configuredIdx >= 0
      ? configuredIdx
      : deck.indexOf("076");
    const lastIdx = typeof w76.custom?.lastEventSlotIdx === "number" ? w76.custom.lastEventSlotIdx : -1;
    let stale = Math.floor(Number(w76.custom?.staleEvents) || 0);
    const movedCoins = Math.max(0, Math.round(Number(mods.wanderingRubyMovedCoins) || RUBY_MOVED_COINS));
    const stayedCoins = Math.max(0, Math.round(Number(mods.wanderingRubyStayedCoins) || RUBY_STAYED_COINS));
    if (idx !== lastIdx) {
      res.rubyMoved = true;
      stale = 0;
      const prevGold = Math.floor(Number(w76.custom?.roamCoins) || 0);
      w76.custom = {
        ...(w76.custom || {}),
        lastEventSlotIdx: idx,
        staleEvents: 0,
        roamCoins: prevGold + movedCoins,
        roamCoinsFrozen: true,
      };
    } else {
      stale += 1;
      const prevGold = Math.floor(Number(w76.custom?.roamCoins) || 0);
      w76.custom = {
        ...(w76.custom || {}),
        lastEventSlotIdx: idx,
        staleEvents: stale,
        roamCoins: stale < 3 ? prevGold + stayedCoins : prevGold,
        roamCoinsFrozen: true,
      };
    }
    bookState.widgets["076"] = w76;
  }
}

/**
 * Consumes 1 full EventGauge trigger OR handles 024 如果电视 preview / reroll / confirm flow!
 */
export function triggerJourneyEvent(
  bookState: {
    deck?: string[];
    eventGauge?: Partial<EventGauge> | null;
    pendingEventPreview?: PendingEventPreview | null;
    firstSpellPackOpened?: boolean;
    firstSpellDuelCompleted?: boolean;
    unlockedPacks?: string[];
    freePacks?: Record<string, number>;
    blankMapProgress?: number;
    blankMapCompleted?: boolean;
    villagerHealed?: boolean;
    widgets?: Record<string, { cardId: string; custom?: Record<string, unknown> }>;
    islandMap?: unknown;
    adventure?: { battle?: unknown; event?: unknown };
    nenArena?: { profile?: { known?: string[] } };
    tutorial?: OnboardingBookLike["tutorial"];
    stats?: { eventsDone?: number };
  },
  opts: {
    facts: MainStoryFacts;
    activeDeck?: string[];
    collection?: Record<string, number> | null;
    spellsUsed?: Record<string, number> | null;
    mods?: JourneyEventMods;
    /** Optional TV action: "auto" | "confirm" | "reroll" */
    tvAction?: "auto" | "confirm" | "reroll";
    /** When true, returns interactive decision events instead of flat auto-settled text notices. */
    interactive?: boolean;
    now?: number;
    random?: () => number;
  },
): TriggerJourneyResult {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const random = typeof opts.random === "function" ? opts.random : Math.random;
  const mods: JourneyEventMods = { ...opts.mods, activeDeck: opts.activeDeck };
  const tvAction = opts.tvAction || "auto";
  const firstJourneyShort = isOnboardingFirstJourney(bookState);
  const gauge = journeyGaugeForPhase(
    bookState.eventGauge,
    opts.facts.eventsDone,
    mods.eventGaugeThresholdMult,
    { firstJourneyShort },
  );
  const storyFacts = withMapSiteFacts({
    ...opts.facts,
    firstSpellPackOpened: bookState.firstSpellPackOpened || opts.facts.firstSpellPackOpened,
    firstSpellDuelCompleted: bookState.firstSpellDuelCompleted || opts.facts.firstSpellDuelCompleted,
  }, bookState.islandMap);
  gauge.completedMainStoryIds = [...completedStoryIds(gauge, storyFacts)];

  const gate = evaluateDuelGate({
    firstSpellPackOpened: bookState.firstSpellPackOpened,
    collection: opts.collection,
    spellsUsed: opts.spellsUsed,
  });

  // 024 如果电视: handle "reroll" on an existing preview WITHOUT consuming an extra gauge charge!
  if (tvAction === "reroll") {
    const prev = bookState.pendingEventPreview;
    if (!prev) {
      throw Object.assign(new Error("当前没有待切换的如果电视频道。"), { code: "NO_TV_PREVIEW", status: 409 });
    }
    const maxRerolls = Math.max(1, Math.floor(Number(mods.ifTvRerolls) || 1));
    const usedRerolls = prev.rerollCount !== undefined ? Math.floor(Number(prev.rerollCount) || 0) : (prev.rerolled ? 1 : 0);
    if (usedRerolls >= maxRerolls) {
      throw Object.assign(new Error("本次事件已经用完换台机会。"), { code: "TV_ALREADY_REROLLED", status: 409 });
    }
    const nextUsed = usedRerolls + 1;
    const remainRerolls = Math.max(0, maxRerolls - nextUsed);
    const isFinalReroll = remainRerolls === 0;
    const nextKind = isFinalReroll && mods.ifTvFinalPositive
      ? "fortune"
      : rollDynamicNature(random, gate, mods, prev.kind);
    const nextPreview: PendingEventPreview = {
      ...makePreview(nextKind, remainRerolls === 0, random),
      rerollCount: nextUsed,
    };
    bookState.pendingEventPreview = nextPreview;
    return {
      kind: "tv_preview",
      nature: nextKind,
      title: nextPreview.title,
      subtitle: `如果电视 · 已换台（${remainRerolls} 次剩余）`,
      narration: nextPreview.hint,
      rewardText: "点击「进入本频道」立即触发该事件",
      coinsDelta: 0,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      preview: nextPreview,
      gate,
      gauge,
    };
  }

  // If confirming an existing 024 preview, do NOT double-consume the gauge!
  const confirmingPreview = tvAction === "confirm" && Boolean(bookState.pendingEventPreview);
  const nextStory = !confirmingPreview ? findNextMainStory(gauge, storyFacts) : null;
  const intro = nextStory?.id === BISKY_STORY;
  if (!confirmingPreview && !intro) {
    if (!gauge.ready) {
      throw Object.assign(new Error("旅途事件进度条尚未蓄满。"), { code: "EVENT_GAUGE_NOT_READY", status: 409 });
    }
    if (gauge.overflowStored > 0) gauge.overflowStored -= 1;
    else gauge.current = 0;
    gauge.spotlightActive = false;
    gauge.lockedNextType = null;
    gauge.ready = gauge.current >= gauge.max || gauge.overflowStored > 0;
  }

  function meeting(id: string, mode: "magnet" | "clash" | null): TriggerJourneyResult {
    const rival = meetingForStage(id)!;
    const gift = mods.hasSignatureBoard && id !== "collector" ? 18 : 0;
    const result: TriggerJourneyResult = {
      kind: opts.interactive ? "interactive_event" : "duel",
      nature: "duel", meetingId: id, meetingMode: mode,
      title: rival.title, subtitle: "旅途相遇 · 岩石荒地战斗场", narration: rival.text,
      rewardText: "你们约好改天去岩石荒地战斗场切磋。", coinsDelta: gift,
      luckDelta: 0, freePacks: {}, grantedCards: [], gate, gauge,
    };
    if (!opts.interactive) {
      rememberMeeting(bookState, id, mode);
      if (id === "collector") bookState.firstSpellDuelCompleted = true;
      applyPostEventPassives(bookState, result, mods, opts.facts.ownedCardIds);
    }
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    return result;
  }
  // Opening a spell pack schedules a meeting. Its original scripted duel
  // stays on the map until explicitly accepted, even after more journeys.
  if (!intro && !confirmingPreview && bookState.firstSpellPackOpened && !bookState.firstSpellDuelCompleted && gate.allowed)
    return meeting("collector", "clash");

  // Opening onboarding encounters (45-pt Event #1 after 2 paid packs, then 30-pt Event #2):
  //   1) Encounter #1: Interactive Bubble Horse Balloon Trial -> win 585 (or retry for 3 coins on pop!)
  //   2) Encounter #2: 2-step Starlight Affix Shrine -> teaches sub-affixes & A -> S synthesis!
  const onboardingKind = pendingOnboardingJourneyKind(bookState);
  if (onboardingKind && opts.interactive && !confirmingPreview && !intro && storyFacts.uniqueOwned < 12) {
    if (onboardingKind === "bubble") {
      gauge.max = ONBOARDING_EVENT2_MAX;
      gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
      bookState.eventGauge = gauge;
      return {
        kind: "interactive_event",
        nature: "fortune",
        eventId: ONBOARDING_BUBBLE_EVENT_ID,
        title: "林间遇马",
        subtitle: "",
        narration: "城外浅滩起了一层薄雾。一匹野生泡泡马停在林边，朝你吐出一白一红两颗念泡。",
        rewardText: "选择白泡或红泡完成充念试炼，收服 585 泡泡马",
        coinsDelta: 0,
        luckDelta: 0,
        freePacks: {},
        grantedCards: [],
        gate,
        gauge,
      };
    }
    gauge.max = journeyGaugeMax(2, mods.eventGaugeThresholdMult);
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "interactive_event",
      nature: "fortune",
      eventId: ONBOARDING_AFFIX_EVENT_ID,
      title: "星光刻铭台",
      subtitle: "",
      narration: "溪畔的古老石碑亮起三道星纹。挑一道刻进你的卡牌，为它添上新能力。",
      rewardText: "为一张秘宝卡铭刻副词条，并可体验同名词条合成升阶",
      coinsDelta: 0,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      gate,
      gauge,
    };
  }

  const mainStory = nextStory;
  if (mainStory) {
    if (!intro || !opts.interactive)
      gauge.completedMainStoryIds = [...gauge.completedMainStoryIds, mainStory.id];
    const freePacks: Record<string, number> = {};
    let alreadyUnlocked = false;
    if (mainStory.unlockPackId) {
      if (!Array.isArray(bookState.unlockedPacks)) bookState.unlockedPacks = ["relic"];
      alreadyUnlocked = bookState.unlockedPacks.includes(mainStory.unlockPackId);
      if (!alreadyUnlocked) {
        bookState.unlockedPacks.push(mainStory.unlockPackId);
      }
    }
    let coinsDelta = mainStory.rewardCoins || 0;
    let rewardText = mainStory.rewardText;
    if (mainStory.unlockMapSiteId && !opts.interactive) {
      bookState.islandMap = unlockIslandMapState(bookState.islandMap, now, mainStory.unlockMapSiteId);
    }
    // Never double-gift a pack that the shop ladder already unlocked & gifted!
    if (mainStory.rewardFreePack) {
      if (alreadyUnlocked) {
        const bonus = mainStory.alreadyUnlockedCoins || 25;
        coinsDelta += bonus;
        const pagePrefix = mainStory.unlockPages ? `Book! 扩至 ${mainStory.unlockPages} 页，` : "";
        const packLabel = mainStory.packShortName || "卡包";
        rewardText = `${pagePrefix}「${packLabel}」已解锁 · 旅途赏金 +${bonus} 金币`;
      } else {
        freePacks[mainStory.rewardFreePack] = mainStory.rewardVoucherCount ?? 1;
      }
    }
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    if (opts.interactive) {
      return {
        kind: "main_story",
        nature: "story",
        storyId: mainStory.id,
        interactiveStory: true,
        storyCoreReward: {
          coinsDelta,
          freePacks,
          unlockedPackId: mainStory.unlockPackId,
          unlockPages: mainStory.unlockPages ?? null,
          rewardText,
        },
        title: mainStory.title,
        subtitle: mainStory.subtitle,
        narration: mainStory.narration,
        rewardText,
        coinsDelta: 0,
        luckDelta: 0,
        freePacks: {},
        grantedCards: [],
        unlockedPackId: mainStory.unlockPackId,
        unlockPages: mainStory.unlockPages ?? null,
        gate,
        gauge,
      };
    }
    const storyRes: TriggerJourneyResult = {
      kind: "main_story",
      nature: "story",
      storyId: mainStory.id,
      title: mainStory.title,
      subtitle: mainStory.subtitle,
      narration: mainStory.narration,
      rewardText,
      coinsDelta,
      luckDelta: 0, // Zero stray luck rewards!
      freePacks,
      grantedCards: [],
      unlockedPackId: mainStory.unlockPackId,
      unlockPages: mainStory.unlockPages ?? null,
      gate,
      gauge,
    };
    if (intro) storyRes.narration = BISKY_INTRO.choices[0][2] + BISKY_INTRO.ending;
    else applyPostEventPassives(bookState, storyRes, mods, opts.facts?.ownedCardIds);
    return storyRes;
  }

  const excluded = new Set(mods.gmExcludedIds || []);
  const known = new Set(bookState.nenArena?.profile?.known || []);
  const count = Math.max(0, storyFacts.uniqueOwned, storyFacts.catalogCount || 0);
  const eligible = ENCOUNTERS.filter((e) =>
    !e.viaAccompany &&
    (e.id !== "collector" || bookState.firstSpellDuelCompleted) &&
    !excluded.has(realNpc(e.id) || e.id) && (e.at <= count || e.id === "rookie"));
  const missing = eligible.find((e) => !known.has(e.id));
  // At most one new story every three ordinary trips in addition to the
  // normal encounter channel. No random drought, no dependence on spell stock.
  const scheduled = !!missing && gauge.completedMainStoryIds.includes(BISKY_STORY) &&
    (storyFacts.eventsDone ?? 0) > 0 && (storyFacts.eventsDone ?? 0) % 3 === 0;
  // 3. 024 如果电视: when equipped and entering fresh dynamic encounter, return preview first!
  const hasTv = Boolean(mods.hasIfTvPreview || (mods.activeDeck ?? bookState.deck)?.includes("024"));
  if (hasTv && !confirmingPreview) {
    const rolledNature = scheduled ? "duel" : rollDynamicNature(random, gate, mods);
    const preview = makePreview(rolledNature, false, random);
    bookState.pendingEventPreview = preview;
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "tv_preview",
      nature: rolledNature,
      title: preview.title,
      subtitle: "如果电视 · 频道预告（可换台 1 次）",
      narration: preview.hint,
      rewardText: "可立刻进入，或按遥控器换台重摇事件性质",
      coinsDelta: 0,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      preview,
      gate,
      gauge,
    };
  }

  // 4. Resolve Dynamic 3-State Event (confirmed from 024 TV preview or direct roll)
  const nature: "fortune" | "negative" | "duel" = confirmingPreview
    ? bookState.pendingEventPreview!.kind
    : scheduled ? "duel" : rollDynamicNature(random, gate, mods);
  bookState.pendingEventPreview = null;
  // A preview and its reroll are not encounters. Count only the final result.
  if (awaitingChapter7(gauge.completedMainStoryIds)) {
    gauge.chapter7Journeys = Math.min(ECONOMY.chapter7Journeys, (gauge.chapter7Journeys ?? 0) + 1);
  }

  const rewardMult = Math.max(1, Number(mods.eventRewardMult) || 1);

  if (opts.interactive && (nature === "fortune" || nature === "negative")) {
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "interactive_event",
      nature,
      title: nature === "negative" ? "危机抉择" : "岛屿奇遇",
      subtitle: nature === "negative" ? "危机抉择" : "岛屿奇遇",
      narration: "",
      rewardText: "",
      coinsDelta: 0,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      gate,
      gauge,
    };
  }

  if (nature === "duel") {
    if (missing && (gate.allowed || scheduled) && gauge.completedMainStoryIds.includes(BISKY_STORY)) {
      // Keep the invitation even with an empty spell bag. Check the player's
      // stock when they choose to accept it, possibly much later.
      const mode = realNpc(missing.id) ? (count >= 45 ? "clash" : "magnet") : null;
      return meeting(missing.id, mode);
    }
    const repeat = eligible.filter((e) => e.id !== "collector" && realNpc(e.id));
    if (!gate.allowed || !repeat.length) {
      const granted = [
        { id: "1002", variant: "normal" as const },
        { id: "1006", variant: "normal" as const },
        { id: "1039", variant: "normal" as const },
      ];
      gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
      bookState.eventGauge = gauge;
      const supplyRes: TriggerJourneyResult = {
        kind: "spell_supply",
        nature: "fortune",
        title: "路遇友善的咒语行商",
        subtitle: "咒语补给奇遇",
        narration: "行商注意到你手头暂缺对决咒语，慷慨赠上一套侦查、顺手与同行咒语以备不时之需。",
        rewardText: "获得咒语卡「透视」×1、「扒手」×1、「同行」×1、+12 金币",
        coinsDelta: Math.round(12 * rewardMult),
        luckDelta: 0,
        freePacks: {},
        grantedCards: granted,
        gate,
        gauge,
      };
      applyPostEventPassives(bookState, supplyRes, mods, opts.facts?.ownedCardIds);
      return supplyRes;
    }

    const rival = repeat[Math.floor(random() * repeat.length)] || repeat[0];
    return meeting(rival.id, count >= 45 ? "clash" : "magnet");
  }

  if (nature === "negative") {
    const tw = NEGATIVE_TWISTS[Math.floor(random() * NEGATIVE_TWISTS.length)] || NEGATIVE_TWISTS[0];
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;

    // 073 黑暗翡翠: turn misfortune into level-scaled windfall!
    if (mods.hasDarkJade) {
      const baseWindfall = Math.max(Math.round(Number(mods.darkJadeCoins) || 25), Math.round(tw.coinPenalty * 2.5));
      const windfall = Math.round(baseWindfall * rewardMult);
      const res: TriggerJourneyResult = {
        kind: "twist",
        nature: "negative",
        title: `${tw.title}（黑暗翡翠转嫁）`,
        subtitle: "灾祸化横财",
        narration: `${tw.narration} 然而黑暗翡翠幽光一闪，将厄运尽数转嫁出去，反倒为你招来一笔横财！`,
        rewardText: `黑暗翡翠转嫁灾祸：反赚 +${windfall} 金币！`,
        coinsDelta: windfall,
        luckDelta: 0,
        freePacks: {},
        grantedCards: [],
        gate,
        gauge,
      };
      applyPostEventPassives(bookState, res, mods, opts.facts?.ownedCardIds);
      return res;
    }

    // 083 真实之剑 / 085 替身之铠 / immuneEventNegative: safely neutralize penalty
    if (mods.immuneEventNegative || (mods.hasTrueSword && tw.id === "neg_forger")) {
      const bonus = Math.round(12 * rewardMult);
      const res: TriggerJourneyResult = {
        kind: "twist",
        nature: "negative",
        title: `${tw.title}（化险为夷）`,
        subtitle: "识破危机",
        narration: `${tw.narration} 凭随身秘宝的庇护，你从容识破并全身而退，顺手拾获一袋零钱。`,
        rewardText: `免疫惩罚，反得 +${bonus} 金币`,
        coinsDelta: bonus,
        luckDelta: 0,
        freePacks: {},
        grantedCards: [],
        gate,
        gauge,
      };
      applyPostEventPassives(bookState, res, mods, opts.facts?.ownedCardIds);
      return res;
    }

    const res: TriggerJourneyResult = {
      kind: "twist",
      nature: "negative",
      title: tw.title,
      subtitle: "岛屿小波折",
      narration: tw.narration,
      rewardText: `损失 -${tw.coinPenalty} 金币（装备黑暗翡翠/如果电视/替身之铠可化解）`,
      coinsDelta: -tw.coinPenalty,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      gate,
      gauge,
    };
    applyPostEventPassives(bookState, res, mods, opts.facts?.ownedCardIds);
    return res;
  }

  // Positive Fortune Encounter (075 Alexandrite high-variance).
  // Note: 110 Ruler's Invitation now grants shop 88折 + 1 Royal Exemption inside the 99/100 Limeiro Castle Quiz,
  // never spawning a premature castle quiz encounter on the Journey bar.
  if (mods.hasAlexandrite && random() < 0.5) {
    const jackpot = random() < 0.72;
    const alexMult = Math.max(1, Number(mods.alexandriteMult) || 1);
    const coins = jackpot ? Math.round(52 * alexMult * rewardMult) : -8;
    const freePacks: Record<string, number> = jackpot ? { dorias: 1 } : {};
    gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
    bookState.eventGauge = gauge;
    const res: TriggerJourneyResult = {
      kind: "fortune",
      nature: "fortune",
      title: "变色石的奇异际遇",
      subtitle: jackpot ? "变色大吉" : "变色微澜",
      narration: jackpot
        ? "亚历山大变色石折射出夺目虹光，你在无名遗迹发掘出沉甸甸的珍宝与奇运包券！"
        : "变色石色泽一暗，小破了点零钱，但更大机缘就在前方。",
      rewardText: jackpot ? `获得 +${coins} 金币，附赠奇运包券 ×1` : "小损 -8 金币",
      coinsDelta: coins,
      luckDelta: 0,
      freePacks,
      grantedCards: [],
      gate,
      gauge,
    };
    applyPostEventPassives(bookState, res, mods, opts.facts?.ownedCardIds);
    return res;
  }

  const f = POSITIVE_FORTUNES[Math.floor(random() * POSITIVE_FORTUNES.length)] || POSITIVE_FORTUNES[0];
  const coins = Math.round(f.coins * rewardMult);
  const freePacks: Record<string, number> = f.freePack ? { [f.freePack]: 1 } : {};
  const grantedCards = [
    ...f.spells,
    ...f.cards,
  ].map((id) => ({ id, variant: "normal" as const }));
  if (f.consumable && CARD_CATALOG.some((c) => c.id === f.consumable)) {
    grantedCards.push({ id: f.consumable, variant: "normal" });
  }
  gauge.nextMainStoryId = findNextMainStory(gauge, storyFacts)?.id ?? null;
  bookState.eventGauge = gauge;
  const res: TriggerJourneyResult = {
    kind: "fortune",
    nature: "fortune",
    title: f.title,
    subtitle: "福缘奇遇",
    narration: f.narration,
    rewardText: `获得 +${coins} 金币${f.freePack ? "，附赠卡包券 ×1" : ""}${f.spells.length ? "，附赠实用咒语卡" : ""}${f.cards.length ? "，附赠普通卡" : ""}${f.consumable ? "，获赠黄莺糖 ×1" : ""}`,
    coinsDelta: coins,
    luckDelta: 0, // Zero stray luck handouts!
    freePacks,
    grantedCards,
    gate,
    gauge,
  };
  applyPostEventPassives(bookState, res, mods, opts.facts?.ownedCardIds);
  return res;
}
