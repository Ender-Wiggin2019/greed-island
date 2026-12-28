/* ============================================================================
 * Reusable Behavior Primitive: Timed Charge Accrual (`charge-accrual.ts`)
 *
 * Single mathematically-verified engine for all charge-accruing workbench cards
 * (022, 046, 009, 069, 078, 093, 673, plus snapshot math reused by 006/008/059).
 *
 * Invariants guaranteed by construction:
 *  1. Partial loading progress is ALWAYS preserved on claim when below cap:
 *       nextAccrualAt = hitCap ? now : now - (elapsedMs % intervalMs)
 *  2. Preview and claim share the EXACT same `computeUnitCoins` formula.
 *  3. Offline overflow (`entry.custom.offlineCharges`) stays claimable once and
 *     is cleared atomically on claim without truncating legitimate storage.
 * ============================================================================ */

import type {
  CardDefinition,
  ChargeAccrualBuffView,
  ChargeAccrualEvaluatedView,
} from "../types.ts";
import type {
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetStateEntry,
} from "../../../domain/types.ts";

export interface AccrualSnapshotInput {
  readonly now: number;
  readonly anchor: number;
  readonly baseUnits: number;
  readonly intervalMs: number;
  readonly maxUnits: number;
  readonly stepSize?: number;
}

export interface AccrualSnapshot {
  readonly units: number;
  readonly rawUnits: number;
  readonly hitCap: boolean;
  readonly elapsedMs: number;
  readonly remainderMs: number;
  readonly etaMs: number;
  readonly progressRatio: number;
}

export function computeAccrualInterval(baseMs: number, effectiveSpeed: number, minMs = 30_000): number {
  return Math.max(minMs, Math.round(baseMs / Math.max(0.5, effectiveSpeed)));
}

export function computeAccrualSnapshot(input: AccrualSnapshotInput): AccrualSnapshot {
  const stepSize = Math.max(1, Math.floor(input.stepSize ?? 1));
  const intervalMs = Math.max(1, Math.floor(input.intervalMs));
  const maxUnits = Math.max(1, Math.floor(input.maxUnits));
  const baseUnits = Math.max(0, Math.floor(input.baseUnits));
  const anchor = Number.isFinite(input.anchor) && input.anchor > 0 ? input.anchor : input.now;
  const elapsedMs = Math.max(0, input.now - anchor);
  const completedSteps = Math.floor(elapsedMs / intervalMs);
  const rawUnits = baseUnits + completedSteps * stepSize;
  const units = Math.min(maxUnits, rawUnits);
  const hitCap = rawUnits >= maxUnits;
  const remainderMs = elapsedMs % intervalMs;
  const etaMs = units >= maxUnits ? 0 : intervalMs - remainderMs;
  const progressRatio = units >= maxUnits ? 1 : (units + (remainderMs / intervalMs) * stepSize) / maxUnits;
  return {
    units,
    rawUnits,
    hitCap,
    elapsedMs,
    remainderMs,
    etaMs,
    progressRatio: Math.max(0, Math.min(1, progressRatio)),
  };
}

/**
 * Computes the post-claim `accrualAt` timestamp.
 * When claiming below cap, keeps the in-progress fractional cycle (`elapsedMs % intervalMs`)
 * so claiming never discards an almost-finished charge.
 * When claiming from full cap, resets cleanly to `now`.
 */
export function computePostClaimAnchor(opts: {
  readonly now: number;
  readonly elapsedMs: number;
  readonly intervalMs: number;
  readonly hitCap: boolean;
}): number {
  if (opts.hitCap) return opts.now;
  return opts.now - (Math.max(0, opts.elapsedMs) % Math.max(1, opts.intervalMs));
}

export function computeChargeAccrualCapacity(
  def: CardDefinition,
  buffs: Pick<ChargeAccrualBuffView, "storageCapBonus" | "activeSlotCount">,
  capacityBonus: number,
  entry?: WidgetStateEntry,
): number {
  const cfg = def.chargeAccrual;
  if (!cfg) return 3;
  const solo = Boolean(cfg.soloBaseCap && buffs.activeSlotCount === 1);
  const base = solo ? cfg.soloBaseCap! : cfg.baseCap;
  const online = base + Math.max(0, capacityBonus) + Math.max(0, buffs.storageCapBonus);
  return Math.max(online, Math.min(Number(entry?.charges) || 0, Number(entry?.custom?.offlineCharges) || 0));
}

