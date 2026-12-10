/* ============================================================================
 * GREED ISLAND v2 — Unified Journey Event Progress Gauge & 10 Main Story Chain
 * (Master Construction Plan §五.1 & §五.2)
 *
 * Single pure progress function `advanceEventProgress(state, action, ctx, bookMods)`:
 *   - pack_open:       +16 (1 card) / +22 (2 cards) / +28 (3+ cards)
 *   - widget_interact: +10 (or explicit amount)
 *   - card_level_up:   +15
 *   - egg_hatch:       +30
 *   - move_spell:      immediately fills current node to 100 (1039/1016/1005)
 *   - Up to 2 overflow layers stored (`maxOverflow = 2`).
 *   - Player clicks `<EventProgressBar />` actively to trigger (never interrupts pack opening).
 *
 * Encounter Resolution Priority:
 *   1. First Spell Pack Tutorial Duel (`firstSpellPackOpened && !firstSpellDuelCompleted` && gate allowed)
 *   2. Next qualified Main Story Causal Unlock Event (10-chapter adventure chain)
 *   3. `024 如果电视` locked encounter type (`fortune` / `duel` / `story`)
 *   4. Daily dynamic encounter pool (~80% positive fortune / ~20% playful twist or duel),
 *      strictly enforced by the two-tier 0-spell hard gate!
 * ============================================================================ */

import type { EventGauge, MainStoryEventSpec } from "./types.ts";
import {
  createFirstSpellTutorialDuel,
  evaluateDuelGate,
  type DuelGateCheck,
} from "./duel-engine.ts";

export const EVENT_GAUGE_MAX = 100;
export const EVENT_GAUGE_MAX_OVERFLOW = 2;

export type EventProgressAction =
  | "pack_open"
  | "widget_interact"
  | "card_level_up"
  | "egg_hatch"
  | "move_spell"
  | "custom";

export interface MainStoryFacts {
  uniqueOwned: number;
  paidPacksCount: number;
  bestHarvest?: number;
  ownedCardIds?: Set<string>;
}

interface MainStoryDefinition extends MainStoryEventSpec {
  qualifies: (facts: MainStoryFacts) => boolean;
}

