/* ============================================================================
 * GREED ISLAND v2 — Scripted Early-Game Onboarding Engine & Card Role Clarity
 *
 * Pure domain module (zero React/DOM imports; Local / Node / D1 isomorphic).
 *
 * Curated Opening Arc (0-coin start, 2-pack launch -> Event #1 trial w/ retry):
 *   0. First Arrival (0 coins) -> 伊妲 introduces the 3-step loop
 *   1. Starter Pack (free)     -> 022 脱拉A梦 [A · slot · blank, no sub-affix]
 *   2. Place 022 & Claim       -> primed 1/3 ready (+16 coins, gauge 15/45)
 *   3. Paid Pack #1 (-10)      -> 607 万金礼券 [H · item] instant +15 coins!
 *                                 (wallet 21, gauge 30/45)
 *   4. Paid Pack #2 (-10)      -> 051 掌上飞龙 [S · slot] S-rank reveal burst!
 *                                 (wallet 11, gauge 45/45 READY immediately!)
 *   5. Event #1 (Interactive)  -> 《林间遇马 · 泡泡马的气球试炼》:
 *                                 Play the live White/Red Balloon Inflation
 *                                 trial -> stop before pop to scatter coins &
 *                                 capture 585 泡泡马 [C · blank]; if popped,
 *                                 spend 3 coins to retry right inside the event!
 *   6. Place 585 & Play        -> Place 585 into Book! #2 -> inflate on
 *                                 workbench (+15 gauge -> 15/30)
 *   7. Place 051 & Combo       -> Place S-rank 051 into Book! #3 (3/3 full!)
 *                                 -> trigger 051 Dragon Breath: refreshes 585
 *                                 AND tempers it into a durable Red Bubble!
 *                                 (+15 gauge -> 30/30 READY for Event #2!)
 *   8. Event #2 (Choice)       -> 《林间的星光刻铭台》: pick 1 of 3 affixes
 *                                 (增幅/扩容/旅运 A) + pick target card
 *                                 (022 / 585 / 051) -> Step 2: spend 10 coins
 *                                 to fuse A -> S, OR take +20 coins!
 *   9. Paid Pack #3 (-10)      -> 673 绿球藻 [D · item · 0 page!] fits into full
 *                                 3/3 deck as a free 4th card -> graduation!
 *  10. Paid Packs #4-#8        -> Newcomer-friendly gentle pool + 1 full-art highlight
 * ============================================================================ */

import { getCatalogCard } from "./cards-catalog.ts";

export type OnboardingStage =
  | "open_starter"
  | "place_022"
  | "harvest_022"
  | "pack1_voucher"
  | "pack2_dragon"
  | "event1_bubble"
  | "place_bubble"
  | "play_bubble"
  | "place_dragon"
  | "combo_refresh"
  | "event2_affix"
  | "pack3_marimo"
  | "place_marimo"
  | "done";

export const ONBOARDING_STAGES: readonly OnboardingStage[] = Object.freeze([
  "open_starter",
  "place_022",
  "harvest_022",
  "pack1_voucher",
  "pack2_dragon",
  "event1_bubble",
  "place_bubble",
  "play_bubble",
  "place_dragon",
  "combo_refresh",
  "event2_affix",
  "pack3_marimo",
  "place_marimo",
  "done",
]);

export const ONBOARDING_STAGE_SET: ReadonlySet<string> = new Set(ONBOARDING_STAGES);

/** Short journey threshold for Encounter #1: Claim 022 (+15) + Pack #1 (+15) + Pack #2 (+15) = 45. */
export const ONBOARDING_EVENT1_MAX = 45;

/** Short journey threshold for Encounter #2: Play 585 (+15) + Trigger 051 (+15) = 30. */
export const ONBOARDING_EVENT2_MAX = 30;

/** Back-compat alias for the initial onboarding journey threshold. */
export const ONBOARDING_FIRST_JOURNEY_MAX = ONBOARDING_EVENT1_MAX;

/** Retry fee when popping a balloon during Event #1 (falls back to free if wallet < 3). */
export const ONBOARDING_BUBBLE_RETRY_COST = 3;

/** Event ID for Encounter #1: playable Bubble Horse balloon-inflation trial that awards 585. */
export const ONBOARDING_BUBBLE_EVENT_ID = "onboarding_bubble_horse";

/** Event ID for Encounter #2: bespoke 2-step affix & A->S synthesis shrine. */
export const ONBOARDING_AFFIX_EVENT_ID = "onboarding_affix_shrine";

export interface ScriptedPackSpec {
  readonly index: number;
  readonly cardId: string;
  readonly variant: "normal" | "alt";
  readonly skipSubAffix: boolean;
}

