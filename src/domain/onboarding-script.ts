/* ============================================================================
 * GREED ISLAND v2 — Scripted Early-Game Onboarding Engine & Card Role Clarity
 *
 * Pure domain module (zero React/DOM imports; Local / Node / D1 isomorphic).
 *
 * Curated Opening Arc (0-coin start, zero mechanic overlap, choice-rich):
 *   0. First Arrival (0 coins) -> 伊妲 introduces the 3-step loop
 *   1. Starter Pack (free)     -> 022 脱拉A梦 [A · slot · blank, no sub-affix]
 *   2. Place 022 & Claim       -> primed 1/3 ready (+16 coins, gauge 15/45)
 *   3. Paid Pack #1 (-10 -> 6) -> 585 泡泡马 [C · item · blank] -> Place & Pop
 *                                 4 bubbles (+24 coins -> 30, gauge 45/45!)
 *   4. First Event (immediate) -> 《星光刻铭台》: pick 1 of 3 affixes (增幅/扩容/旅运 A)
 *                                 + pick target card (022 or 585) -> Step 2 choice:
 *                                 spend 10 coins to fuse A -> S, OR take +20 coins!
 *   5. Paid Pack #2 (-10)      -> 607 万金礼券 [H · item] instant +15 coins!
 *   6. Paid Pack #3 (-10)      -> 051 掌上飞龙 [S · slot] S-rank reveal burst!
 *   7. Place 051 & Combo       -> 3/3 full deck -> 051 refreshes 585 -> pop again!
 *   8. Paid Pack #4 (-10)      -> 673 绿球藻 [D · item · 0 page!] fits into a full
 *                                 3/3 deck as a free 4th card -> graduation!
 *   9. Paid Packs #5-#9        -> Newcomer-friendly gentle pool + 1 full-art highlight
 * ============================================================================ */

import { getCatalogCard } from "./cards-catalog.ts";

export type OnboardingStage =
  | "open_starter"
  | "place_022"
  | "harvest_022"
  | "pack1_bubble"
  | "place_bubble"
  | "play_bubble"
  | "event1_affix"
  | "pack2_voucher"
  | "pack3_dragon"
  | "place_dragon"
  | "combo_refresh"
  | "pack4_marimo"
  | "place_marimo"
  | "done";

export const ONBOARDING_STAGES: readonly OnboardingStage[] = Object.freeze([
  "open_starter",
  "place_022",
  "harvest_022",
  "pack1_bubble",
  "place_bubble",
  "play_bubble",
  "event1_affix",
  "pack2_voucher",
  "pack3_dragon",
  "place_dragon",
  "combo_refresh",
  "pack4_marimo",
  "place_marimo",
  "done",
]);

export const ONBOARDING_STAGE_SET: ReadonlySet<string> = new Set(ONBOARDING_STAGES);

/** Short first voyage gauge so Claim 022 (+15) + Pack #1 (+15) + Pop 585 (+15) = 45/45 immediately. */
export const ONBOARDING_FIRST_JOURNEY_MAX = 45;

/** Event ID for the bespoke first-journey affix & A->S synthesis encounter. */
export const ONBOARDING_AFFIX_EVENT_ID = "onboarding_affix_shrine";

export interface ScriptedPackSpec {
  readonly index: number;
  readonly cardId: string;
  readonly variant: "normal" | "alt";
  readonly skipSubAffix: boolean;
}

/** Fixed first 4 paid basic packs (1 A starter + 3 non-slot items + 1 exciting S highlight). */
export const SCRIPTED_BASIC_PACKS: readonly ScriptedPackSpec[] = Object.freeze([
  Object.freeze({ index: 0, cardId: "585", variant: "normal", skipSubAffix: true }),
  Object.freeze({ index: 1, cardId: "607", variant: "normal", skipSubAffix: true }),
  Object.freeze({ index: 2, cardId: "051", variant: "normal", skipSubAffix: false }),
  Object.freeze({ index: 3, cardId: "673", variant: "normal", skipSubAffix: false }),
]);

/**
 * Paid packs #5-#9 draw from this gentle newcomer pool: intuitive economy,
 * discount, creature, and early aura cards—shielding new players from 24h
 * sanctuaries, duel-only cards, affix reforgers, and plain filler.
 */
