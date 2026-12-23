/* ============================================================================
 * 画质 — one per-device rendering tier for every heavy card stage.
 *
 *   high      every effect: nested 3D, blended foil layers, blurred shadows
 *   balanced  same choreography, no nested 3D / blend / mask / blur layers
 *   low       flat cards: a 2D flip, no particles, static stereo art
 *
 * "auto" starts from what the device reports and only ever steps down.
 * When a phone runs out of GPU memory the compositor drops tiles silently: a
 * page cannot read that back. So phones start at `balanced`, and the monitor
 * below reacts to the signals a page *can* see (long frame gaps and lost
 * canvas contexts). A tier picked by the player always wins.
 * ========================================================================== */
import { useSyncExternalStore } from "react";
import { prefersLightRendering } from "./opening-render.js";

const KEY = "greed-island:render-quality:v2";
// A lowered automatic tier is retried after this long (new browser, new phone
// restored from the same profile, a one-off overheated afternoon).
export const AUTO_MEMORY_MS = 30 * 24 * 60 * 60 * 1000;

const LEVELS = ["low", "balanced", "high"];

export const RENDER_QUALITIES = Object.freeze([
  Object.freeze({ id: "auto", label: "自动" }),
  Object.freeze({ id: "high", label: "精美" }),
  Object.freeze({ id: "balanced", label: "均衡" }),
  Object.freeze({ id: "low", label: "流畅" }),
]);

export const renderQualityLabel = (id) => RENDER_QUALITIES.find((q) => q.id === id)?.label || "";

/** Starting tier for this device. Never keyed on the browser brand. */
export function deviceRenderQuality(view = globalThis.window, nav = globalThis.navigator) {
  if (!view) return "high";
  if (nav?.deviceMemory > 0 && nav.deviceMemory <= 2) return "low";
  if (prefersLightRendering(view, nav)) return "balanced";
  const width = view.innerWidth || view.screen?.width || 0;
  const height = view.innerHeight || view.screen?.height || 0;
  // The short edge catches a phone held sideways; a short desktop window has
  // a fine pointer and keeps the full effects.
  const touch = Boolean(view.matchMedia?.("(pointer: coarse)")?.matches);
  const phone = (width > 0 && width <= 760) || (touch && height > 0 && height <= 600);
  return phone ? "balanced" : "high";
}

/** Judge one animation window by how much of it was spent inside long frames,
 * so a 30 fps battery saver never counts as jank. */
