/* ==========================================================================
 * COIN-FX — the one coin-reward animation of the Book! edition.
 *
 * Every coin gain calls `celebrateCoins({ amount, from })`: coins burst out of
 * `from` (an Element, a DOMRect or `{ x, y }` in viewport pixels), hover, then
 * curve into the HUD purse (`[data-coin-target]`). The purse shows the
 * pre-gain balance and ticks up per arriving coin.
 *
 * Balance contract ("holds"):
 *   - A celebration HOLDS its amount: the purse shows `session.coins - held`.
 *     Register the hold in the same synchronous block that applies the new
 *     balance (or pass `balance` / `addToBalance` and let the purse owner apply
 *     it) so the purse never flashes the post-gain total.
 *   - Holds always end: per arriving coin, when the flight finishes, on
 *     `releaseCoins()`, or after a timeout (rAF stalls in background tabs,
 *     a source element vanished, the stage closed…). The server balance is
 *     never touched — a session refresh mid-flight cannot double count.
 *
 * The DOM/canvas work lives in <CoinFxLayer/> (mounted once in main.jsx),
 * which registers itself as the runner. Without a runner, or under
 * prefers-reduced-motion, gains are credited instantly with one claim sound.
 * ========================================================================== */

import { playCoinClaim } from "./sound";

const listeners = new Set();
const holds = new Map(); // id -> hold
let runner = null;
let seq = 0;

const DEFAULT_HOLD_MS = 5 * 60_000;

function emit(event) {
  for (const fn of [...listeners]) {
    try {
      fn(event);
    } catch {
      /* a broken listener must never block a reward */
    }
  }
}

/** Listen to coin-fx events: { type: "hold" | "credit" | "release", ... }. */
export function subscribeCoinFx(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Coins currently held back from the purse display. */
export function getHeldCoins() {
  let total = 0;
  for (const h of holds.values()) total += h.remaining;
  return total;
}

/** <CoinFxLayer/> registers the canvas runner here. */
export function setCoinFxRunner(fn) {
  runner = fn;
  return () => {
    if (runner === fn) runner = null;
  };
}

export function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/** Number of coin sprites for an amount (never more coins than coins). */
export function coinCountFor(amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return 0;
  return Math.min(n, 22, Math.round(4 + Math.sqrt(n) * 1.2));
}

/** Split `amount` into `count` near-equal integer deltas (sum === amount). */
export function splitCoinAmount(amount, count) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  const c = Math.max(1, Math.min(n || 1, Math.floor(count) || 1));
  const base = Math.floor(n / c);
  let rest = n - base * c;
  return Array.from({ length: c }, () => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return base + extra;
  });
}

function findHold(keyOrId) {
  if (keyOrId == null) return null;
  if (typeof keyOrId === "number") return holds.get(keyOrId) ?? null;
  for (const h of holds.values()) if (h.key === keyOrId) return h;
  return null;
}

function armTimeout(h, ms) {
  if (h.timer) clearTimeout(h.timer);
  h.timer = Number.isFinite(ms) && ms > 0 ? setTimeout(() => finishHold(h, "timeout"), ms) : null;
}

function finishHold(h, reason) {
  if (!holds.has(h.id)) return;
  holds.delete(h.id);
  if (h.timer) clearTimeout(h.timer);
  const released = h.remaining;
  h.remaining = 0;
  emit({ type: "release", id: h.id, key: h.key, amount: h.amount, released, reason });
  const waiters = h.waiters.splice(0);
  waiters.forEach((resolve) => resolve({ amount: h.amount, reason }));
}

/**
 * Hold `amount` back from the purse until a celebration credits it.
 * Use a `key` when the burst starts later (e.g. the starter welcome waits for
 * A-22 to flip): `celebrateCoins({ key })` then adopts the hold.
 * `balance` (post-gain total) or `addToBalance` asks the purse owner to apply
 * the new balance in the same tick. Returns the hold id (or null).
 */