export const GENTLE_ONBOARDING_POOL_IDS: ReadonlySet<string> = new Set([
  "022", "585", "673", "607", "051",
  "266", "263", "100",
  "048", "049", "050", "052",
  "006", "009", "027", "060", "063", "069",
  "7018", "unnumbered-antique-clock",
]);

export interface OnboardingTutorialState {
  step?: string;
  stage?: OnboardingStage | string;
  scriptedPacksOpened?: number;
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

/** True while waiting for the player's first short-route affix encounter. */
export function isOnboardingFirstJourney(bookState: OnboardingBookLike | null | undefined): boolean {
  if (!isOnboardingActive(bookState)) return false;
  if (bookState?.tutorial?.affixEventDone) return false;
  if (int(bookState?.stats?.eventsDone) !== 0) return false;
  const tut = bookState?.tutorial;
  if (!tut) return false;
  if (tut.stage) {
    return ["harvest_022", "pack1_bubble", "place_bubble", "play_bubble", "event1_affix"].includes(String(tut.stage));
  }
  return tut.step === "harvest";
}

/**
 * Pure, self-healing onboarding stage resolver.
 * Never locks a player who acts slightly out of order (e.g. places 585 early or
 * finishes the affix event ahead of schedule).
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
  if (scriptedOpened >= 5 || eventsDone >= 2) return "done";

  if (!owned.has("022") && tut.step === "open") return "open_starter";
  if (!deck.has("022") && tut.step === "place") return "place_022";
  if (tut.step === "harvest" && widgetActions === 0) return "harvest_022";

  // Beat 3: Pack #1 -> 585 泡泡马 -> Place -> Pop 4 bubbles
  if (scriptedOpened < 1 && !owned.has("585")) return "pack1_bubble";
  if (owned.has("585") && !deck.has("585") && !tut.bubblePlayed && !tut.affixEventDone) {
    return "place_bubble";
  }
  if (deck.has("585") && !tut.bubblePlayed && !tut.affixEventDone && eventsDone === 0) {
    return "play_bubble";
  }

  // Beat 4: Immediate first event — 《星光刻铭台》
  if (!tut.affixEventDone && eventsDone === 0) {
    return "event1_affix";
  }

  // Beat 5: Pack #2 -> 607 万金礼券 (+15 coins instant)
  if (scriptedOpened < 2 && !owned.has("607")) return "pack2_voucher";

  // Beat 6: Pack #3 -> S-rank 051 掌上飞龙!
  if (scriptedOpened < 3 && !owned.has("051")) return "pack3_dragon";
  if (owned.has("051") && !deck.has("051") && !tut.comboRefreshed) return "place_dragon";

  // Beat 7: Trigger 051 to refresh cooldown -> pop 585 / claim 022 again!
  if (deck.has("051") && !tut.comboRefreshed) return "combo_refresh";

  // Beat 8: Pack #4 -> 0-page 673 绿球藻 fits right into the full 3/3 deck!
  if (scriptedOpened < 4 && !owned.has("673")) return "pack4_marimo";
  if (owned.has("673") && !deck.has("673")) return "place_marimo";

  return "done";
}

/**
 * Returns a scripted draw override for basic packs during the opening arc,
 * or gentle-pool constraints for packs #5-#9.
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

  // Fixed first 4 paid basic packs while onboarding is active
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

  // Gentle pool for packs #5-#9 (protects brand-new players right after onboarding graduation
  // without needing extra serialized fields on completed saves).
  const isNewcomerPostArc =
    !ctx.isFreeVoucher &&
    paidIdx >= SCRIPTED_BASIC_PACKS.length &&
    paidIdx < 9 &&
    int(bookState?.stats?.eventsDone) >= 1 &&
    (bookState?.unlockedPacks?.length ?? 1) <= 2;
  if (isNewcomerPostArc) {
    const hasAnyAlt = (ctx.alts?.size || 0) > 0;
    return {
      gentlePoolIds: GENTLE_ONBOARDING_POOL_IDS,
      forceAltForHighlight: !hasAnyAlt && paidIdx === 7,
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
        stage, stepNum: 1, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 1/8",
        line: "身上现在是 0 金币——先拆开免费初遇卡包，领取你的第一张伙伴卡！",
        actionHint: "点击撕开免费初遇卡包", targetPage: "shop", focusAnchor: "starter", targetCardId: "022", ctaLabel: "打开初遇包",
      };
    case "place_022":
      return {
        stage, stepNum: 1, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 1/8",
        line: "022 脱拉A梦能定时攒金币，但放在图鉴里不会干活，快把它放进 Book! 第 1 格！",
        actionHint: "打开 Book! 放入 022 脱拉A梦", targetPage: "book", focusAnchor: "book_card", targetCardId: "022", ctaLabel: "放入 Book!",
      };
    case "harvest_022":
      return {
        stage, stepNum: 2, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 2/8",
        line: "上岗成功！脱拉A梦已经为你攒好第一份启动金，点工作台【领取】装进钱包！",
        actionHint: "在商店工作台点击 022【领取】", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "022", ctaLabel: "去领第一桶金",
      };
    case "pack1_bubble":
      return {
        stage, stepNum: 3, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 3/8",
        line: coins >= 10
          ? "第一桶金到手！现在够钱买 10 金币的基础包了，去拆开你的第 1 包新卡吧！"
          : "攒够 10 金币就能买基础包，在工作台领一次脱拉A梦即可出发。",
        actionHint: "购买并撕开基础包（10 金币）", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去拆基础包",
      };
    case "place_bubble":
      return {
        stage, stepNum: 3, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 3/8",
        line: "抽到岛上超有名的 585 泡泡马！放进 Book! 第 2 格，不用等冷却就能亲手戳泡泡赚钱！",
        actionHint: "打开 Book! 放入 585 泡泡马", targetPage: "book", focusAnchor: "book_card", targetCardId: "585", ctaLabel: "放入 Book!",
      };
    case "play_bubble":
      return {
        stage, stepNum: 3, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 3/8",
        line: "钱包只剩 6 金币不够买包了？快点工作台的 585 泡泡马【戳泡泡】，赢 +24 金币冲满热气球！",
        actionHint: "点击工作台 585【戳泡泡】", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "585", ctaLabel: "去戳红白泡泡",
      };
    case "event1_affix":
      return {
        stage, stepNum: 4, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 4/8",
        line: "顶部热气球飞满啦！快点【出发】前往星光刻铭台，给 022 或泡泡马铭刻你的第一条副词条！",
        actionHint: "点击顶部旅途条【出发】", targetPage: "shop", focusAnchor: "journey_bar", targetCardId: null, ctaLabel: "出发进刻铭台",
      };
    case "pack2_voucher":
      return {
        stage, stepNum: 5, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 5/8",
        line: "词条装好啦！以后碰到同名词条还能一路合成升阶到 SS。趁手气正好，再去拆一包基础包！",
        actionHint: "购买并撕开第 2 包基础包", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去拆基础包",
      };
    case "pack3_dragon":
      return {
        stage, stepNum: 6, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 6/8",
        line: "万金礼券当场兑现了 +15 金币！花 10 赚 15，快趁热再来一包，看看能不能出稀有秘宝！",
        actionHint: "购买并撕开第 3 包基础包", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "再来一包",
      };
    case "place_dragon":
      return {
        stage, stepNum: 6, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 6/8",
        line: "基础包居然爆出了 S 级指定卡 051 掌上飞龙！快放进 Book! 第 3 格，凑齐你的 3 卡小连招！",
        actionHint: "打开 Book! 放入 051 掌上飞龙", targetPage: "book", focusAnchor: "book_card", targetCardId: "051", ctaLabel: "放入第 3 格",
      };
    case "combo_refresh":
      return {
        stage, stepNum: 7, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 7/8",
        line: "泡泡马还在冷却？点工作台 S 卡 051 掌上飞龙【刷新冷却】，立刻复活泡泡马再赚一波！",
        actionHint: "点击 051【刷新冷却】触发连招", targetPage: "shop", focusAnchor: "workbench_card", targetCardId: "051", ctaLabel: "发动飞龙连招",
      };
    case "pack4_marimo":
      return {
        stage, stepNum: 8, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 8/8",
        line: "连招太帅了！Book! 的 3 页已经满编，再去开一包基础包，给你看个不占页的惊喜伙伴！",
        actionHint: "购买并撕开第 4 包基础包", targetPage: "shop", focusAnchor: "pack_counter", targetCardId: null, ctaLabel: "去开第 4 包",
      };
    case "place_marimo":
      return {
        stage, stepNum: 8, totalSteps: 8, speaker: "接待员 · 伊妲", badge: "新手指引 8/8",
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
