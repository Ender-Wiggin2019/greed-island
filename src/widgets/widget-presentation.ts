import type { WidgetRuntimeView } from "../domain/types.ts";
import { CONSUMABLE_SPECS, isConsumableCard } from "../domain/consumables.ts";
import { cardRegistry } from "../cards/index.ts";

/**
 * Pure presentation layer for the Book! workbench tiles.
 * Maps an engine view onto one of a handful of physical "instruments" and
 * decides how loudly the tile should ask for attention. No game rules here.
 */

export type InstrumentKind =
  | "vault" // coin sockets that fill one by one (treasury producers)
  | "chips" // physical charge chips (risk dice, consumable stock)
  | "cells" // stamp / ember / map cells (count towards a goal)
  | "gauge" // continuous tube with ticks (spring, jar, silver, minutes)
  | "dial" // cooldown / long-charge clock face
  | "egg" // incubator with crack stages
  | "sleep" // 24h night dial (020)
  | "passbook" // 013 luck bankbook
  | "tool"; // always-available workshop (drawer cards)

/** claim = something to collect · trigger = something to fire · tool = optional utility · display = read-only. */
export type TileIntent = "claim" | "trigger" | "tool" | "display";

export interface TilePresentation {
  instrument: InstrumentKind;
  intent: TileIntent;
  /** Ready to collect / fire right now — the tile should shout. */
  attention: boolean;
  /** Ribbon text shown on the art window while attention is on. */
  ribbon: string;
  /** Can the primary button be pressed right now? */
  ctaEnabled: boolean;
  /** Short label for the primary button. */
  ctaLabel: string;
  /** Live countdown (ms) to show, and what it counts down to. */
  countdownMs: number;
  countdownLabel: string;
  /** Instrument numbers. */
  value: number;
  max: number;
  /** Partial fill of the next unit (0..1) for socket-style instruments. */
  partial: number;
  /** Unit noun shown next to counts (份 / 次 / 章 / 瓶 …). */
  unit: string;
  /** Hatched egg / finished state with nothing to press. */
  dormant: boolean;
}

const VAULT_IDS = new Set(cardRegistry.deriveVaultIds());
const EGG_IDS = new Set(cardRegistry.deriveEggIds());
const SANCTUARY_IDS = new Set(cardRegistry.deriveSanctuaryDialIds());
const CELL_GOALS: Record<string, { max: number; unit: string }> = {
  "027": { max: 16, unit: "章" },
  "055": { max: 5, unit: "层" },
  "054": { max: 16, unit: "份" },
  "102": { max: 3, unit: "张" },
};
const GAUGE_UNITS: Record<string, { max: number; unit: string }> = {
  "004": { max: 100, unit: "" },
  "003": { max: 1440, unit: "L" },
  "023": { max: 100, unit: "%" },
  "059": { max: 20, unit: "分" },
  "098": { max: 100, unit: "" },
  "089": { max: 0, unit: "" },
  "006": { max: 6, unit: "阶" },
  "008": { max: 24, unit: "尾" },
  "076": { max: 0, unit: "" },
};
const TOOL_IDS = new Set(["035", "014", "091"]);

function num(label: string): number {
  const m = String(label || "").match(/-?\d+/);
  return m ? Number(m[0]) : 0;
}

export function instrumentFor(view: WidgetRuntimeView): InstrumentKind {
  const id = view.cardId;
  if (id === "013") return "passbook";
  if (id === "020") return "sleep";
  if (id === "025" || isConsumableCard(id)) return "chips";
  if (EGG_IDS.has(id)) return "egg";
  if (VAULT_IDS.has(id)) return "vault";
  if (CELL_GOALS[id]) return "cells";
  if (GAUGE_UNITS[id]) return "gauge";
  if (TOOL_IDS.has(id)) return "tool";
  if (id === "029" || id === "036" || SANCTUARY_IDS.has(id)) return "dial";
  if (view.manifest.cooldownMs > 0) return "dial";
  return "tool";
}

function intentFor(view: WidgetRuntimeView, instrument: InstrumentKind): TileIntent {
  const id = view.cardId;
  if (id === "013") return "display";
  if (isConsumableCard(id) || TOOL_IDS.has(id) || id === "055") return "tool";
  if (id === "029") return view.custom?.reservedCardId ? "claim" : "tool";
  if (id === "036") return view.custom?.repairTargetId ? "claim" : "tool";
  if (instrument === "vault" || ["020", "089", "076", "006", "008", "007", "060"].includes(id)) return "claim";
  return "trigger";
}

function ribbonFor(view: WidgetRuntimeView, intent: TileIntent): string {
  const id = view.cardId;
  if (id === "025") return "可掷骰";
  if (EGG_IDS.has(id) && id !== "007") return view.progressLabel.startsWith("12/") ? "可破壳" : "可温养";
  if (id === "007") return "可诞下";
  if (intent === "claim") return "可领取";
  return "可发动";
}

