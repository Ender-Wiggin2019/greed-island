import { useCallback, useEffect, useRef } from "react";

/* Smooth spring-damper 3D tilt + WebGL foil shader frame driver.
 * Performance safeguards:
 * - Sleeps completely (0 RAF loops) whenever settled and not hovering/autoShimmer/showcase.
 * - Throttles WebGL canvas readbacks (~24fps) during idle autoShimmer (e.g. CardDetail)
 *   while maintaining full 60/120fps responsiveness when the user is actively hovering!
 */

const prefersReduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function useSpringTilt({
  enabled = true,
  maxTilt = 16,
  idleWobble = false,
  autoShimmer = false,
  showcase = false,
  baseOpacity = 0,
  phase = 0,
  onFrame = null,
} = {}) {
  const ref = useRef(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const state = useRef({
    px: 50,
    py: 50,
    tx: 50,
    ty: 50,
    vx: 0,
    vy: 0,
    op: baseOpacity,
    top: baseOpacity,
    hovering: false,
    raf: 0,
    lastPaintMs: 0,
  });

  const applyVars = useCallback(
    (el, px, py, op, now = 0, tiltScale = 1, forcePaint = false) => {
      const nx = (px - 50) / 50;
      const ny = (py - 50) / 50;
      const dist = Math.min(1, Math.hypot(nx, ny));
      const rx = -ny * maxTilt * tiltScale;
      const ry = nx * maxTilt * tiltScale;
      const bgx = 37 + (px / 100) * 26;
      const bgy = 37 + (py / 100) * 26;

      el.style.setProperty("--pointer-x", `${px.toFixed(2)}%`);
      el.style.setProperty("--pointer-y", `${py.toFixed(2)}%`);
      el.style.setProperty("--background-x", `${bgx.toFixed(2)}%`);
      el.style.setProperty("--background-y", `${bgy.toFixed(2)}%`);
      el.style.setProperty("--pointer-from-center", dist.toFixed(4));
      el.style.setProperty("--pointer-from-left", (px / 100).toFixed(4));
      el.style.setProperty("--pointer-from-top", (py / 100).toFixed(4));
      el.style.setProperty("--rotate-x", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--rotate-y", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--card-opacity", op.toFixed(3));
      el.style.setProperty("--shadow-x", `${(-ry * 0.85).toFixed(1)}px`);
      el.style.setProperty("--shadow-y", `${(rx * 0.65 + 11).toFixed(1)}px`);

      if (onFrameRef.current) {
        const s = state.current;
        const minInterval = s.hovering ? 16 : 42;
        if (forcePaint || now === 0 || now - s.lastPaintMs >= minInterval) {
          s.lastPaintMs = now;
          onFrameRef.current({
            px: px / 100,
            py: py / 100,
            op,
            time: now * 0.001 + phase,
            hovering: s.hovering,
          });
        }
      }
    },
    [maxTilt, phase],
  );

  const startLoop = useCallback(() => {
    const s = state.current;
    if (s.raf || !enabled || prefersReduced()) return;

    const stiffness = 0.14;
    const damping = 0.74;

    const step = (now) => {
      const el = ref.current;
      if (!el) {
        s.raf = 0;
        return;
      }
      if (document.hidden) {
        s.raf = requestAnimationFrame(step);
        return;
      }

      let tiltScale = 1;
      if (showcase && !s.hovering) {
        const t = now * 0.0014 + phase;
        s.tx = 50 + Math.cos(t) * 34;
        s.ty = 50 + Math.sin(t * 1.3) * 28;
        s.top = 1;
      } else if (autoShimmer && !s.hovering) {
        const t = now * 0.00115 + phase;
        s.tx = 50 + Math.cos(t) * 34;
        s.ty = 50 + Math.sin(t * 1.25) * 24;
        s.top = Math.max(baseOpacity, 0.62 + (Math.sin(t * 1.5) + 1) * 0.15);
        tiltScale = idleWobble ? 0.2 : 0.1;
      } else if (idleWobble && !s.hovering) {
        const t = now * 0.0011 + phase;
        s.tx = 50 + Math.sin(t) * 14;
        s.ty = 50 + Math.cos(t * 0.82) * 11;
        s.top = Math.max(baseOpacity, 0.35 + (Math.sin(t * 1.4) + 1) * 0.18);
      }

      s.vx = (s.vx + (s.tx - s.px) * stiffness) * damping;
      s.vy = (s.vy + (s.ty - s.py) * stiffness) * damping;
      s.px += s.vx;
      s.py += s.vy;
      s.op += (s.top - s.op) * 0.15;

      applyVars(el, s.px, s.py, s.op, now, tiltScale);

      // Once a stationary pointer settles, pointermove/leave will wake us.
      const continuous = !s.hovering && (idleWobble || autoShimmer || showcase);
      const settled =
        !continuous &&
        Math.abs(s.tx - s.px) < 0.08 &&
        Math.abs(s.ty - s.py) < 0.08 &&
        Math.abs(s.vx) < 0.05 &&
        Math.abs(s.vy) < 0.05 &&
        Math.abs(s.top - s.op) < 0.006;

      if (settled) {
        s.px = s.tx;
        s.py = s.ty;
        s.op = s.top;
        applyVars(el, s.px, s.py, s.op, now, 1, true);
        s.raf = 0;
        return;
      }
      s.raf = requestAnimationFrame(step);
    };

    s.raf = requestAnimationFrame(step);
  }, [applyVars, autoShimmer, baseOpacity, enabled, idleWobble, phase, showcase]);

  useEffect(() => {
    const s = state.current;
    const el = ref.current;
    if (!el) return;
    if (!enabled || prefersReduced()) {
      // Static thumbnails use the CSS defaults. Avoid writing a dozen
      // inherited custom properties per card when a book page mounts.
      if (!onFrame && !s.wasActive) return;
      s.wasActive = false;
      applyVars(el, 50, 50, baseOpacity, 0, 0, true);
      return;
    }
    s.wasActive = true;
    if (idleWobble || autoShimmer || showcase) {
      startLoop();
    } else {
      applyVars(el, 50, 50, baseOpacity, 0, 1, true);
    }
    return () => {
      if (s.raf) {
        cancelAnimationFrame(s.raf);
        s.raf = 0;
      }
    };
  }, [applyVars, autoShimmer, baseOpacity, enabled, idleWobble, onFrame, showcase, startLoop]);

  const onPointerMove = useCallback(
    (e) => {
      if (!enabled || prefersReduced()) return;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      const s = state.current;
      s.hovering = true;
      s.tx = x;
      s.ty = y;
      s.top = 1;
      startLoop();
    },
    [enabled, startLoop],
  );

  const onPointerLeave = useCallback(() => {
    const s = state.current;
    s.hovering = false;
    s.tx = 50;
    s.ty = 50;
    s.top = baseOpacity;
    startLoop();
  }, [baseOpacity, startLoop]);

  return {
    ref,
    handlers: enabled
      ? {
          onPointerMove,
          onPointerLeave,
        }
      : {},
  };
}
