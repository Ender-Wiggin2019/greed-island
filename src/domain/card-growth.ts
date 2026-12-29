/* ============================================================================
 * Card growth report (presentation model for the 成长播报 popup).
 *
 * Every deckable SS–D card grows by EXP:
 *  - Duplicate copy = +1 EXP (multiplied by pack dupExpMult where applicable)
 *  - Full-Art pull  = +3 EXP
 *  - Growth helpers = 往返明信片, 银犬, 黄莺糖, 虚拟餐厅…
 *
 * Curves and per-level values come strictly from `growth-curves.ts` (single
 * source of truth: D–S Lv.1→Lv.7, SS Lv.1→Lv.3, Master Eggs hatch 12 → Lv.1→Lv.7).
 * Pure — no React, no state.
 * ========================================================================== */

import { LEVEL_STATS, levelValue } from "./card-level-values.ts";
import { isGameDeckCard } from "../book-engine.js";
import { getCatalogCard } from "./cards-catalog.ts";
import { EGG_WIDGET_IDS, getPrimaryAffixView } from "./widgets-engine.ts";
import {
  EGG_HATCH_EXP,
  computeCardLevelById,
  formatCardLevelValue,
  getCardGrowthSpec,
  resolveCardEffectLine,
  resolveCardLevelValue,
} from "../cards/core/growth-curves.ts";

const MASTER_EGG_SET: ReadonlySet<string> = new Set(EGG_WIDGET_IDS.filter((id) => id !== "007"));

/**
 * Birth Egg (007) hatches with its own animation.
 * Master Eggs (037–045) use the hatch overlay for 0..12 EXP, then report
 * permanent Lv.1 → Lv.7 growth once EXP exceeds 12!
 */
export function isGrowthTracked(cardId: string, afterExp?: number): boolean {
  const id = String(cardId);
  if (id === "007") return false;
  if (MASTER_EGG_SET.has(id)) {
    return afterExp !== undefined ? afterExp > EGG_HATCH_EXP : false;
  }
  const card = getCatalogCard(id);
  return Boolean(card && isGameDeckCard(card));
}

export interface GrowthSegment {
  /** Level the bar shows while this segment plays. */
  level: number;
  from: number; // 0..1
  to: number; // 0..1
  /** True when the bar fills up and the level ticks over at the end. */
  levelUp: boolean;
}

export interface GrowthStat {
  label: string;
  from: string;
  to: string;
  unit: "coin" | "text";
}

export interface GrowthEntry {
  cardId: string;
  name: string;
  rank: string;
  gain: number;
  beforeExp: number;
  afterExp: number;
  fromLevel: number;
  toLevel: number;
  maxLevel: number;
  leveledUp: boolean;
  maxed: boolean;
  /** EXP still needed for the next level after this gain (null when maxed). */
  toNext: number | null;
  stepCopies: number;
  stepNeed: number | null;
  segments: GrowthSegment[];
  effectBefore: string;
  effectAfter: string;
  stat: GrowthStat | null;
  /** Highlighted signature unlock when reaching Lv.Max */
  maxLevelUnlock?: string;
  /** Optional source hint, e.g. "重复卡 ×2" or "往返明信片". */
  source?: string;
}

function trimNum(n: number, digits = 2): string {
  return String(Number(n.toFixed(digits)));
}

function formatStat(v: number, unit: "coin" | "pct" | "mult" | "count" | "hours" | "mins"): string {
  if (unit === "coin") return String(Math.round(v));
  if (unit === "pct") return `${v >= 0 ? "+" : ""}${trimNum(v, 1)}%`;
  if (unit === "mult") return `×${trimNum(v)}`;
  if (unit === "hours") return `${trimNum(v, 1)}h`;
  if (unit === "mins") return `${trimNum(v, 1)}m`;
  return trimNum(v, 1);
}

const RANGE_RE = /([+\-×]?)(\d+(?:\.\d+)?)(%?)\s*[～~]\s*([+\-×]?)(\d+(?:\.\d+)?)(%?)/;