export function evaluateChargeAccrualView(
  def: CardDefinition,
  ctx: {
    readonly now: number;
    readonly entry: WidgetStateEntry;
    readonly maxCharges: number;
    readonly effectiveSpeed: number;
    readonly effectiveLevel: number;
    readonly effectiveMult: number;
    readonly previewProcMult: number;
    readonly vigorActive: boolean;
    readonly buffs: ChargeAccrualBuffView;
    readonly ownedSet: ReadonlySet<string>;
    readonly formatCoinNote: (previewCoins: number | undefined, vigorActive: boolean) => string;
  },
): ChargeAccrualEvaluatedView {
  const cfg = def.chargeAccrual!;
  const baseManifest = def.widget!;
  const manifest = cfg.formatManifest ? cfg.formatManifest(baseManifest, ctx.maxCharges) : baseManifest;
  const intervalMs = computeAccrualInterval(cfg.intervalMs, ctx.effectiveSpeed);
  const snap = computeAccrualSnapshot({
    now: ctx.now,
    anchor: Number(ctx.entry.accrualAt) || ctx.now,
    baseUnits: Math.max(0, Math.floor(Number(ctx.entry.charges) || 0)),
    intervalMs,
    maxUnits: ctx.maxCharges,
  });

  const { unitCoins } = cfg.computeUnitCoins({
    cardId: def.id,
    effectiveLevel: ctx.effectiveLevel,
    entry: ctx.entry,
    buffs: ctx.buffs,
    ownedSet: ctx.ownedSet,
    mutating: false,
  });

  const ready = snap.units > 0;
  const rawPreviewCoins = ready
    ? Math.round(snap.units * unitCoins * ctx.effectiveMult * ctx.buffs.treasuryCoinMult * ctx.previewProcMult)
    : undefined;
  const previewCoins = rawPreviewCoins;
  const coinNote = ctx.formatCoinNote(previewCoins, ctx.vigorActive);

  const statusLine = cfg.formatStatusLine
    ? cfg.formatStatusLine({
        cardId: def.id,
        charges: snap.units,
        maxCharges: ctx.maxCharges,
        ready,
        coinNote,
        buffs: ctx.buffs,
      })
    : snap.units >= ctx.maxCharges
      ? `存满了 · ${coinNote}`
      : ready
        ? `攒了 ${snap.units} 份 · ${coinNote}`
        : "正在攒第一份";

  return {
    manifest,
    charges: snap.units,
    maxCharges: ctx.maxCharges,
    progressRatio: snap.progressRatio,
    progressLabel: `${snap.units}/${ctx.maxCharges}`,
    ready,
    status: ready ? "ready" : "running",
    statusLine,
    etaMs: snap.etaMs,
    rawPreviewCoins,
    previewCoins,
  };
}

export function executeChargeAccrualClaim(
  def: CardDefinition,
  ctx: {
    readonly now: number;
    readonly entry: WidgetStateEntry;
    readonly maxCharges: number;
    readonly effectiveSpeed: number;
    readonly effectiveLevel: number;
    readonly effectiveMult: number;
    readonly procMult: number;
    readonly doubleProc: boolean;
    readonly buffs: ChargeAccrualBuffView;
    readonly ownedSet: ReadonlySet<string>;
    readonly payload: WidgetInteractionPayload;
    readonly result: WidgetInteractionResult;
  },
): { coins: number; accrued: number } {
  const cfg = def.chargeAccrual!;
  const manifest = def.widget!;
  const intervalMs = computeAccrualInterval(cfg.intervalMs, ctx.effectiveSpeed);
  const snap = computeAccrualSnapshot({
    now: ctx.now,
    anchor: Number(ctx.entry.accrualAt) || ctx.now,
    baseUnits: Math.max(0, Math.floor(Number(ctx.entry.charges) || 0)),
    intervalMs,
    maxUnits: ctx.maxCharges,
  });
  if (snap.units <= 0) {
    throw Object.assign(new Error("产出仍在积蓄中，请稍候领取。"), { code: "NO_CHARGES", status: 409 });
  }

  const { unitCoins, statusSuffix } = cfg.computeUnitCoins({
    cardId: def.id,
    effectiveLevel: ctx.effectiveLevel,
    entry: ctx.entry,
    buffs: ctx.buffs,
    ownedSet: ctx.ownedSet,
    payload: ctx.payload,
    mutating: true,
  });

  const coins = Math.round(snap.units * unitCoins * ctx.effectiveMult * ctx.buffs.treasuryCoinMult * ctx.procMult);
  if (ctx.entry.custom) delete ctx.entry.custom.offlineCharges;
  ctx.entry.charges = 0;
  ctx.entry.accrualAt = computePostClaimAnchor({
    now: ctx.now,
    elapsedMs: snap.elapsedMs,
    intervalMs,
    hitCap: snap.hitCap,
  });

  ctx.result.coinsDelta = coins;
  ctx.result.soundCue = cfg.soundCue ?? "coin";
  ctx.result.statusText = `领取「${manifest.title}」${snap.units} 份产出，入账 +${coins} 金币${ctx.doubleProc ? "（双倍触发！）" : ""}${statusSuffix ?? ""}！`;
  ctx.result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });

  if (cfg.onClaim) {
    const hookOut = cfg.onClaim({
      cardId: def.id,
      title: manifest.title,
      accrued: snap.units,
      maxCap: ctx.maxCharges,
      coins,
      doubleProc: ctx.doubleProc,
      statusSuffix,
      ownedSet: ctx.ownedSet,
      entry: ctx.entry,
    });
    if (hookOut) {
      if (hookOut.statusText) ctx.result.statusText = hookOut.statusText;
      if (hookOut.freePacks) {
        for (const [pid, count] of Object.entries(hookOut.freePacks)) {
          if (count > 0) ctx.result.freePacks[pid] = (ctx.result.freePacks[pid] || 0) + count;
        }
      }
      if (hookOut.extraRewards) {
        ctx.result.rewards.push(...hookOut.extraRewards);
      }
    }
  }

  return { coins, accrued: snap.units };
}