/** Fixed first 3 paid basic packs (585 is won directly from Event #1!). */
export const SCRIPTED_BASIC_PACKS: readonly ScriptedPackSpec[] = Object.freeze([
  Object.freeze({ index: 0, cardId: "607", variant: "normal", skipSubAffix: true }),
  Object.freeze({ index: 1, cardId: "051", variant: "normal", skipSubAffix: false }),
  Object.freeze({ index: 2, cardId: "673", variant: "normal", skipSubAffix: false }),
]);

/**
 * Paid packs #4-#8 draw from this gentle newcomer pool: intuitive economy,
 * discount, creature, and early aura cards—shielding new players from 24h
 * sanctuaries, duel-only cards, affix reforgers, and plain filler.
 */
export const GENTLE_ONBOARDING_POOL_IDS: ReadonlySet<string> = new Set([
  "022", "585", "673", "607", "051",
  "266", "263", "100", "030",
  "048", "049", "050", "052", "056", "063", "069",
  "006", "009", "027", "060",
  "7018", "unnumbered-antique-clock",
]);

export interface OnboardingTutorialState {
  step?: string;
  stage?: OnboardingStage | string;
  scriptedPacksOpened?: number;
  bubbleEventDone?: boolean;
  affixEventDone?: boolean;
  bubblePlayed?: boolean;
  comboRefreshed?: boolean;
}

export interface OnboardingBookLike {
  deck?: string[];
  tutorial?: OnboardingTutorialState | null;
  stats?: {
    eventsDone?: number;
    widgetActions?: number;
    harvests?: number;
  } | null;
  v5Affixes?: Record<string, { unlocked?: unknown[]; equipped?: unknown[] }> | null;
  eventGauge?: {
    current?: number;
    max?: number;
    ready?: boolean;
    completedMainStoryIds?: string[];
  } | null;
  unlockedPacks?: string[];
}

export interface OnboardingResolveCtx {
  ownedCardIds?: ReadonlySet<string> | string[];
  paidPacksCount?: number;
}

function ownedSetOf(raw?: ReadonlySet<string> | string[]): ReadonlySet<string> {
  if (!raw) return new Set();
  return raw instanceof Set ? raw : new Set(Array.from(raw, String));
}

function int(v: unknown, fallback = 0): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}

/** True only while the player is inside the guided opening arc (never true for veteran saves). */
export function isOnboardingActive(bookState: OnboardingBookLike | null | undefined): boolean {
  const tut = bookState?.tutorial;
  if (!tut || typeof tut !== "object") return false;
  if (typeof tut.stage === "string" && ONBOARDING_STAGE_SET.has(tut.stage)) {
    return tut.stage !== "done";
  }
  return tut.step === "open" || tut.step === "place" || tut.step === "harvest";
}

/**
 * Returns which scripted onboarding encounter is currently waiting on the short
 * 30-point journey gauge: "bubble" (Event #1) | "affix" (Event #2) | null.
 */
export function pendingOnboardingJourneyKind(
  bookState: OnboardingBookLike | null | undefined,
): "bubble" | "affix" | null {
  if (!isOnboardingActive(bookState)) return null;
  const tut = bookState?.tutorial;
  if (!tut) return null;
  const eventsDone = int(bookState?.stats?.eventsDone);
  const stage = typeof tut.stage === "string" ? tut.stage : null;

  if (!tut.bubbleEventDone && eventsDone === 0) {
    if (stage) {
      if (["harvest_022", "pack1_voucher", "pack2_dragon", "event1_bubble"].includes(stage)) return "bubble";
    } else if (tut.step === "harvest") {
      return "bubble";
    }
  }
  if (!tut.affixEventDone && eventsDone <= 1) {
    if (stage && ["place_bubble", "play_bubble", "place_dragon", "combo_refresh", "event2_affix"].includes(stage)) {
      return "affix";
    }
  }
  return null;
}

/** True while waiting for either of the two short-route onboarding encounters (45-pt then 30-pt). */
export function isOnboardingFirstJourney(bookState: OnboardingBookLike | null | undefined): boolean {
  return pendingOnboardingJourneyKind(bookState) !== null;
}

/**
 * Pure, self-healing onboarding stage resolver.
 * Never locks a player who acts slightly out of order.
 */