/**
 * Legacy helper kept for backward-compatibility tests:
 * resolves the first "A～B" range in an effect line to its value at `level` (Lv.1..maxLevel).
 */
export function effectLineAtLevel(line: string, level: number, maxLevel = 7): { text: string; value: string | null } {
  const m = RANGE_RE.exec(line || "");
  if (!m) return { text: line || "", value: null };
  const [, p1, a, pct1, p2, b, pct2] = m;
  const prefix = p1 || p2 || "";
  const pct = pct1 || pct2 || "";
  const lo = Number(a);
  const hi = Number(b);
  const denom = Math.max(1, maxLevel - 1);
  const ratio = Math.max(0, Math.min(1.25, (level - 1) / denom));
  const v = lo + (hi - lo) * ratio;
  const isFrac = !Number.isInteger(lo) || !Number.isInteger(hi) || prefix === "×";
  const value = `${prefix}${isFrac && !pct ? trimNum(v) : Math.round(v)}${pct}`;
  return { text: line.replace(m[0], value), value };
}

function levelSegments(cardId: string, beforeExp: number, afterExp: number): GrowthSegment[] {
  const segs: GrowthSegment[] = [];
  const isMasterEgg = MASTER_EGG_SET.has(cardId);
  const hatchOpt = isMasterEgg ? { hatched: afterExp >= EGG_HATCH_EXP } : undefined;
  let cur = computeCardLevelById(cardId, beforeExp, hatchOpt);
  const end = computeCardLevelById(cardId, afterExp, hatchOpt);
  let from = cur.maxed ? 1 : cur.progress;
  // Walk level by level so the bar visibly fills, pops, and restarts.
  let guard = 0;
  while (cur.level < end.level && guard < 12) {
    segs.push({ level: cur.level, from, to: 1, levelUp: true });
    cur = computeCardLevelById(cardId, cur.nextExp ?? afterExp, hatchOpt);
    from = 0;
    guard += 1;
  }
  segs.push({ level: end.level, from: end.maxed ? 1 : from, to: end.maxed ? 1 : end.progress, levelUp: false });
  return segs;
}

export function buildGrowthEntry(cardId: string, beforeExp: number, afterExp: number, source?: string): GrowthEntry | null {
  const id = String(cardId);
  const card = getCatalogCard(id);
  if (!card) return null;
  const before = Math.max(0, Math.floor(Number(beforeExp) || 0));
  const after = Math.max(0, Math.floor(Number(afterExp) || 0));
  if (after <= before) return null;

  const isMasterEgg = MASTER_EGG_SET.has(id);
  const isHatched = isMasterEgg && after >= EGG_HATCH_EXP;
  const effBefore = isMasterEgg ? Math.max(EGG_HATCH_EXP, before) : before;
  const effAfter = isMasterEgg ? Math.max(EGG_HATCH_EXP, after) : after;
  const b = computeCardLevelById(id, effBefore, isMasterEgg ? { hatched: isHatched } : undefined);
  const a = computeCardLevelById(id, effAfter, isMasterEgg ? { hatched: isHatched } : undefined);
  const spec = getCardGrowthSpec(id);
  const view = getPrimaryAffixView({ id, name: card.name, type: card.type }, { exp: effAfter, hatched: isMasterEgg && effAfter >= EGG_HATCH_EXP });

  const effectBefore = resolveCardEffectLine(id, b.level) ?? view?.effectLine ?? "";
  const effectAfter = resolveCardEffectLine(id, a.level) ?? view?.effectLine ?? "";

  let stat: GrowthStat | null = null;
  const known = LEVEL_STATS[id];
  if (spec) {
    stat = {
      label: spec.statLabel,
      from: spec.unit === "coin" ? String(Math.round(resolveCardLevelValue(id, b.level))) : formatCardLevelValue(id, b.level),
      to: spec.unit === "coin" ? String(Math.round(resolveCardLevelValue(id, a.level))) : formatCardLevelValue(id, a.level),
      unit: spec.unit === "coin" ? "coin" : "text",
    };
  } else if (known) {
    stat = {
      label: known.label,
      from: formatStat(levelValue(id, b.level), known.unit),
      to: formatStat(levelValue(id, a.level), known.unit),
      unit: known.unit === "coin" ? "coin" : "text",
    };
  }

  return {
    cardId: id,
    name: card.name,
    rank: String(card.rank || "D"),
    gain: after - before,
    beforeExp: before,
    afterExp: after,
    fromLevel: b.level,
    toLevel: a.level,
    maxLevel: a.maxLevel,
    leveledUp: a.level > b.level,
    maxed: a.maxed,
    toNext: a.maxed || a.stepNeed == null ? null : Math.max(0, a.stepNeed - a.stepCopies),
    stepCopies: a.stepCopies,
    stepNeed: a.stepNeed,
    segments: levelSegments(id, effBefore, effAfter),
    effectBefore,
    effectAfter,
    stat,
    ...(a.maxed && spec?.maxLevelUnlock ? { maxLevelUnlock: spec.maxLevelUnlock } : {}),
    ...(source ? { source } : {}),
  };
}

