/* ============================================================================
 * 开包播报速度 — a per-device preference (settings dialog).
 *
 * The opening stage divides every choreography timer by the rate and sets
 * the same playbackRate on its CSS animations, so ×2 / ×4 keep the beats in
 * sync instead of cutting any of them.
 * ========================================================================== */
import { useSyncExternalStore } from "react";

const KEY = "greed-island:opening-speed:v2";

export const OPENING_SPEEDS = Object.freeze([
  Object.freeze({ id: "normal", rate: 1.2, label: "标准" }),
  Object.freeze({ id: "fast", rate: 2, label: "快速 ×2" }),
  Object.freeze({ id: "turbo", rate: 4, label: "极速 ×4" }),
]);

const listeners = new Set();
let current = read();

function read() {
  try {
    const value = globalThis.localStorage?.getItem(KEY);
    return OPENING_SPEEDS.some((s) => s.id === value) ? value : "normal";
  } catch {
    return "normal";
  }
}

export function getOpeningSpeed() {
  return current;
}

export function openingRateOf(id) {
  return OPENING_SPEEDS.find((s) => s.id === id)?.rate || 1;
}

export function setOpeningSpeed(id) {
  if (!OPENING_SPEEDS.some((s) => s.id === id) || id === current) return;
  current = id;
  try {
    globalThis.localStorage?.setItem(KEY, id);
  } catch {
    /* private browsing: keep it for this session only */
  }
  listeners.forEach((fn) => fn());
}

/** The saved choice was just restored from the cloud. */
export function reloadOpeningSpeed() {
  current = read();
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useOpeningSpeed() {
  return useSyncExternalStore(subscribe, getOpeningSpeed, getOpeningSpeed);
}
