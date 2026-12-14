/* ============================================================================
 * Card growth report (presentation model for the 成长播报 popup).
 *
 * Every card grows by EXP: 1 duplicate copy = 1 EXP, a full-art pack pull = 3 EXP,
 * and a few cards feed EXP to others (往返明信片, 银犬, 黄莺糖, 虚拟餐厅…).
 * This module turns a before/after `cardExp` snapshot into animation-ready
 * entries: bar segments per level crossed, and the primary effect's numbers
 * at the old vs new level. Pure — no React, no state.
 * ========================================================================== */

import { isGameDeckCard } from "../book-engine.js";
import { computeCardLevelFromExp, getCatalogCard } from "./cards-catalog.ts";
import { EGG_WIDGET_IDS, getPrimaryAffixView, getWidgetManifest } from "./widgets-engine.ts";

const EGG_SET: ReadonlySet<string> = new Set(EGG_WIDGET_IDS);

/** Cards whose `cardExp` is a meter, not growth (eggs hatch with their own animation). */
export function isGrowthTracked(cardId: string): boolean {
  const id = String(cardId);
  if (EGG_SET.has(id)) return false;
  // 055 复仇商店 stores its grudge meter in cardExp and spends it — not growth.
  if (id === "055") return false;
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
  /** Optional source hint, e.g. "重复卡 ×2" or "往返明信片". */
  source?: string;
}

/** The game code scales numbers with lerp(min, max) over Lv.1 → Lv.5. */
function lerp5(min: number, max: number, level: number): number {
  const t = Math.max(0, Math.min(1.25, (level - 1) / 4));
  return min + (max - min) * t;
}

function trimNum(n: number, digits = 2): string {
  return String(Number(n.toFixed(digits)));
}

/**
 * Level-scaled numbers that live in widget code rather than in the effect text.
 * Values mirror the `lerpLevel(min, max, lv, 5)` calls in widgets-engine.ts.
 */
const LEVEL_STATS: Readonly<Record<string, { label: string; min: number; max: number; unit: "coin" | "pct" | "mult" }>> =
  Object.freeze({
    "020": { label: "安眠金", min: 60, max: 180, unit: "coin" },
    "004": { label: "异画加成", min: 80, max: 200, unit: "pct" },
    "097": { label: "拍照产金", min: 28, max: 65, unit: "coin" },
    "022": { label: "每份产金", min: 16, max: 42, unit: "coin" },
    "046": { label: "每份产金", min: 24, max: 58, unit: "coin" },
    "009": { label: "每颗金果", min: 14, max: 34, unit: "coin" },
    "069": { label: "基础产金", min: 15, max: 32, unit: "coin" },
    "078": { label: "基础产金", min: 22, max: 48, unit: "coin" },
    "093": { label: "稿酬倍率", min: 1, max: 1.6, unit: "mult" },
    "008": { label: "鱼价", min: 7, max: 14, unit: "coin" },
    "056": { label: "复刻比例", min: 50, max: 90, unit: "pct" },
    "006": { label: "酒价倍率", min: 1, max: 1.8, unit: "mult" },
  });

function formatStat(v: number, unit: "coin" | "pct" | "mult"): string {
  if (unit === "coin") return String(Math.round(v));
  if (unit === "pct") return `+${Math.round(v)}%`;
  return `×${trimNum(v)}`;
}

const RANGE_RE = /([+\-×]?)(\d+(?:\.\d+)?)(%?)\s*[～~]\s*([+\-×]?)(\d+(?:\.\d+)?)(%?)/;

/**
 * Resolves the first "A～B" range in an effect line to its value at `level`
 * (e.g. "收益提升 +20%～+50%" at Lv.3 → "收益提升 +35%").
 */