/**
 * Diffs two `cardExp` maps → growth entries (only tracked cards that went up),
 * level-ups first, then by gain.
 */
export function diffCardGrowth(
  prev: Record<string, number> | null | undefined,
  next: Record<string, number> | null | undefined,
  sourceOf?: (cardId: string) => string | undefined,
): GrowthEntry[] {
  if (!prev || !next) return [];
  const out: GrowthEntry[] = [];
  for (const [id, raw] of Object.entries(next)) {
    const before = Math.max(0, Math.floor(Number(prev[id]) || 0));
    const after = Math.max(0, Math.floor(Number(raw) || 0));
    if (after <= before) continue;
    if (!isGrowthTracked(id, after)) continue;
    const e = buildGrowthEntry(id, before, after, sourceOf?.(id));
    if (e) out.push(e);
  }
  return sortGrowthEntries(out);
}

export function sortGrowthEntries(list: GrowthEntry[]): GrowthEntry[] {
  return [...list].sort(
    (x, y) => Number(y.leveledUp) - Number(x.leveledUp) || y.toLevel - x.toLevel || y.gain - x.gain,
  );
}

/** Folds a newer batch into a pending one (same card: keep earliest before, latest after). */
export function mergeGrowthEntries(pending: GrowthEntry[], incoming: GrowthEntry[]): GrowthEntry[] {
  const map = new Map(pending.map((e) => [e.cardId, e]));
  for (const e of incoming) {
    const old = map.get(e.cardId);
    if (!old) {
      map.set(e.cardId, e);
      continue;
    }
    const merged = buildGrowthEntry(
      e.cardId,
      Math.min(old.beforeExp, e.beforeExp),
      Math.max(old.afterExp, e.afterExp),
      e.source || old.source,
    );
    if (merged) map.set(e.cardId, merged);
  }
  return sortGrowthEntries([...map.values()]);
}

/** Rules copy for the first-growth guide and the 规则 tab (single source). */
export const GROWTH_RULES = Object.freeze({
  steps: [
    { key: "dup", title: "重复抽到同名卡", detail: "每多 1 张获得经验（高阶卡包经验更高）", tone: "sun" },
    { key: "alt", title: "抽到全幅异画", detail: "一次 = 经验 +3，并解锁双副词条槽", tone: "pink" },
    { key: "feed", title: "成长卡牌喂经验", detail: "往返明信片、银犬、黄莺糖、虚拟餐厅…", tone: "sea" },
  ],
  ladder: "D–S 级最高 Lv.7，SS 级最高 Lv.3（4 / 8 经验）；稀有度越高每级所需经验越多",
  payoff: "每升一级都有明确数值提升，部分卡牌满级还解锁专属特权",
  overflow: "满级后再抽到同名卡，会自动折算为金币",
});
