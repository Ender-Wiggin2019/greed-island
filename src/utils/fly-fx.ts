/* ============================================================================
 * FLY-FX — Unified non-coin reward flight feedback for Greed Island v2
 *
 * Coins always fly through src/utils/coin-fx.js (`celebrateCoins`).
 * All other rewards fly through here so every player action has tangible
 * physical destination feedback:
 *   - progress -> top [data-event-target] (旅途进度条波纹)
 *   - luck     -> [data-luck-target] (幸运存折刻度)
 *   - spell    -> [data-spell-target] (底部咒语袋)
 *   - pack     -> [data-counter-target] (卡包柜台角标)
 *   - exp      -> widget tile Lv.UP stamp pop
 *   - buff     -> [data-buff-target] (顶部 Buff 徽章条)
 * ============================================================================ */

export type FlyRewardKind = "progress" | "luck" | "spell" | "pack" | "exp" | "buff";

export interface FlyRewardEvent {
  id: number;
  kind: FlyRewardKind;
  amount: number;
  label: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

type FlyListener = (event: FlyRewardEvent) => void;

const listeners = new Set<FlyListener>();
let seq = 0;

const DEFAULT_TARGETS: Record<FlyRewardKind, string> = {
  progress: "[data-event-target]",
  luck: "[data-luck-target]",
  spell: "[data-spell-target]",
  pack: "[data-counter-target]",
  buff: "[data-buff-target]",
  exp: "[data-workbench-target]",
};

export function subscribeFlyFx(listener: FlyListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resolveElementPoint(
  source: Element | DOMRect | { x: number; y: number } | null | undefined,
  fallback?: { x: number; y: number },
): { x: number; y: number } {
  const winW = typeof window !== "undefined" ? window.innerWidth : 390;
  const winH = typeof window !== "undefined" ? window.innerHeight : 844;
  const defaultPt = fallback ?? { x: winW / 2, y: winH * 0.5 };
  if (!source) return defaultPt;
  if ("getBoundingClientRect" in source && typeof source.getBoundingClientRect === "function") {
    const rect = source.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    return defaultPt;
  }
  if ("left" in source && "top" in source && Number.isFinite(source.left) && Number.isFinite(source.top)) {
    return {
      x: source.left + ((source as DOMRect).width || 0) / 2,
      y: source.top + ((source as DOMRect).height || 0) / 2,
    };
  }
  if ("x" in source && "y" in source && Number.isFinite(source.x) && Number.isFinite(source.y)) {
    return { x: source.x, y: source.y };
  }
  return defaultPt;
}

export function flyReward(options: {
  kind: FlyRewardKind;
  amount?: number;
  label?: string;
  from?: Element | DOMRect | { x: number; y: number } | null;
  toSelector?: string;
}): FlyRewardEvent {
  const { kind, amount = 1, label = "", from = null, toSelector } = options;
  const winW = typeof window !== "undefined" ? window.innerWidth : 390;
  const winH = typeof window !== "undefined" ? window.innerHeight : 844;
  const start = resolveElementPoint(from, { x: winW / 2, y: winH * 0.56 });
  let end = { x: winW / 2, y: 56 };
  if (typeof document !== "undefined") {
    const selector = toSelector || DEFAULT_TARGETS[kind];
    const targetEl = selector ? document.querySelector(selector) : null;
    if (targetEl) {
      end = resolveElementPoint(targetEl, end);
    } else if (kind === "exp") {
      end = { x: start.x, y: Math.max(40, start.y - 44) };
    } else if (kind === "spell") {
      end = { x: winW * 0.72, y: winH - 56 };
    }
  }
  const event: FlyRewardEvent = {
    id: ++seq,
    kind,
    amount,
    label,
    from: start,
    to: end,
  };
  for (const fn of [...listeners]) {
    try {
      fn(event);
    } catch {
      /* never break gameplay flow on decorative animation errors */
    }
  }
  return event;
}
