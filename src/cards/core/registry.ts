/* ============================================================================
 * GREED ISLAND v2 — Central Card Registry (`src/cards/core/registry.ts`)
 *
 * Cards self-register their `CardDefinition` here. Domain engines derive their
 * lookup tables (`WIDGET_MANIFESTS`, `LEVEL_STATS`, `SHORT_ACCRUAL_INTERVAL_MS`,
 * `PANDA_SIMPLE_TREASURY_IDS`, `VAULT_IDS`, `SCALABLE_PRIMARY`) automatically
 * from registered definitions — zero duplicated ID lists across files.
 * ============================================================================ */

import type { CardDefinition, CardLevelStatSpec } from "./types.ts";
import type { ActiveBuffAccent, WidgetManifest } from "../../domain/types.ts";

export class CardRegistry {
  private readonly defs = new Map<string, CardDefinition>();

  register(def: CardDefinition): CardDefinition {
    const id = String(def.id);
    if (this.defs.has(id)) {
      throw new Error(`Duplicate CardDefinition registration for card id "${id}"`);
    }
    const frozen = Object.freeze(def);
    this.defs.set(id, frozen);
    return frozen;
  }

  registerAll(list: readonly CardDefinition[]): void {
    for (const def of list) this.register(def);
  }

  get(id: string): CardDefinition | undefined {
    return this.defs.get(String(id));
  }

  has(id: string): boolean {
    return this.defs.has(String(id));
  }

  all(): readonly CardDefinition[] {
    return [...this.defs.values()];
  }

  getChargeAccrual(id: string): CardDefinition | undefined {
    const def = this.defs.get(String(id));
    return def?.chargeAccrual ? def : undefined;
  }

  isChargeAccrualCard(id: string): boolean {
    return Boolean(this.defs.get(String(id))?.chargeAccrual);
  }

  deriveWidgetManifests(): Record<string, WidgetManifest> {
    const out: Record<string, WidgetManifest> = {};
    for (const def of this.defs.values()) {
      if (def.widget) out[def.id] = def.widget;
    }
    return out;
  }

  deriveLevelStats(): Record<string, CardLevelStatSpec> {
    const out: Record<string, CardLevelStatSpec> = {};
    for (const def of this.defs.values()) {
      if (def.levelStat) out[def.id] = def.levelStat;
    }
    return out;
  }

  deriveShortAccrualIntervals(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const def of this.defs.values()) {
      if (def.chargeAccrual?.shortYield && def.chargeAccrual.intervalMs > 0) {
        out[def.id] = def.chargeAccrual.intervalMs;
      }
    }
    return out;
  }

  deriveBaseCaps(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const def of this.defs.values()) {
      if (def.chargeAccrual) out[def.id] = def.chargeAccrual.baseCap;
    }
    return out;
  }

  derivePandaSimpleTreasuryIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.chargeAccrual?.pandaClaimable) out.push(def.id);
    }
    return out;
  }

  deriveVaultIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.presentation?.instrument === "vault") out.push(def.id);
    }
    return out;
  }

  deriveScalablePrimaryIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.scalablePrimary) out.push(def.id);
    }
    return out;
  }

  deriveEggIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.eggIncubation) out.push(def.id);
    }
    return out;
  }

  deriveEggHazyOmens(): Record<string, readonly [string, string, string]> {
    const out: Record<string, readonly [string, string, string]> = {};
    for (const def of this.defs.values()) {
      if (def.eggIncubation) out[def.id] = def.eggIncubation.hazyOmens;
    }
    return out;
  }

  deriveEggAwakeBuffs(): Record<string, { label: string; detail: string; accent: ActiveBuffAccent }> {
    const out: Record<string, { label: string; detail: string; accent: ActiveBuffAccent }> = {};
    for (const def of this.defs.values()) {
      if (def.eggIncubation?.awakeBuff) out[def.id] = def.eggIncubation.awakeBuff;
    }
    return out;
  }

  deriveSanctuaryBaseDurations(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const def of this.defs.values()) {
      if (def.sanctuary?.durationMs) out[def.id] = def.sanctuary.durationMs;
    }
    return out;
  }

  deriveSanctuaryDialIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.role === "sanctuary" && def.sanctuary?.durationMs) out.push(def.id);
    }
    return out;
  }

  derivePausePreserveIds(): string[] {
    const out: string[] = [];
    for (const def of this.defs.values()) {
      if (def.sanctuary?.pauseOnRemove || def.eggIncubation) out.push(def.id);
    }
    return out;
  }
}

export const cardRegistry = new CardRegistry();