export function resolveOnboardingStage(
  bookState: OnboardingBookLike | null | undefined,
  ctx: OnboardingResolveCtx = {},
): OnboardingStage {
  const tut = bookState?.tutorial;
  if (!tut || typeof tut !== "object") return "done";
  if (tut.stage === "done") return "done";
  // Legacy saves without `stage` that already finished v4 tutorial stay done.
  if (!tut.stage && tut.step === "done") return "done";

  const owned = ownedSetOf(ctx.ownedCardIds);
  const deck = new Set((Array.isArray(bookState?.deck) ? bookState.deck : []).map(String));
  const scriptedOpened = Math.max(int(tut.scriptedPacksOpened), int(ctx.paidPacksCount));
  const eventsDone = int(bookState?.stats?.eventsDone);
  const widgetActions = Math.max(int(bookState?.stats?.widgetActions), int(bookState?.stats?.harvests));

  // If the player has already progressed far past the opening arc, graduate cleanly.
  if (scriptedOpened >= 5 || eventsDone >= 3) return "done";

  if (!owned.has("022") && tut.step === "open") return "open_starter";
  if (!deck.has("022") && tut.step === "place") return "place_022";
  if (tut.step === "harvest" && widgetActions === 0) return "harvest_022";

  // Beat 2: Pack #1 -> 607 万金礼券 (+15 coins cash burst -> 21 coins, gauge 30/45)
  if (scriptedOpened < 1 && !owned.has("607")) return "pack1_voucher";

  // Beat 3: Pack #2 -> S-rank 051 掌上飞龙! (-10 -> 11 coins, gauge 45/45 READY!)
  if (scriptedOpened < 2 && !owned.has("051")) return "pack2_dragon";

  // Beat 4: Event #1 -> Interactive Bubble Horse Balloon Trial -> awards 585 泡泡马!
  if (!tut.bubbleEventDone && !owned.has("585") && eventsDone === 0) {
    return "event1_bubble";
  }

  // Beat 5: Place earned 585 泡泡马 into Book! #2 & play it once on workbench (+15 gauge -> 15/30)
  if (owned.has("585") && !deck.has("585") && !tut.bubblePlayed && !tut.affixEventDone) {
    return "place_bubble";
  }
  if (deck.has("585") && !tut.bubblePlayed && !tut.affixEventDone) {
    return "play_bubble";
  }

  // Beat 6: Place S-rank 051 into Book! #3 & trigger Dragon-Breath refresh -> Red Bubble! (+15 gauge -> 30/30 READY!)
  if (owned.has("051") && !deck.has("051") && !tut.comboRefreshed) return "place_dragon";
  if (deck.has("051") && !tut.comboRefreshed) return "combo_refresh";

  // Beat 7: Event #2 -> 《林间的星光刻铭台》 (Sub-affix + A->S synthesis with 022/585/051 all in Book!)
  if (!tut.affixEventDone && eventsDone < 2) {
    return "event2_affix";
  }

  // Beat 8: Pack #3 -> 0-page 673 绿球藻 fits right into full 3/3 deck!
  if (scriptedOpened < 3 && !owned.has("673")) return "pack3_marimo";
  if (owned.has("673") && !deck.has("673")) return "place_marimo";

  return "done";
}

/**
 * Returns a scripted draw override for basic packs during the opening arc,
 * or gentle-pool constraints for packs #4-#8.
 */
export function resolveOnboardingPackOverride(
  bookState: OnboardingBookLike | null | undefined,
  packId: string,
  ctx: {
    paidPacksCount?: number;
    catalogById?: ReadonlyMap<string, { id: string }>;
    alts?: ReadonlySet<string>;
    isFreeVoucher?: boolean;
  } = {},
): {
  scriptedDraw?: { id: string; variant: "normal" | "alt"; skipSubAffix: boolean } | null;
  gentlePoolIds?: ReadonlySet<string> | null;
  forceAltForHighlight?: boolean;
} {
  if (packId !== "relic") return {};
  const tut = bookState?.tutorial;
  if (!tut || typeof tut !== "object") return {};

  const paidIdx = Math.max(int(tut.scriptedPacksOpened), int(ctx.paidPacksCount));

  // Fixed first 3 paid basic packs while onboarding is active
  if (isOnboardingActive(bookState) && !ctx.isFreeVoucher && paidIdx < SCRIPTED_BASIC_PACKS.length) {
    const spec = SCRIPTED_BASIC_PACKS[paidIdx];
    if (spec && (!ctx.catalogById || ctx.catalogById.has(spec.cardId))) {
      return {
        scriptedDraw: {
          id: spec.cardId,
          variant: spec.variant,
          skipSubAffix: spec.skipSubAffix,
        },
      };
    }
  }

  // Gentle pool for packs #4-#8 (protects brand-new players right after onboarding graduation
  // without needing extra serialized fields on completed saves).
  const isNewcomerPostArc =
    !ctx.isFreeVoucher &&
    paidIdx >= SCRIPTED_BASIC_PACKS.length &&
    paidIdx < 8 &&
    int(bookState?.stats?.eventsDone) >= 2 &&
    (bookState?.unlockedPacks?.length ?? 1) <= 2;
  if (isNewcomerPostArc) {
    const hasAnyAlt = (ctx.alts?.size || 0) > 0;
    return {
      gentlePoolIds: GENTLE_ONBOARDING_POOL_IDS,
      forceAltForHighlight: !hasAnyAlt && paidIdx === 6,
    };
  }

  return {};
}