export function judgeFrames(gaps) {
  // A gap this long means the page was suspended, not that a frame was slow.
  const list = (gaps || []).filter((gap) => gap > 0 && gap < 2000);
  const total = list.reduce((sum, gap) => sum + gap, 0);
  if (total < 400) return { verdict: "unknown", p95: 0, max: 0, frames: list.length };
  const sorted = list.slice().sort((a, b) => a - b);
  // Sustained, not one long stall: a first decode or a garbage collection can
  // take half a second on a phone that draws everything else smoothly.
  const sustained = (limit, part) => {
    const slow = list.filter((gap) => gap >= limit);
    return slow.length >= 4 && slow.reduce((sum, gap) => sum + gap, 0) >= total * part;
  };
  const verdict = sustained(120, 0.4) ? "bad" : sustained(50, 0.3) ? "poor" : "ok";
  return {
    verdict,
    p95: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    max: Math.round(sorted[sorted.length - 1]),
    frames: list.length,
  };
}

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function createRenderQuality({
  storage = browserStorage(),
  device = () => deviceRenderQuality(),
  now = () => Date.now(),
} = {}) {
  const listeners = new Set();
  let base = null;
  const strikes = new Map(); // per source: smooth idle art must not excuse a slow flip
  let { preference, lowered } = read();
  let level = null;

  function read() {
    const fresh = { preference: "auto", lowered: null };
    try {
      const saved = JSON.parse(storage?.getItem(KEY) || "null");
      if (!saved) return fresh;
      if (RENDER_QUALITIES.some((q) => q.id === saved.preference)) fresh.preference = saved.preference;
      const low = saved.lowered;
      if (low && LEVELS.includes(low.to) && now() - low.at < AUTO_MEMORY_MS) {
        fresh.lowered = { to: low.to, at: Number(low.at), reason: String(low.reason || ""), p95: Number(low.p95) || 0 };
      }
      return fresh;
    } catch {
      return fresh;
    }
  }

  function write() {
    try {
      storage?.setItem(KEY, JSON.stringify({ preference, lowered }));
    } catch {
      /* private browsing: keep it for this session only */
    }
  }

  function resolve() {
    if (preference !== "auto") return preference;
    base ??= device();
    return LEVELS[Math.min(LEVELS.indexOf(base), lowered ? LEVELS.indexOf(lowered.to) : 2)];
  }

  function get() {
    level ??= resolve();
    return level;
  }

  function changed() {
    level = resolve();
    listeners.forEach((fn) => fn());
  }

  function stepDown(reason, p95 = 0) {
    const index = LEVELS.indexOf(get());
    if (preference !== "auto" || index <= 0) return false;
    strikes.clear();
    lowered = { to: LEVELS[index - 1], at: now(), reason, p95 };
    write();
    changed();
    return true;
  }

  function strike(source, weight, p95) {
    const count = Math.max(0, (strikes.get(source) || 0) + weight);
    strikes.set(source, count);
    return count >= 2 && stepDown(source, p95);
  }

  return {
    get,
    getPreference: () => preference,
    /** Everything the settings dialog and the self-check page show. */
    status: () => ({
      preference,
      level: get(),
      device: base ?? (base = device()),
      lowered: preference === "auto" ? lowered : null,
    }),
    setPreference(id) {
      if (!RENDER_QUALITIES.some((q) => q.id === id) || id === preference) return;
      preference = id;
      // Coming back to 自动 measures this device afresh.
      lowered = null;
      strikes.clear();
      write();
      changed();
    },
    /** The saved choice was just restored from the cloud. */
    reload() {
      ({ preference, lowered } = read());
      changed();
    },
    /** One measured animation. `at` is the tier it was actually drawn with. */
    reportFrames(gaps, source = "frames", at = get()) {
      const result = judgeFrames(gaps);
      if (result.verdict === "unknown" || at !== get()) return result;
      strike(source, { ok: -1, poor: 1, bad: 2 }[result.verdict], result.p95);
      return result;
    },
    /** The browser took a canvas away. A 2D canvas is only lost with the GPU
     * process; one WebGL loss may just be another page part using too many. */
    reportContextLost: (source = "canvas") => strike(source + "-lost", source === "webgl" ? 1 : 2, 0),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const renderQuality = createRenderQuality();

// A plain CSS hook for effects that no component owns.
if (globalThis.document?.documentElement) {
  const mark = () => { document.documentElement.dataset.renderQuality = renderQuality.get(); };
  mark();
  renderQuality.subscribe(mark);
}

export const getRenderQuality = renderQuality.get;
export const setRenderPreference = renderQuality.setPreference;

export function useRenderQuality() {
  return useSyncExternalStore(renderQuality.subscribe, renderQuality.get, renderQuality.get);
}

export function useRenderPreference() {
  return useSyncExternalStore(renderQuality.subscribe, renderQuality.getPreference, renderQuality.getPreference);
}

/** Browsers also drop contexts of background tabs; that says nothing about
 * how well this device draws. */
export function reportContextLost(source) {
  if (globalThis.document?.hidden) return false;
  return renderQuality.reportContextLost(source);
}

/** Sample frame gaps until the returned function is called. */
export function watchFrames(source, at = getRenderQuality(), store = renderQuality) {
  const gaps = [];
  let last = 0;
  let interrupted = document.hidden;
  let raf = requestAnimationFrame(function tick(now) {
    if (last) gaps.push(now - last);
    last = now;
    raf = requestAnimationFrame(tick);
  });
  const onHidden = () => { interrupted = true; };
  document.addEventListener("visibilitychange", onHidden);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", onHidden);
    if (!interrupted) store.reportFrames(gaps, source, at);
  };
}