export function effectLineAtLevel(line: string, level: number): { text: string; value: string | null } {
  const m = RANGE_RE.exec(line || "");
  if (!m) return { text: line || "", value: null };
  const [, p1, a, pct1, p2, b, pct2] = m;
  const prefix = p1 || p2 || "";
  const pct = pct1 || pct2 || "";
  const lo = Number(a);
  const hi = Number(b);
  const v = lerp5(lo, hi, level);
  const isFrac = !Number.isInteger(lo) || !Number.isInteger(hi) || prefix === "×";
  const value = `${prefix}${isFrac && !pct ? trimNum(v) : Math.round(v)}${pct}`;
  return { text: line.replace(m[0], value), value };
}

function levelSegments(beforeExp: number, afterExp: number, maxLevel: number, isEgg: boolean): GrowthSegment[] {
  const segs: GrowthSegment[] = [];
  let cur = computeCardLevelFromExp(beforeExp, maxLevel, isEgg);
  const end = computeCardLevelFromExp(afterExp, maxLevel, isEgg);
  let from = cur.maxed ? 1 : cur.progress;
  // Walk level by level so the bar visibly fills, pops, and restarts.
  let guard = 0;
  while (cur.level < end.level && guard < 12) {
    segs.push({ level: cur.level, from, to: 1, levelUp: true });
    cur = computeCardLevelFromExp(cur.nextExp ?? afterExp, maxLevel, isEgg);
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
  const isEgg = EGG_SET.has(id);
  const maxLevel = getWidgetManifest(id)?.maxLevel ?? 5;
  const b = computeCardLevelFromExp(before, maxLevel, isEgg);
  const a = computeCardLevelFromExp(after, maxLevel, isEgg);
  const view = getPrimaryAffixView({ id, name: card.name, type: card.type }, { exp: after });
  const baseLine = view?.effectLine || "";
  const lineBefore = effectLineAtLevel(baseLine, b.level);
  const lineAfter = effectLineAtLevel(baseLine, a.level);

  let stat: GrowthStat | null = null;
  const known = LEVEL_STATS[id];
  if (known) {
    stat = {
      label: known.label,
      from: formatStat(lerp5(known.min, known.max, b.level), known.unit),
      to: formatStat(lerp5(known.min, known.max, a.level), known.unit),
      unit: known.unit === "coin" ? "coin" : "text",
    };
  } else if (lineBefore.value && lineAfter.value) {
    stat = { label: "效果数值", from: lineBefore.value, to: lineAfter.value, unit: "text" };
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
    segments: levelSegments(before, after, maxLevel, isEgg),
    effectBefore: lineBefore.text,
    effectAfter: lineAfter.text,
    stat,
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
    if (!isGrowthTracked(id)) continue;
    const before = Math.max(0, Math.floor(Number(prev[id]) || 0));
    const after = Math.max(0, Math.floor(Number(raw) || 0));
    if (after <= before) continue;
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
    const merged = buildGrowthEntry(e.cardId, Math.min(old.beforeExp, e.beforeExp), Math.max(old.afterExp, e.afterExp), e.source || old.source);
    if (merged) map.set(e.cardId, merged);
  }
  return sortGrowthEntries([...map.values()]);
}

/** Rules copy for the first-growth guide and the 规则 tab (single source). */
export const GROWTH_RULES = Object.freeze({
  steps: [
    { key: "dup", title: "重复抽到同名卡", detail: "每多 1 张 = 经验 +1", tone: "sun" },
    { key: "alt", title: "抽到全幅异画", detail: "一次 = 经验 +3，还解锁全幅外观", tone: "pink" },
    { key: "feed", title: "部分卡牌也能喂经验", detail: "往返明信片、银犬、黄莺糖、虚拟餐厅…", tone: "sea" },
  ],
  ladder: "Lv.1→2 需 1 点，Lv.2→3 需 2 点，Lv.3→4 需 5 点，Lv.4→5 需 10 点",
  payoff: "升级后主效果数值变强（产金更多、概率更高、加成更大）",
  overflow: "满级后再抽到同名卡，会自动换成金币",
});