export interface AttendantGuidanceView {
  stage: OnboardingStage;
  stepNum: number;
  totalSteps: number;
  speaker: string;
  badge: string;
  line: string;
  actionHint: string;
  targetPage: "shop" | "book";
  focusAnchor: "starter" | "book_card" | "workbench_card" | "pack_counter" | "journey_bar" | "none";
  targetCardId: string | null;
  ctaLabel: string;
}

/** Concise, zero-emoji, zero-slang guidance lines for Attendant Eeta (接待员·伊妲). */
export function getAttendantGuidance(
  stage: OnboardingStage,
  opts: { coins?: number } = {},
): AttendantGuidanceView | null {
  const coins = Math.max(0, int(opts.coins));
  switch (stage) {
    case "open_starter":
      return {
        stage, stepNum: 1, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 1/9",
        line: "身上现在是 0 金币——先拆开免费初遇卡包，领取你的第一张伙伴卡！",
        actionHint: "点击撕开免费初遇卡包", targetPage: "shop", focusAnchor: "starter", targetCardId: "022", ctaLabel: "打开初遇包",
      };
    case "place_022":
      return {
        stage, stepNum: 1, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 1/9",
        line: "022 脱拉A梦能定时攒金币，但放在图鉴里不会干活，快把它放进 Book! 第 1 格！",
        actionHint: "打开 Book! 放入 022 脱拉A梦", targetPage: "book", focusAnchor: "book_card", targetCardId: "022", ctaLabel: "放入 Book!",
      };
    case "harvest_022":
      return {
        stage, stepNum: 2, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 2/9",
        line: "上岗成功！脱拉A梦已经为你攒好第一份启动金，点工作台【领取】装进钱包！",
        actionHint: "在商店工作台点击 022【领取】", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "022", ctaLabel: "去领第一桶金",
      };
    case "pack1_voucher":
      return {
        stage, stepNum: 3, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 3/9",
        line: coins >= 10
          ? "第一桶金到手！现在够买 10 金币的基础包了，去拆开第 1 包推进热气球！"
          : "攒够 10 金币就能买基础包，在工作台领一次脱拉A梦即可出发。",
        actionHint: "购买并撕开第 1 包基础包（10 金币）", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去拆第 1 包",
      };
    case "pack2_dragon":
      return {
        stage, stepNum: 4, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 4/9",
        line: "万金礼券当场兑付 +15 金币！趁热再拆第 2 包基础包，顶部热气球就能冲满 45/45 触发奇遇啦！",
        actionHint: "购买并撕开第 2 包基础包冲满旅途", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去拆第 2 包",
      };
    case "event1_bubble":
      return {
        stage, stepNum: 5, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 5/9",
        line: "竟然爆出 S 级 051 掌上飞龙，热气球也冲满 45/45 了！点【出发】挑战野生泡泡马——稳住松手就能撒金并收服它！",
        actionHint: "点击顶部旅途条【出发】体验气球试炼", targetPage: "shop", focusAnchor: "journey_bar", targetCardId: null, ctaLabel: "出发遇泡泡马",
      };
    case "place_bubble":
      return {
        stage, stepNum: 6, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 6/9",
        line: "太厉害了，你成功收服了 585 泡泡马！快放进 Book! 第 2 格，以后随时能在商店吹气球撒金币！",
        actionHint: "打开 Book! 放入 585 泡泡马", targetPage: "book", focusAnchor: "book_card", targetCardId: "585", ctaLabel: "放入 Book!",
      };
    case "play_bubble":
      return {
        stage, stepNum: 6, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 6/9",
        line: "泡泡马已入驻工作台！点它再吹一次红白念泡——趁爆裂前松手撒金币（静置 2 分钟还会蓄成更耐久的红泡）！",
        actionHint: "点击工作台 585 吹念泡撒金币", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "585", ctaLabel: "去吹红白念泡",
      };
    case "place_dragon":
      return {
        stage, stepNum: 7, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 7/9",
        line: "刚刚开出的 S 卡 051 掌上飞龙还没上场呢！快放进 Book! 第 3 格，看看它怎么和泡泡马打出龙息连招！",
        actionHint: "打开 Book! 放入 051 掌上飞龙", targetPage: "book", focusAnchor: "book_card", targetCardId: "051", ctaLabel: "放入第 3 格",
      };
    case "combo_refresh":
      return {
        stage, stepNum: 7, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 7/9",
        line: "泡泡马还在冷却？点工作台 S 卡 051【刷新冷却】，龙息不仅立刻复活它并淬成红泡，还能把下一趟奇遇冲满！",
        actionHint: "点击 051【刷新冷却】触发龙息红泡连招", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "051", ctaLabel: "发动飞龙连招",
      };
    case "event2_affix":
      return {
        stage, stepNum: 8, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 8/9",
        line: "龙息把泡泡马淬成超耐久红泡，热气球也冲满 30/30 啦！点【出发】前往星光刻铭台，给心仪卡牌铭刻并合成 S 阶副词条！",
        actionHint: "点击顶部旅途条【出发】进入星光刻铭台", targetPage: "shop", focusAnchor: "journey_bar", targetCardId: null, ctaLabel: "出发进刻铭台",
      };
    case "pack3_marimo":
      return {
        stage, stepNum: 9, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 9/9",
        line: "副词条装好、Book! 3 页也已满编！再去拆第 3 包基础包，给你看个 0 页不占槽的惊喜伙伴（别忘了顺手吹掉红泡）！",
        actionHint: "购买并撕开第 3 包基础包", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去拆第 3 包",
      };
    case "place_marimo":
      return {
        stage, stepNum: 9, totalSteps: 9, speaker: "接待员 · 伊妲", badge: "新手指引 9/9",
        line: "就算 Book! 页数紧巴巴，673 绿球藻也只占 0 页！快把它放进第 4 格，4 张卡同场一起干活！",
        actionHint: "打开 Book! 免费塞入 0 页绿球藻", targetPage: "book", focusAnchor: "book_card", targetCardId: "673", ctaLabel: "0 页放进 Book!",
      };
    default:
      return null;
  }
}

