/* ============================================================================
 * GREED ISLAND v2 — Card Registry Core Types
 *
 * Composition-over-inheritance contract for single-source-of-truth card modules.
 * Each card declares its metadata, tags, level scaling, widget manifest,
 * reusable behavior config(s), and presentation metadata in ONE place.
 *
 * Domain engines (`widgets-engine.ts`, `book-presets.ts`, `card-level-values.ts`,
 * `widget-presentation.ts`) derive their lookup tables and execution dispatch
 * from `CardRegistry` instead of maintaining scattered hardcoded card ID lists.
 * ============================================================================ */

import type {
  ActiveBuffAccent,
  CardTagId,
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetManifest,
  WidgetStateEntry,
  WidgetVisualStatus,
} from "../../domain/types.ts";

export type CardRole =
  | "treasury"
  | "creature"
  | "sanctuary"
  | "egg"
  | "consumable"
  | "passive"
  | "fortune"
  | "armory"
  | "spell"
  | "easter_egg"
  | "collectible";

export interface CardLevelStatSpec {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly unit: "coin" | "pct" | "mult";
}

export type CardInstrumentKind =
  | "vault"
  | "chips"
  | "cells"
  | "gauge"
  | "dial"
  | "egg"
  | "sleep"
  | "passbook"
  | "tool";

export interface CardPresentationMeta {
  readonly instrument: CardInstrumentKind;
  readonly intent?: "claim" | "trigger" | "tool" | "display";
  readonly unit?: string;
  readonly gaugeMax?: number;
}

export interface CardCapDoc {
  readonly key: string;
  readonly value: number | string;
  readonly description: string;
}

/** Minimal buff summary needed by charge-accrual card hooks (avoids circular imports). */
export interface ChargeAccrualBuffView {
  readonly widgetSpeedMult: number;
  readonly treasuryCoinMult: number;
  readonly treasuryPenalty?: number;
  readonly storageCapBonus: number;
  readonly catalogCount: number;
  readonly emptyPages: number;
  readonly activeSlotCount: number;
}

export interface ChargeAccrualUnitContext {
  readonly cardId: string;
  readonly effectiveLevel: number;
  readonly entry: WidgetStateEntry;
  readonly buffs: ChargeAccrualBuffView;
  readonly ownedSet: ReadonlySet<string>;
  readonly payload?: WidgetInteractionPayload;
  /** True during live claim mutation; false during read-only view preview. */
  readonly mutating: boolean;
}

export interface ChargeAccrualUnitResult {
  readonly unitCoins: number;
  readonly statusSuffix?: string;
}

export interface ChargeAccrualClaimHookContext {
  readonly cardId: string;
  readonly title: string;
  readonly accrued: number;
  readonly maxCap: number;
  readonly coins: number;
  readonly doubleProc: boolean;
  readonly statusSuffix?: string;
  readonly ownedSet: ReadonlySet<string>;
  readonly entry: WidgetStateEntry;
}

export interface ChargeAccrualClaimHookResult {
  readonly statusText?: string;
  readonly freePacks?: Record<string, number>;
  readonly extraRewards?: WidgetInteractionResult["rewards"];
}

export interface ChargeAccrualPreviewContext {
  readonly cardId: string;
  readonly charges: number;
  readonly maxCharges: number;
  readonly ready: boolean;
  readonly coinNote: string;
  readonly buffs: ChargeAccrualBuffView;
}

export interface ChargeAccrualConfig {
  /** Base interval between charges in milliseconds (before speed buffs). */
  readonly intervalMs: number;
  /** Base maximum stored charges before capacity sub-affix, 099, or offline bonuses. */
  readonly baseCap: number;
  /** Optional alternate base cap when card is the sole active card in Book! (e.g. 078). */
  readonly soloBaseCap?: number;
  /** True if 099 Panda Maid can automatically claim this widget. */
  readonly pandaClaimable: boolean;
  /** True if this card is a short-cycle timed yield (auto-registered in preset/binder tables). */
  readonly shortYield: boolean;
  /** Sound cue played on claim. */
  readonly soundCue?: WidgetInteractionResult["soundCue"];
  /** Optional dynamic manifest override (e.g. 022 showing current maxCharges in effectLine). */
  readonly formatManifest?: (manifest: WidgetManifest, maxCharges: number) => WidgetManifest;
  /** Computes per-charge coin value (shared identically by preview and claim!). */
  readonly computeUnitCoins: (ctx: ChargeAccrualUnitContext) => ChargeAccrualUnitResult;
  /**
   * Optional claim-time multiplier that also applies to value already produced
   * under an older layout (for example 046's deliberate sweep).  It must not
   * depend on the current Book! multiplier; that is captured at production.
   */
  readonly claimCoinMult?: (ctx: { payload?: WidgetInteractionPayload }) => number;
  /** Optional hook run after coins are computed (e.g. 009 full-tree pack voucher). */
  readonly onClaim?: (ctx: ChargeAccrualClaimHookContext) => ChargeAccrualClaimHookResult | void;
  /** Optional custom status line formatter for workbench tile previews. */
  readonly formatStatusLine?: (ctx: ChargeAccrualPreviewContext) => string;
}

export interface ChargeAccrualEvaluatedView {
  readonly manifest: WidgetManifest;
  readonly charges: number;
  readonly maxCharges: number;
  readonly progressRatio: number;
  readonly progressLabel: string;
  readonly ready: boolean;
  readonly status: WidgetVisualStatus;
  readonly statusLine: string;
  readonly etaMs: number;
  readonly rawPreviewCoins?: number;
  readonly previewCoins?: number;
}

export interface EggIncubationConfig {
  readonly isMasterEgg: boolean;
  readonly hazyOmens: readonly [string, string, string];
  readonly awakeBuff?: {
    readonly label: string;
    readonly detail: string;
    readonly accent: ActiveBuffAccent;
  };
}

export interface SanctuaryConfig {
  /** Fixed base duration in ms (omitted for dynamic-duration sanctuaries like 029/036). */
  readonly durationMs?: number;
  /** True when removing from Book! preserves elapsed progress cleanly. */
  readonly pauseOnRemove: boolean;
}

export interface CardDefinition {
  readonly id: string;
  readonly role: CardRole;
  readonly tags: readonly CardTagId[];
  readonly scalablePrimary: boolean;
  readonly pageCost?: number;
  readonly levelStat?: CardLevelStatSpec;
  readonly widget?: WidgetManifest;
  readonly chargeAccrual?: ChargeAccrualConfig;
  readonly eggIncubation?: EggIncubationConfig;
  readonly sanctuary?: SanctuaryConfig;
  readonly presentation?: CardPresentationMeta;
  readonly caps?: readonly CardCapDoc[];
}