export function presentTile(
  view: WidgetRuntimeView,
  opts: { luck?: number; canOpenStage?: boolean } = {},
): TilePresentation {
  const id = view.cardId;
  const instrument = instrumentFor(view);
  const intent = intentFor(view, instrument);
  const mode = view.manifest.mode;
  const opensSheet = mode === "drawer" || mode === "stage" || id === "025";
  const hatchedEgg = EGG_IDS.has(id) && id !== "007" && view.hatched;
  const cdLeft = Math.max(0, view.cooldownRemainingMs || 0);

  let attention = false;
  if (intent === "claim" || intent === "trigger") {
    attention = Boolean(view.ready) && view.status === "ready" && !hatchedEgg;
    if (id === "025") attention = view.charges > 0;
  }

  let ctaEnabled: boolean;
  if (id === "013") ctaEnabled = true;
  else if (id === "025") ctaEnabled = opts.canOpenStage !== false;
  else if (hatchedEgg) ctaEnabled = false;
  else if (isConsumableCard(id) && CONSUMABLE_SPECS[id]?.needsTarget === "duel_only") ctaEnabled = false;
  else if (opensSheet) ctaEnabled = true;
  else ctaEnabled = Boolean(view.ready) && !(view.status === "cooldown" && cdLeft > 0);

  // Countdown: cooldown, long charge, or "next unit" ETA.
  let countdownMs = 0;
  let countdownLabel = "";
  if (!attention || instrument === "vault" || instrument === "chips") {
    if (view.status === "cooldown" && cdLeft > 0) {
      countdownMs = cdLeft;
      countdownLabel = id === "025" ? "后回补 1 次" : id === "029" ? "后到货" : "后就绪";
    } else if (cdLeft > 0 && (SANCTUARY_IDS.has(id) || id === "007" || id === "036")) {
      countdownMs = cdLeft;
      countdownLabel = id === "036" ? "后修好" : "后蓄满";
    } else if ((view.etaMs || 0) > 0) {
      countdownMs = view.etaMs || 0;
      countdownLabel =
        instrument === "vault"
          ? view.charges > 0
            ? "后再攒 1 份"
            : "后攒好 1 份"
          : id === "025"
            ? "后回补 1 次"
            : id === "006"
              ? "后升 1 阶"
              : "后就绪";
    }
  }

  let value = 0;
  let max = 0;
  let partial = 0;
  let unit = "";
  switch (instrument) {
    case "vault": {
      value = view.charges;
      max = Math.max(1, view.maxCharges);
      partial = view.charges >= max ? 0 : Math.max(0, Math.min(1, view.progressRatio * max - view.charges));
      unit = "份";
      break;
    }
    case "chips": {
      value = view.charges;
      max = Math.max(1, view.maxCharges);
      unit = id === "025" ? "次" : CONSUMABLE_SPECS[id]?.unitLabel || "次";
      break;
    }
    case "cells": {
      const goal = CELL_GOALS[id];
      max = goal.max;
      unit = goal.unit;
      if (id === "102") {
        const copies = Number(view.custom?.voucherCopies);
        value = Number.isFinite(copies)
          ? Math.min(max, Math.max(0, Math.floor(copies)))
          : view.progressLabel === "可加速" || view.progressLabel === "圣息共鸣"
            ? max
            : Math.min(max, num(view.progressLabel));
      } else {
        value = Math.min(max, num(view.progressLabel));
      }
      break;
    }
    case "gauge": {
      const g = GAUGE_UNITS[id];
      unit = g.unit;
      if (id === "023") {
        value = Math.round(view.progressRatio * 100);
        max = 100;
      } else if (id === "076" || id === "089") {
        value = num(view.progressLabel);
        max = 0;
      } else {
        value = num(view.progressLabel);
        max = g.max;
      }
      break;
    }
    case "egg": {
      value = id === "007" ? Math.round(view.progressRatio * 100) : num(view.progressLabel);
      max = id === "007" ? 100 : 12;
      if (hatchedEgg) value = max;
      break;
    }
    case "passbook": {
      value = Math.max(0, Math.min(100, Math.floor(Number(opts.luck) || 0)));
      max = 100;
      break;
    }
    case "sleep": {
      value = num(view.progressLabel);
      max = 0;
      break;
    }
    default:
      value = Math.round(view.progressRatio * 100);
      max = 100;
  }

  let ctaLabel = view.actionLabel;
  if (isConsumableCard(id) && CONSUMABLE_SPECS[id]?.needsTarget === "duel_only") ctaLabel = "对决中用";
  else if (instrument === "vault" && view.charges > 0) ctaLabel = `${view.actionLabel} ${view.charges} 份`;
  else if (id === "055") ctaLabel = view.ready ? "投币蓄怨 · 10 金币" : "怨气已满";

  return {
    instrument,
    intent,
    attention,
    ribbon: ribbonFor(view, intent),
    ctaEnabled,
    ctaLabel,
    countdownMs,
    countdownLabel,
    value,
    max,
    partial,
    unit,
    dormant: hatchedEgg,
  };
}

/** Strip engine shorthand from effect copy that lives outside the workbench files. */
export function plainEffect(text: string): string {
  return String(text || "")
    .replace(/^(?:消耗|共)\s*\d+\s*\S{0,2}[：:]\s*/, "")
    .replace(/组件/g, "卡")
    .replace(/\bCD\b/g, "冷却")
    .replace(/(\d+)h\b/g, "$1 小时")
    .replace(/(\d+)m\b/g, "$1 分钟");
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec >= 86400) {
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    return `${d} 天 ${h} 时`;
  }
  if (totalSec >= 3600) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    return `${h} 时 ${String(m).padStart(2, "0")} 分`;
  }
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** 奇运积蓄 tiers (docs/ui-design-guidelines.md §三). */
export const LUCK_TIERS = [
  { at: 0, name: "微运初聚", line: "好运刚开始积攒" },
  { at: 30, name: "气运渐盛", line: "存折页间泛起微光" },
  { at: 60, name: "鸿运将至", line: "稀世卡片的气息近在咫尺" },
  { at: 100, name: "大吉降临", line: "下次拆包必现 A 级以上或全幅异画" },
] as const;

export function luckTierIndex(luck: number): number {
  const v = Math.max(0, Math.min(100, Math.floor(Number(luck) || 0)));
  if (v >= 100) return 3;
  if (v >= 60) return 2;
  if (v >= 30) return 1;
  return 0;
}