export interface CardRoleBadge {
  id: "gold" | "interactive" | "combo" | "zero_page" | "instant" | "aura" | "shop" | "adventure" | "spell" | "collect";
  label: string;
}

const ROLE_ZERO_PAGE = new Set(["673", "030", "035", "080"]);
const ROLE_INSTANT = new Set(["607"]);
const ROLE_INTERACTIVE = new Set(["585", "025", "046", "006", "008"]);
const ROLE_COMBO = new Set(["051", "003", "058", "097", "099"]);
const ROLE_AURA = new Set(["000", "001", "016", "048", "049", "062", "074", "079", "081", "7018", "unnumbered-antique-clock"]);
const ROLE_GOLD = new Set(["022", "009", "020", "052", "053", "056", "069", "076", "078", "089", "093"]);
const ROLE_SHOP = new Set(["004", "005", "012", "013", "014", "015", "017", "018", "027", "029", "031", "036", "050", "054", "059", "060", "072", "077", "098", "102", "110", "266"]);

/** Concise 2-3 char role badge for instant first-glance card readability. */
export function getCardRoleBadge(card: { id?: string; type?: string; rank?: string } | null | undefined): CardRoleBadge | null {
  if (!card?.id) return null;
  const id = String(card.id);
  if (card.type === "spell") return { id: "spell", label: "咒语" };
  if (card.type === "gm") return null;
  if (ROLE_INSTANT.has(id)) return { id: "instant", label: "现钞" };
  if (ROLE_ZERO_PAGE.has(id)) return { id: "zero_page", label: "0页" };
  if (ROLE_INTERACTIVE.has(id)) return { id: "interactive", label: "互动" };
  if (ROLE_COMBO.has(id)) return { id: "combo", label: "连招" };
  if (ROLE_AURA.has(id)) return { id: "aura", label: "联动" };
  if (ROLE_GOLD.has(id)) return { id: "gold", label: "产金" };
  if (ROLE_SHOP.has(id)) return { id: "shop", label: "抽卡" };
  if (["002", "010", "011", "019", "021", "023", "024", "057", "073", "075", "082", "083", "084", "085", "087", "088", "090", "091", "094", "095", "101", "263", "598"].includes(id)) {
    return { id: "adventure", label: "冒险" };
  }
  const cat = getCatalogCard(id);
  if (cat && ["E", "F", "G", "H"].includes(String(cat.rank || "").toUpperCase())) {
    return { id: "collect", label: "藏品" };
  }
  return { id: "adventure", label: "秘宝" };
}