/** 10 Causal Main Story Events weaving pack unlocks & binder expansions into an adventure story. */
export const MAIN_STORY_EVENTS: readonly MainStoryDefinition[] = Object.freeze([
  {
    id: "story_01_masadora_gate",
    order: 1,
    title: "初临玛莎多拉集市",
    subtitle: "旅途第一章 · 魔法商店开张",
    unlockPackId: null,
    triggerDescription: "累计拆封 1 个卡包后触发",
    narration: "走出新手草原，玛莎多拉的热闹灯火映入眼帘。柜台掌柜递来一袋启程盘缠，嘱咐你把奇兽与秘宝放进 Book! 工作台。",
    rewardText: "获得 +25 金币，奇运 +8",
    rewardCoins: 25,
    rewardLuck: 8,
    qualifies: (f) => f.paidPacksCount >= 1 || f.uniqueOwned >= 2,
  },
  {
    id: "story_02_wilds_forest",
    order: 2,
    title: "荒野林间的奇兽足迹",
    subtitle: "旅途第二章 · 解锁生态包",
    unlockPackId: "wilds",
    triggerDescription: "收录满 4 种卡牌触发",
    narration: "沿着溪边湿润的足印前行，你偶遇在灌木间嬉戏的掌上奇兽群。林间向导为你开启了玛莎多拉【生态包】专柜！",
    rewardText: "解锁「生态包」并获赠生态包券 ×1",
    rewardFreePack: "wilds",
    qualifies: (f) => f.uniqueOwned >= 4,
  },
  {
    id: "story_03_spell_shop",
    order: 3,
    title: "玛莎多拉咒语书摊",
    subtitle: "旅途第三章 · 解锁咒语包",
    unlockPackId: "spell",
    triggerDescription: "收录满 6 种卡牌触发",
    narration: "拐角处的老魔导士掀开绒布，亮出闪烁念光的咒语卡匣：「想要在岛上抢占先机，先拆开你的第一包咒语卡吧！」",
    rewardText: "解锁「咒语包」并获赠咒语包券 ×1（首包必含念视+强夺+防壁）",
    rewardFreePack: "spell",
    qualifies: (f) => f.uniqueOwned >= 6,
  },
  {
    id: "story_04_dorias_dice",
    order: 4,
    title: "多利亚斯的奇运酒馆",
    subtitle: "旅途第四章 · 解锁奇运包",
    unlockPackId: "dorias",
    triggerDescription: "收录满 8 种或拥有 013/025 触发",
    narration: "悬赏都市多利亚斯的霓虹亮起，桌上的黑曜石二十面骰叮当作响。掌柜向你开放了汇集命运秘宝的【奇运包】！",
    rewardText: "解锁「奇运包」并获赠奇运包券 ×1",
    rewardFreePack: "dorias",
    qualifies: (f) =>
      f.uniqueOwned >= 8 || Boolean(f.ownedCardIds?.has("013") || f.ownedCardIds?.has("025")),
  },
  {
    id: "story_05_binder_page_4",
    order: 5,
    title: "集卡书的念力共鸣",
    subtitle: "旅途第五章 · Book! 扩页",
    unlockPackId: null,
    unlockPages: 4,
    triggerDescription: "收录满 12 种卡牌触发",
    narration: "随着藏卡日渐丰盈，手中的集卡书发出清脆金鸣，全新的第 4 页出战卡槽在光芒中展开！",
    rewardText: "Book! 扩至 4 页，获赠 +40 金币与奇运 +12",
    rewardCoins: 40,
    rewardLuck: 12,
    qualifies: (f) => f.uniqueOwned >= 12,
  },
  {
    id: "story_06_specified_vault",
    order: 6,
    title: "指定口袋密室线索",
    subtitle: "旅途第六章 · 解锁指定包",
    unlockPackId: "pure_slot",
    triggerDescription: "收录满 14 种卡牌触发",
    narration: "你在旧石碑背面拓下了指定口袋秘宝的分布图。玛莎多拉柜台随之为你解锁了纯净的【指定包】货架！",
    rewardText: "解锁「指定包」并获赠指定包券 ×1",
    rewardFreePack: "pure_slot",
    qualifies: (f) => f.uniqueOwned >= 14,
  },
  {
    id: "story_07_rare_auction",
    order: 7,
    title: "寿富拉比的珍品展",
    subtitle: "旅途第七章 · 解锁稀有包",
    unlockPackId: "rare",
    triggerDescription: "收录满 16 种卡牌触发",
    narration: "海风吹拂港城寿富拉比，你在海滨鉴宝会上赢得席位，受邀踏入只陈列 A/S/SS 珍品的【稀有包】贵宾区！",
    rewardText: "解锁「稀有包」并获赠稀有包券 ×1",
    rewardFreePack: "rare",
    qualifies: (f) => f.uniqueOwned >= 16,
  },
  {
    id: "story_08_binder_page_5",
    order: 8,
    title: "老猎人的编组手记",
    subtitle: "旅途第八章 · Book! 扩至 5 页",
    unlockPackId: null,
    unlockPages: 5,
    triggerDescription: "收录满 30 种卡牌触发",
    narration: "一位资深猎人将自己批注过的编组手记相赠，你的 Book! 顺利拓展至第 5 页，足以容纳更丰富的奇兽组合。",
    rewardText: "Book! 扩至 5 页，获赠 +60 金币",
    rewardCoins: 60,
    qualifies: (f) => f.uniqueOwned >= 30,
  },
  {
    id: "story_09_specified_trio",
    order: 9,
    title: "三连秘契的邀约",
    subtitle: "旅途第九章 · 解锁指定三连",
    unlockPackId: "slot_trio",
    triggerDescription: "累计拆封 15 包触发",
    narration: "商会大掌柜认可了你的收藏家身份，递来印有金封的【指定三连】特许令——一次连开三张纯指定口袋卡！",
    rewardText: "解锁「指定三连」并获赠指定三连券 ×1",
    rewardFreePack: "slot_trio",
    qualifies: (f) => f.paidPacksCount >= 15,
  },
  {
    id: "story_10_full_art_sanctuary",
    order: 10,
    title: "全幅星辉殿堂",
    subtitle: "旅途终章 · 解锁全幅包",
    unlockPackId: "full_art",
    unlockPages: 6,
    triggerDescription: "收录满 25 种卡牌触发",
    narration: "岛屿中央的星辉高塔为你敞开大门，珍稀的全幅异画在穹顶下流光溢彩——【全幅包】正式向你开放！",
    rewardText: "解锁「全幅包」并获赠全幅包券 ×1",
    rewardFreePack: "full_art",
    qualifies: (f) => f.uniqueOwned >= 25,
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
  return {
    current,
    max,
    overflowStored,
    maxOverflow,
    ready: current >= max || overflowStored > 0,
    lockedNextType: locked,
    nextMainStoryId: typeof raw.nextMainStoryId === "string" ? raw.nextMainStoryId : null,
    completedMainStoryIds: Array.isArray(raw.completedMainStoryIds)
      ? Array.from(new Set(raw.completedMainStoryIds.map(String)))
      : [],
    spotlightActive: Boolean(raw.spotlightActive),
  };
}

/** Finds the next qualified, not-yet-completed Main Story Causal Event. */
export function findNextMainStory(
  gauge: EventGauge,
  facts: MainStoryFacts,
): MainStoryDefinition | null {
  const done = new Set(gauge.completedMainStoryIds);
  for (const story of MAIN_STORY_EVENTS) {
    if (done.has(story.id)) continue;
    if (story.qualifies(facts)) return story;
  }
  return null;
}

/**
 * Unified pure progression function (Master Construction Plan §五.1).
 * Advances `eventGauge.current` with up to 2 overflow layers stored.
 */
export function advanceEventProgress(
  bookState: { eventGauge?: Partial<EventGauge> | null },
  action: EventProgressAction,
  ctx: { cardsCount?: number; amount?: number; facts?: MainStoryFacts } = {},
  bookMods: { eventProgressMult?: number } = {},
): { gauge: EventGauge; delta: number; becameReady: boolean } {
  const gauge = normalizeEventGauge(bookState.eventGauge);
  const wasReady = gauge.ready;
  const mult = Math.max(0.5, Number(bookMods.eventProgressMult) || 1);

  let rawGain = 0;
  switch (action) {
    case "pack_open": {
      const n = Math.max(1, Math.floor(Number(ctx.cardsCount) || 1));
      const base = n >= 3 ? 28 : n === 2 ? 22 : 16;
      rawGain = Math.round(base * mult);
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
    case "move_spell":
      // Moving spells (同行/漂流/磁力) immediately fill the current node!
      rawGain = Math.max(gauge.max - gauge.current, gauge.current >= gauge.max ? gauge.max : gauge.max - gauge.current);
      break;
    case "custom":
      rawGain = Math.round(Math.max(0, Number(ctx.amount) || 0) * mult);
      break;
  }

  let pool = gauge.current + rawGain;
  let overflow = gauge.overflowStored;
  while (pool >= gauge.max && overflow < gauge.maxOverflow) {
    if (pool === gauge.max && overflow === 0) {
      // Exact fill sits cleanly at current = max (1 ready trigger)
      break;
    }
    pool -= gauge.max;
    overflow += 1;
  }
  if (pool > gauge.max) pool = gauge.max;
  if (overflow > gauge.maxOverflow) overflow = gauge.maxOverflow;

  gauge.current = pool;
  gauge.overflowStored = overflow;
  gauge.ready = gauge.current >= gauge.max || gauge.overflowStored > 0;
  if (ctx.facts) {
    gauge.nextMainStoryId = findNextMainStory(gauge, ctx.facts)?.id ?? null;
  }

  bookState.eventGauge = gauge;
  return {
    gauge,
    delta: rawGain,
    becameReady: !wasReady && gauge.ready,
  };
}

/** Instantly charges the event gauge to 100% and activates spotlight (e.g. after first Spell Pack). */
export function primeEventSpotlight(bookState: { eventGauge?: Partial<EventGauge> | null }): EventGauge {
  const gauge = normalizeEventGauge(bookState.eventGauge);
  gauge.current = gauge.max;
  gauge.ready = true;
  gauge.spotlightActive = true;
  bookState.eventGauge = gauge;
  return gauge;
}

const POSITIVE_FORTUNES = Object.freeze([
  { id: "fort_merchant", title: "玛莎多拉流动货郎", narration: "路边热心的货郎见你是认真集卡的猎人，慷慨送上零钱与祝福。", coins: 24, luck: 8, freePack: null as string | null, spells: [] as string[] },
  { id: "fort_spring", title: "林间奇运清泉", narration: "捧起林间闪着微光的泉水洗去疲惫，存折里的奇运刻度随之攀升。", coins: 12, luck: 18, freePack: null as string | null, spells: [] as string[] },
  { id: "fort_courier", title: "迷路的商会信使", narration: "你替商会信使指明了前往寿富拉比的近路，他递来一张卡包赠券致谢。", coins: 10, luck: 5, freePack: "adventure", spells: [] as string[] },
  { id: "fort_shrine", title: "旧岛祈愿碑", narration: "在刻满古老念文的石碑前停驻片刻，温和念光落入你的 Book! 书页。", coins: 18, luck: 14, freePack: null as string | null, spells: [] as string[] },
  { id: "fort_spell_chest", title: "遗落的咒语皮囊", narration: "你在溪滩礁石缝中捡到一只无主皮囊，里面完好收着两张实用咒语卡！", coins: 8, luck: 6, freePack: null as string | null, spells: ["1002", "1003"] },
]);

const PLAYFUL_TWISTS = Object.freeze([
  { id: "twist_monkey", title: "爱恶作剧的山猴", narration: "调皮的小猴抢走了你的地图又丢回一袋松果，折腾半晌反而捡到几枚金币。", coins: 14, luck: 10, freePack: null as string | null },
  { id: "twist_fog", title: "迷雾森林的岔路", narration: "虽然在林中绕了半圈多走了几步，却意外拾获前人留下的奇运护符。", coins: 10, luck: 16, freePack: null as string | null },
]);

export interface TriggerJourneyResult {
  kind: "tutorial_duel" | "main_story" | "fortune" | "spell_supply" | "twist" | "duel";
  title: string;
  subtitle?: string;
  narration: string;
  rewardText: string;
  coinsDelta: number;
  luckDelta: number;
  freePacks: Record<string, number>;
  grantedCards: Array<{ id: string; variant: "normal" }>;
  unlockedPackId?: string | null;
  storyId?: string | null;
  battle?: ReturnType<typeof createFirstSpellTutorialDuel> | null;
  gate: DuelGateCheck;
  gauge: EventGauge;
}

/**
 * Consumes 1 full EventGauge trigger when the player actively clicks `<EventProgressBar />`.
 */
export function triggerJourneyEvent(
  bookState: {
    eventGauge?: Partial<EventGauge> | null;
    firstSpellPackOpened?: boolean;
    firstSpellDuelCompleted?: boolean;
    unlockedPacks?: string[];
    freePacks?: Record<string, number>;
    adventure?: { battle?: unknown; event?: unknown };
  },
  opts: {
    facts: MainStoryFacts;
    collection?: Record<string, number> | null;
    spellsUsed?: Record<string, number> | null;
    now?: number;
    random?: () => number;
  },
): TriggerJourneyResult {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const random = typeof opts.random === "function" ? opts.random : Math.random;
  const gauge = normalizeEventGauge(bookState.eventGauge);

  if (!gauge.ready) {
    throw Object.assign(new Error("旅途事件进度条尚未蓄满。"), { code: "EVENT_GAUGE_NOT_READY", status: 409 });
  }

  // Consume 1 full trigger layer (preserving overflow cleanly)
  if (gauge.overflowStored > 0) {
    gauge.overflowStored -= 1;
  } else {
    gauge.current = 0;
  }
  gauge.spotlightActive = false;
  const lockedType = gauge.lockedNextType;
  gauge.lockedNextType = null;
  gauge.ready = gauge.current >= gauge.max || gauge.overflowStored > 0;

  const gate = evaluateDuelGate({
    firstSpellPackOpened: bookState.firstSpellPackOpened,
    collection: opts.collection,
    spellsUsed: opts.spellsUsed,
  });

  // 1. Scripted First Spell Pack Tutorial Duel (highest priority once unlocked & has spells!)
  if (bookState.firstSpellPackOpened && !bookState.firstSpellDuelCompleted && gate.allowed) {
    const battle = createFirstSpellTutorialDuel({
      ownedCardIds: opts.facts.ownedCardIds,
      now,
    });
    bookState.firstSpellDuelCompleted = true;
    if (!bookState.adventure || typeof bookState.adventure !== "object") bookState.adventure = {};
    bookState.adventure.battle = battle;
    gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "tutorial_duel",
      title: battle.npcName,
      subtitle: "首场咒语教学交锋",
      narration: battle.log[0]?.text || "河滩上的傲慢集卡客挡住了去路！",
      rewardText: "先用「念视」看穿底牌，再用「强夺」偷走未收录 A 级奇兽伙伴！",
      coinsDelta: 0,
      luckDelta: 0,
      freePacks: {},
      grantedCards: [],
      battle,
      gate,
      gauge,
    };
  }

  // 2. Main Story Causal Unlock Events (priority unless TV explicitly locked fortune/duel)
  const mainStory = lockedType === "fortune" || lockedType === "duel" ? null : findNextMainStory(gauge, opts.facts);
  if (mainStory) {
    gauge.completedMainStoryIds = [...gauge.completedMainStoryIds, mainStory.id];
    const freePacks: Record<string, number> = {};
    if (mainStory.unlockPackId) {
      if (!Array.isArray(bookState.unlockedPacks)) bookState.unlockedPacks = ["relic", "adventure"];
      if (!bookState.unlockedPacks.includes(mainStory.unlockPackId)) {
        bookState.unlockedPacks.push(mainStory.unlockPackId);
      }
    }
    if (mainStory.rewardFreePack) {
      freePacks[mainStory.rewardFreePack] = 1;
    }
    gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "main_story",
      storyId: mainStory.id,
      title: mainStory.title,
      subtitle: mainStory.subtitle,
      narration: mainStory.narration,
      rewardText: mainStory.rewardText,
      coinsDelta: mainStory.rewardCoins || 0,
      luckDelta: mainStory.rewardLuck || 0,
      freePacks,
      grantedCards: [],
      unlockedPackId: mainStory.unlockPackId,
      gate,
      gauge,
    };
  }

  // 3. Dynamic 80/20 pool (respecting TV lock & two-tier 0-spell hard gate!)
  const roll = random();
  const wantsDuel = lockedType === "duel" || (lockedType === null && roll >= 0.88);
  const wantsTwist = lockedType === null && roll >= 0.8 && roll < 0.88;

  if (wantsDuel) {
    if (!gate.allowed) {
      // Two-tier 0-spell gate: NEVER start a battle! Convert into a helpful spell supply encounter (Tier 2) or fortune (Tier 1)
      if (gate.tierBlocked === 2) {
        const granted = [
          { id: "1002", variant: "normal" as const },
          { id: "1003", variant: "normal" as const },
        ];
        gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
        bookState.eventGauge = gauge;
        return {
          kind: "spell_supply",
          title: "路遇友善的咒语行商",
          subtitle: "咒语补给奇遇",
          narration: "行商注意到你手头暂缺对决咒语，贴心赠上两张基础防御与侦查咒语以备不时之需。",
          rewardText: "获得咒语卡「透视」×1、「防壁」×1",
          coinsDelta: 10,
          luckDelta: 6,
          freePacks: {},
          grantedCards: granted,
          gate,
          gauge,
        };
      }
    } else {
      // Gate passed: start a live hunter duel!
      const battle = createFirstSpellTutorialDuel({
        ownedCardIds: opts.facts.ownedCardIds,
        now,
      });
      battle.tutorial = false;
      battle.npcId = "wandering_hunter";
      battle.npcName = "荒野巡游的集卡猎人";
      battle.npcTitle = "正在清点口袋的对手";
      battle.tier = 2;
      battle.npc.resolve = 5;
      battle.npc.maxResolve = 5;
      battle.log = [{ who: "npc", text: "荒野巡游的集卡猎人迎面走来，主动亮出了对决架势！" }];
      if (!bookState.adventure || typeof bookState.adventure !== "object") bookState.adventure = {};
      bookState.adventure.battle = battle;
      gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
      bookState.eventGauge = gauge;
      return {
        kind: "duel",
        title: battle.npcName,
        subtitle: "猎人交锋",
        narration: battle.log[0].text,
        rewardText: "使用手头对决咒语抢夺对手口袋中的珍稀卡牌！",
        coinsDelta: 0,
        luckDelta: 0,
        freePacks: {},
        grantedCards: [],
        battle,
        gate,
        gauge,
      };
    }
  }

  if (wantsTwist) {
    const tw = PLAYFUL_TWISTS[Math.floor(random() * PLAYFUL_TWISTS.length)] || PLAYFUL_TWISTS[0];
    gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
    bookState.eventGauge = gauge;
    return {
      kind: "twist",
      title: tw.title,
      subtitle: "岛屿小插曲",
      narration: tw.narration,
      rewardText: `获得 +${tw.coins} 金币，奇运 +${tw.luck}`,
      coinsDelta: tw.coins,
      luckDelta: tw.luck,
      freePacks: {},
      grantedCards: [],
      gate,
      gauge,
    };
  }

  // Default 80% positive fortune encounter
  const f = POSITIVE_FORTUNES[Math.floor(random() * POSITIVE_FORTUNES.length)] || POSITIVE_FORTUNES[0];
  const freePacks: Record<string, number> = f.freePack ? { [f.freePack]: 1 } : {};
  const grantedCards = f.spells.map((id) => ({ id, variant: "normal" as const }));
  gauge.nextMainStoryId = findNextMainStory(gauge, opts.facts)?.id ?? null;
  bookState.eventGauge = gauge;
  return {
    kind: "fortune",
    title: f.title,
    subtitle: "福缘奇遇",
    narration: f.narration,
    rewardText: `获得 +${f.coins} 金币，奇运 +${f.luck}${f.freePack ? "，附赠卡包券 ×1" : ""}${grantedCards.length ? "，附赠实用咒语卡" : ""}`,
    coinsDelta: f.coins,
    luckDelta: f.luck,
    freePacks,
    grantedCards,
    gate,
    gauge,
  };
}
