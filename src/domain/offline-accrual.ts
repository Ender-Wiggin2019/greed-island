/**
 * Explicit lifecycle bookkeeping for offline Book! accrual.
 *
 * This module deliberately does not infer a window from legacy `accrualAt`,
 * `updatedAt`, or a wall-clock gap. Old saves therefore never receive an
 * invented offline payout. A caller must first mark the tab/app hidden and
 * later settle that exact persisted window.
 */

export const OFFLINE_ACCRUAL_VERSION = 1;
export const OFFLINE_ACCRUAL_FIELD = "offlineAccrual";

export type OfflineAccrualRecord = {
  version: number;
  offlineSince: number | null;
  lastSettledAt: number | null;
};

export type OfflineWindow = {
  offlineSince: number;
  offlineUntil: number;
  elapsedMs: number;
};

export type OfflineLifecycleResult =
  | { changed: false; phase: "hidden" | "visible"; reason: "already_marked" | "no_window" | "clock_skew"; window: null; record: OfflineAccrualRecord }
  | { changed: true; phase: "hidden"; reason: "marked"; window: null; record: OfflineAccrualRecord }
  | { changed: true; phase: "visible"; reason: "settled"; window: OfflineWindow; record: OfflineAccrualRecord };

type BookStateLike = {
  offlineAccrual?: unknown;
};

function finitePositive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

function safeNow(value: unknown): number | null {
  return finitePositive(value);
}

export function readOfflineAccrual(bookState: BookStateLike | null | undefined): OfflineAccrualRecord {
  const raw = bookState ? (bookState as Record<string, unknown>)[OFFLINE_ACCRUAL_FIELD] : undefined;
  if (!raw || typeof raw !== "object") {
    return { version: OFFLINE_ACCRUAL_VERSION, offlineSince: null, lastSettledAt: null };
  }
  const obj = raw as Record<string, unknown>;
  return {
    version: OFFLINE_ACCRUAL_VERSION,
    offlineSince: finitePositive(obj.offlineSince),
    lastSettledAt: finitePositive(obj.lastSettledAt),
  };
}

function writeRecord(bookState: BookStateLike, record: OfflineAccrualRecord): void {
  (bookState as Record<string, unknown>)[OFFLINE_ACCRUAL_FIELD] = {
    version: OFFLINE_ACCRUAL_VERSION,
    offlineSince: record.offlineSince,
    lastSettledAt: record.lastSettledAt,
  };
}

/** Mark an explicit hidden/background transition. Repeated hide signals are idempotent. */
export function markOffline(bookState: BookStateLike, nowValue: unknown): OfflineLifecycleResult {
  const now = safeNow(nowValue);
  const previous = readOfflineAccrual(bookState);
  if (now == null) {
    return { changed: false, phase: "hidden", reason: "clock_skew", window: null, record: previous };
  }
  if (previous.offlineSince != null && previous.offlineSince <= now) {
    return { changed: false, phase: "hidden", reason: "already_marked", window: null, record: previous };
  }
  const next: OfflineAccrualRecord = {
    version: OFFLINE_ACCRUAL_VERSION,
    offlineSince: now,
    lastSettledAt: previous.lastSettledAt,
  };
  writeRecord(bookState, next);
  return { changed: true, phase: "hidden", reason: "marked", window: null, record: next };
}

/**
 * Consume the one persisted hidden window exactly once. The returned window is
 * input for the widget engine; this function only closes the ledger marker.
 */
export function settleOffline(bookState: BookStateLike, nowValue: unknown): OfflineLifecycleResult {
  const now = safeNow(nowValue);
  const previous = readOfflineAccrual(bookState);
  if (now == null || previous.offlineSince == null) {
    return { changed: false, phase: "visible", reason: "no_window", window: null, record: previous };
  }
  if (previous.offlineSince > now) {
    return { changed: false, phase: "visible", reason: "clock_skew", window: null, record: previous };
  }
  const window: OfflineWindow = {
    offlineSince: previous.offlineSince,
    offlineUntil: now,
    elapsedMs: now - previous.offlineSince,
  };
  const next: OfflineAccrualRecord = {
    version: OFFLINE_ACCRUAL_VERSION,
    offlineSince: null,
    lastSettledAt: now,
  };
  writeRecord(bookState, next);
  return { changed: true, phase: "visible", reason: "settled", window, record: next };
}