export function holdCoins(amount, { key = null, timeoutMs = DEFAULT_HOLD_MS, balance, addToBalance = false } = {}) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return null;
  if (key != null) {
    const prev = findHold(key);
    if (prev) finishHold(prev, "replaced");
  }
  const h = { id: ++seq, key, amount: n, remaining: n, timer: null, waiters: [] };
  holds.set(h.id, h);
  armTimeout(h, timeoutMs);
  emit({
    type: "hold",
    id: h.id,
    key,
    amount: n,
    balance: Number.isFinite(balance) ? balance : undefined,
    addToBalance: Boolean(addToBalance),
  });
  return h.id;
}

/** Credit what is left of a hold right away (by key or id; no arg = all). */
export function releaseCoins(keyOrId) {
  if (keyOrId === undefined) {
    [...holds.values()].forEach((h) => finishHold(h, "released"));
    return;
  }
  const h = findHold(keyOrId);
  if (h) finishHold(h, "released");
}

export function hasCoinHold(keyOrId) {
  return Boolean(findHold(keyOrId));
}

function credit(h, delta) {
  if (!holds.has(h.id)) return;
  const d = Math.max(0, Math.min(h.remaining, Math.floor(delta) || 0));
  if (d <= 0) return;
  h.remaining -= d;
  emit({ type: "credit", id: h.id, key: h.key, delta: d, remaining: h.remaining });
  if (h.remaining <= 0) finishHold(h, "landed");
}

/** Resolve `from` to a viewport point (center of an element / rect). */
export function resolveCoinPoint(from) {
  if (typeof window === "undefined") return { x: 0, y: 0 };
  const fallback = { x: window.innerWidth / 2, y: window.innerHeight * 0.45 };
  if (!from) return fallback;
  let rect = null;
  if (typeof from.getBoundingClientRect === "function") {
    if (from.isConnected === false) return fallback;
    rect = from.getBoundingClientRect();
  } else if (Number.isFinite(from.left) && Number.isFinite(from.top)) {
    rect = from;
  } else if (Number.isFinite(from.x) && Number.isFinite(from.y)) {
    return { x: from.x, y: from.y };
  }
  if (!rect || !(rect.width > 0 || rect.height > 0)) return fallback;
  return {
    x: rect.left + (rect.width || 0) / 2,
    y: rect.top + (rect.height || 0) / 2,
  };
}

/**
 * Burst coins out of `from` and collect them into the purse.
 *   amount      coins gained (ignored when adopting a keyed hold)
 *   from        Element | DOMRect | {x, y}
 *   key         adopt the hold registered with holdCoins(…, { key })
 *   requireHold with `key`: do nothing when that hold no longer exists
 *   balance / addToBalance  forwarded to the purse owner (see holdCoins)
 *   onArrive(delta, credited, isFinal)  per landed coin
 * Resolves when every coin has landed (or the hold was released / timed out).
 */
export function celebrateCoins({
  amount = 0,
  from = null,
  key = null,
  requireHold = false,
  balance,
  addToBalance = false,
  onArrive = null,
} = {}) {
  let h = key != null ? findHold(key) : null;
  if (!h) {
    if (key != null && requireHold) return Promise.resolve({ amount: 0, reason: "missing" });
    const id = holdCoins(amount, { key, balance, addToBalance, timeoutMs: 15_000 });
    h = id ? holds.get(id) : null;
  }
  if (!h) return Promise.resolve({ amount: 0, reason: "empty" });
  if (h.flying) {
    return new Promise((resolve) => h.waiters.push(resolve));
  }

  const total = h.remaining;
  const done = new Promise((resolve) => h.waiters.push(resolve));
  const origin = resolveCoinPoint(from);
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";

  if (!runner || hidden || prefersReducedMotion()) {
    finishHold(h, "instant");
    onArrive?.(total, total, true);
    playCoinClaim();
    return done;
  }

  h.flying = true;
  const count = coinCountFor(total);
  // Clamp: worst-case flight time plus slack, then credit whatever is left.
  armTimeout(h, 2600 + count * 45 + 2500);
  let credited = 0;
  try {
    runner({
      amount: total,
      count,
      from: origin,
      arrive(delta, isFinal) {
        credited = Math.min(total, credited + delta);
        credit(h, delta);
        onArrive?.(delta, credited, isFinal);
        if (isFinal) finishHold(h, "landed");
      },
      cancel() {
        finishHold(h, "cancelled");
      },
    });
  } catch {
    finishHold(h, "error");
    playCoinClaim();
  }
  return done;
}
