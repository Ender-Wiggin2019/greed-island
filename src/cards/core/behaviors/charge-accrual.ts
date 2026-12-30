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

import { productionStrength } from "../../../domain/effect-scaling.ts";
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
import {
  clearChargeAccrualLedger,
  readChargeAccrualLedger,
} from "../../../domain/accrual-ledger.ts";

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

export function computeAccrualInterval(baseMs: number, effectiveSpeed: number, minMs = 1_000): number {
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

interface AccrualClaimSplit {
  readonly totalUnits: number;
  readonly claimUnits: number;
  /** Old-layout units consumed by this claim. */
  readonly pendingClaimUnits: number;
  /** Current-layout units consumed by this claim. */
  readonly liveClaimUnits: number;
  readonly pendingClaimCoins: number;
  readonly liveClaimCoins: number;
  readonly liveRemainderUnits: number;
}

/**
 * Combines old-layout fractional output with current-layout progress without
 * making a half-charge independently claimable.  Current progress is consumed
 * first so a full current storage cap never turns into a new over-cap cycle;
 * any old-layout remainder stays in the value ledger.
 */
function splitAccrualClaim(opts: {
  pendingUnits: number;
  pendingCoins: number;
  liveUnits: number;
  liveCoinPerUnit: number;
}): AccrualClaimSplit {
  const pendingUnits = Math.max(0, Number(opts.pendingUnits) || 0);
  const pendingCoins = Math.max(0, Number(opts.pendingCoins) || 0);
  const liveUnits = Math.max(0, Number(opts.liveUnits) || 0);
  const liveCoinPerUnit = Math.max(0, Number(opts.liveCoinPerUnit) || 0);
  const totalUnits = pendingUnits + liveUnits;
  const claimUnits = Math.floor(totalUnits + 1e-9);
  const liveClaimUnits = Math.min(liveUnits, claimUnits);
  const pendingClaimUnits = Math.min(
    pendingUnits,
    Math.max(0, claimUnits - liveClaimUnits),
  );
  const pendingClaimCoins = pendingUnits > 0
    ? pendingCoins * (pendingClaimUnits / pendingUnits)
    : 0;
  return {
    totalUnits,
    claimUnits,
    pendingClaimUnits,
    liveClaimUnits,
    pendingClaimCoins,
    liveClaimCoins: liveClaimUnits * liveCoinPerUnit,
    liveRemainderUnits: Math.max(0, liveUnits - liveClaimUnits),
  };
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

  const ledger = readChargeAccrualLedger(ctx.entry);
  const pendingUnits = ledger?.units || 0;
  const pendingCoins = ledger?.coins || 0;
  // Old-layout value occupies the same storage budget.  A swap cannot create
  // a second full warehouse while its first one remains unclaimed.
  const liveCapacity = Math.max(0, ctx.maxCharges - pendingUnits);
  const liveUnits = Math.min(
    liveCapacity,
    Math.max(0, Math.floor(Number(ctx.entry.charges) || 0) + snap.elapsedMs / intervalMs),
  );
  const liveCoinPerUnit = unitCoins * productionStrength(ctx.effectiveMult, ctx.buffs.treasuryCoinMult, true, ctx.buffs.treasuryPenalty);
  const split = splitAccrualClaim({ pendingUnits, pendingCoins, liveUnits, liveCoinPerUnit });
  const rawPreviewBase = split.claimUnits > 0
    ? split.pendingClaimCoins + split.liveClaimCoins
    : undefined;
  const rawPreviewCoins = rawPreviewBase != null && rawPreviewBase > 0
    ? Math.round(rawPreviewBase * ctx.previewProcMult)
    : undefined;
  const ready = split.claimUnits > 0 && rawPreviewCoins != null && rawPreviewCoins > 0;
  const previewCoins = rawPreviewCoins;
  const coinNote = ctx.formatCoinNote(previewCoins, ctx.vigorActive);
  const displayCharges = Math.max(0, Math.floor(split.totalUnits + 1e-9));

  const statusLine = cfg.formatStatusLine
    ? cfg.formatStatusLine({
        cardId: def.id,
        charges: displayCharges,
        maxCharges: Math.max(ctx.maxCharges, displayCharges),
        ready,
        coinNote,
        buffs: ctx.buffs,
      })
    : split.totalUnits >= ctx.maxCharges
      ? `存满了 · ${coinNote}`
      : ready
        ? `攒了 ${displayCharges} 份 · ${coinNote}`
        : "正在攒第一份";

  return {
    manifest,
    charges: displayCharges,
    // A smaller layout never destroys storage that was earned before the swap.
    maxCharges: Math.max(ctx.maxCharges, displayCharges),
    progressRatio: split.totalUnits >= ctx.maxCharges
      ? 1
      : Math.max(0, Math.min(1, split.totalUnits / ctx.maxCharges)),
    progressLabel: `${displayCharges}/${Math.max(ctx.maxCharges, displayCharges)}`,
    ready,
    status: ready ? "ready" : "running",
    statusLine,
    // A ready unit can coexist with a running second unit. Display its ETA too.
    etaMs: displayCharges >= ctx.maxCharges
      ? 0
      : Math.max(0, Math.ceil((displayCharges + 1 - split.totalUnits) * intervalMs - 1e-6)),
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
  const ledger = readChargeAccrualLedger(ctx.entry);
  const pendingUnits = ledger?.units || 0;
  const pendingCoins = ledger?.coins || 0;
  const baseUnits = Math.max(0, Math.floor(Number(ctx.entry.charges) || 0));
  const liveCapacity = Math.max(0, ctx.maxCharges - pendingUnits);
  const liveUnits = Math.min(liveCapacity, baseUnits + snap.elapsedMs / intervalMs);
  const unitsOnlySplit = splitAccrualClaim({
    pendingUnits,
    pendingCoins,
    liveUnits,
    liveCoinPerUnit: 0,
  });
  if (unitsOnlySplit.claimUnits <= 0) {
    throw Object.assign(new Error("产出仍在积蓄中，请稍候领取。"), { code: "NO_CHARGES", status: 409 });
  }

  // Keep the normal mutating hook semantics (069's streak, 046's status note)
  // even when this claim consists only of an old-layout ledger.  Its current
  // unit value is used only for live units; ledger coins already carry the old
  // layout's effective multiplier and treasury value.
  const { unitCoins, statusSuffix } = cfg.computeUnitCoins({
    cardId: def.id,
    effectiveLevel: ctx.effectiveLevel,
    entry: ctx.entry,
    buffs: ctx.buffs,
    ownedSet: ctx.ownedSet,
    payload: ctx.payload,
    mutating: true,
  });

  const liveCoinPerUnit = unitCoins * productionStrength(ctx.effectiveMult, ctx.buffs.treasuryCoinMult, true, ctx.buffs.treasuryPenalty);
  const split = splitAccrualClaim({ pendingUnits, pendingCoins, liveUnits, liveCoinPerUnit });
  const claimCoinMult = Math.max(0.01, Number(cfg.claimCoinMult?.({ payload: ctx.payload })) || 1);
  const coins = Math.round((split.liveClaimCoins + split.pendingClaimCoins * claimCoinMult) * ctx.procMult);
  if (coins <= 0) {
    throw Object.assign(new Error("产出仍在积蓄中，请稍候领取。"), { code: "NO_CHARGES", status: 409 });
  }
  const accrued = split.claimUnits;
  if (ctx.entry.custom) delete ctx.entry.custom.offlineCharges;
  ctx.entry.charges = 0;
  const remainingLedgerUnits = Math.max(0, pendingUnits - split.pendingClaimUnits);
  const remainingLedgerCoins = Math.max(0, pendingCoins - split.pendingClaimCoins);
  clearChargeAccrualLedger(ctx.entry);
  if (remainingLedgerUnits > 1e-9 && remainingLedgerCoins > 1e-9) {
    ctx.entry.accrualLedger = {
      version: 1,
      units: remainingLedgerUnits,
      coins: remainingLedgerCoins,
    };
  }
  ctx.entry.accrualAt = split.liveRemainderUnits > 1e-9
    ? ctx.now - split.liveRemainderUnits * intervalMs
    : ctx.now;

  ctx.result.coinsDelta = coins;
  ctx.result.soundCue = cfg.soundCue ?? "coin";
  const unitText = Number.isInteger(accrued) ? String(accrued) : accrued.toFixed(3).replace(/0+$/u, "").replace(/\.$/u, "");
  ctx.result.statusText = `领取「${manifest.title}」${unitText} 份产出，入账 +${coins} 金币${ctx.doubleProc ? "（双倍触发！）" : ""}${statusSuffix ?? ""}！`;
  ctx.result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });

  if (cfg.onClaim) {
    const hookOut = cfg.onClaim({
      cardId: def.id,
      title: manifest.title,
      accrued,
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

  return { coins, accrued };
}
