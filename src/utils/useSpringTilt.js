import { useCallback, useEffect, useRef } from "react";

/* Smooth spring-damper 3D tilt + WebGL foil shader frame driver.
 * Supports:
 * - autoShimmer: automatic living light sweep across foil shader & specular vars
 *   with only a whisper-soft tilt (or zero tilt) so high-rarity cards naturally glisten
 *   without requiring a manual toggle button!
 * - Sleeps completely (0 RAF loops) when settled and not in idle/shimmer/showcase mode.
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
  });

  const applyVars = useCallback(
    (el, px, py, op, now = 0, tiltScale = 1) => {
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
        onFrameRef.current({
          px: px / 100,
          py: py / 100,
          op,
          time: now * 0.001 + phase,
          hovering: state.current.hovering,
        });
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
        // Automatic living sheen across foil without distracting heavy card rocking
        const t = now * 0.00115 + phase;
        s.tx = 50 + Math.cos(t) * 36;
        s.ty = 50 + Math.sin(t * 1.27) * 26;
        s.top = Math.max(baseOpacity, 0.62 + (Math.sin(t * 1.6) + 1) * 0.16);
        tiltScale = idleWobble ? 0.24 : 0.12;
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

      const continuous = idleWobble || autoShimmer || showcase;
      const settled =
        !s.hovering &&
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
        applyVars(el, s.px, s.py, s.op, now, 1);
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
      applyVars(el, 50, 50, baseOpacity, 0, 0);
      return;
    }
    if (idleWobble || autoShimmer || showcase) {
      startLoop();
    } else {
      applyVars(el, 50, 50, baseOpacity, 0, 1);
    }
    return () => {
      if (s.raf) {
        cancelAnimationFrame(s.raf);
        s.raf = 0;
      }
    };
  }, [applyVars, autoShimmer, baseOpacity, enabled, idleWobble, showcase, startLoop]);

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
