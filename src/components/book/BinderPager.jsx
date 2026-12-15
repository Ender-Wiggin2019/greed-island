import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/react.jsx";
import "../../i18n/dict-ui-book.js";

/* ============================================================================
 * BINDER PAGER — real page turning for the collection half of Book!.
 * Only the current page and its two neighbours are mounted. A turn rotates a
 * whole leaf around its spine edge (rotateY, transform-origin: left) with
 * curl shading on both faces and a cast shadow on the page underneath.
 * Drag / swipe follows the finger and snaps; buttons, keys and wheel animate
 * the same leaf. Everything per-frame writes transform / opacity only.
 * ============================================================================ */

const TURN_MS = 560;
const ease = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function leafOpacity(t) {
  // The leaf dissolves as it lands on the far side (the battle page / off-screen).
  return t < 0.62 ? 1 : Math.max(0, 1 - (t - 0.62) / 0.38);
}

const BinderPager = forwardRef(function BinderPager(
  {
    count,
    index,
    onIndexChange,
    renderPage,
    renderBack,
    canSwipe,
    onTurnStart,
    disabled = false,
    className = "",
    label = "收藏页",
  },
  ref,
) {
  const { t, tx } = useI18n();
  const rootRef = useRef(null);
  const leafRefs = useRef(new Map());
  const castRef = useRef(null);
  const [turn, setTurn] = useState(null); // { dir: 1 | -1 }
  const anim = useRef(null); // { dir, t, raf, gesture }
  const gesture = useRef(null);
  const swallowClick = useRef(false);
  const wheel = useRef({ acc: 0, lockedUntil: 0, timer: 0 });
  const reduced = useRef(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));

  /** t = how far the leaf has turned (0 flat on the right, 1 flipped over to the left). */
  const apply = useCallback((dir, t) => {
    const leaf = leafRefs.current.get(dir > 0 ? index : index - 1);
    if (!leaf) return;
    const angle = -180 * t;
    // A touch of lift so the page bows towards the reader mid-turn.
    const lift = Math.sin(Math.PI * t);
    leaf.style.transform = `rotateY(${angle.toFixed(2)}deg) translateZ(${(lift * 6).toFixed(1)}px)`;
    // Opacity lives on the faces: on the 3D leaf itself it would flatten preserve-3d.
    const op = String(leafOpacity(t));
    for (const face of leaf.children) face.style.opacity = op;
    leaf.style.setProperty("--curl", (t < 0.5 ? t * 1.3 : (1 - t) * 1.3).toFixed(3));
    const cast = castRef.current;
    if (cast) cast.style.opacity = (lift * 0.85).toFixed(3);
  }, [index]);

  const clearInline = useCallback(() => {
    leafRefs.current.forEach((el) => {
      el.style.transform = "";
      for (const face of el.children) face.style.opacity = "";
      el.style.removeProperty("--curl");
    });
    if (castRef.current) castRef.current.style.opacity = "";
  }, []);

  // After the index moves, the leaves have re-roled; drop the inline styles before paint.
  useLayoutEffect(() => {
    clearInline();
    setTurn(null);
  }, [index, clearInline]);

  /** Animate the leaf from t=`from` to t=`to`; `complete` commits the new page. */
  const runTo = useCallback(
    (dir, from, to, complete) => {
      cancelAnimationFrame(anim.current?.raf || 0);
      clearTimeout(anim.current?.safety || 0);
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(state.raf);
        clearTimeout(state.safety);
        anim.current = null;
        if (complete) onIndexChange?.(index + dir);
        else {
          clearInline();
          setTurn(null);
        }
      };
      const state = { dir, raf: 0, safety: 0 };
      if (reduced.current) {
        done();
        return;
      }
      const duration = Math.max(150, TURN_MS * Math.abs(to - from));
      const start = performance.now();
      anim.current = state;
      // Frames can stall (background tab, occluded window): always land the turn.
      state.safety = setTimeout(done, duration + 260);
      // performance.now(), not the rAF timestamp: that one can sit before `start`.
      const step = () => {
        const k = clamp01((performance.now() - start) / duration);
        apply(dir, from + (to - from) * ease(k));
        if (k < 1) state.raf = requestAnimationFrame(step);
        else done();
      };
      state.raf = requestAnimationFrame(step);
    },
    [apply, clearInline, index, onIndexChange],
  );

  const beginTurn = useCallback(
    (dir) => {
      if (disabled || anim.current || turn) return false;
      const target = index + dir;
      if (target < 0 || target >= count) return false;
      setTurn({ dir });
      onTurnStart?.(dir);
      return true;
    },
    [count, disabled, index, onTurnStart, turn],
  );

  // Programmatic turn: mount the turning roles first, then animate next frame.
  const pendingTurn = useRef(null);
  const turnBy = useCallback(
    (dir) => {
      if (!beginTurn(dir)) return false;
      pendingTurn.current = dir;
      return true;
    },
    [beginTurn],
  );
  useLayoutEffect(() => {
    if (!turn || pendingTurn.current == null) return;
    const dir = pendingTurn.current;
    pendingTurn.current = null;
    // prev: the leaf starts flipped over on the left and comes back
    apply(dir, dir > 0 ? 0 : 1);
    runTo(dir, dir > 0 ? 0 : 1, dir > 0 ? 1 : 0, true);
  }, [turn, apply, runTo]);

  useImperativeHandle(ref, () => ({ turn: turnBy, busy: () => Boolean(anim.current || turn) }), [turnBy, turn]);

  useEffect(() => () => {
    cancelAnimationFrame(anim.current?.raf || 0);
    clearTimeout(anim.current?.safety || 0);
    gesture.current?.stop?.();
  }, []);

  /* ---------- Finger / mouse drag ---------- */
  const onPointerDown = (e) => {
    if (disabled || anim.current || turn || e.button > 0 || !e.isPrimary) return;
    // Mouse on a card = card drag (handled by the stage). Touch can swipe anywhere.
    if (e.pointerType === "mouse" && e.target.closest?.("[data-card-drag]")) return;
    if (e.target.closest?.("input, select, textarea, [data-no-swipe]")) return;
    const rect = rootRef.current.getBoundingClientRect();
    const g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, w: rect.width, dir: 0, started: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    gesture.current = g;
    const move = (ev) => {
      if (ev.pointerId !== g.id) return;
      const dx = ev.clientX - g.x0;
      const dy = ev.clientY - g.y0;
      if (!g.started) {
        if (canSwipe && !canSwipe()) return stop();
        if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.15) {
          if (Math.abs(dy) > 14) stop();
          return;
        }
        const dir = dx < 0 ? 1 : -1;
        const target = index + dir;
        if (target < 0 || target >= count) {
          g.edge = true; // nothing to turn to — tiny rubber band on the current page
        } else {
          g.dir = dir;
          setTurn({ dir });
          onTurnStart?.(dir);
        }
        g.started = true;
        swallowClick.current = true;
      }
      ev.preventDefault?.();
      const now = performance.now();
      const dt = Math.max(1, now - g.lastT);
      g.v = (ev.clientX - g.lastX) / dt;
      g.lastX = ev.clientX;
      g.lastT = now;
      if (g.edge) {
        const cur = leafRefs.current.get(index);
        if (cur) cur.style.transform = `rotateY(${(Math.max(-1, Math.min(1, -dx / g.w)) * 9).toFixed(2)}deg)`;
        return;
      }
      const t = g.dir > 0 ? clamp01(-dx / (g.w * 1.05)) : clamp01(1 - dx / (g.w * 1.05));
      g.t = t;
      apply(g.dir, t);
    };
    const up = (ev) => {
      if (ev.pointerId !== g.id) return;
      stop();
      if (!g.started) return;
      if (g.edge) {
        const cur = leafRefs.current.get(index);
        if (cur) {
          cur.style.transition = "transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1)";
          cur.style.transform = "";
          setTimeout(() => { cur.style.transition = ""; }, 260);
        }
        return;
      }
      const t = g.t ?? (g.dir > 0 ? 0 : 1);
      const flick = g.dir > 0 ? g.v < -0.45 : g.v > 0.45;
      const back = g.dir > 0 ? g.v > 0.45 : g.v < -0.45;
      const progressed = g.dir > 0 ? t : 1 - t;
      const complete = !back && (flick || progressed > 0.32);
      const to = complete ? (g.dir > 0 ? 1 : 0) : g.dir > 0 ? 0 : 1;
      runTo(g.dir, t, to, complete);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (gesture.current === g) gesture.current = null;
    };
    g.stop = stop;
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const onClickCapture = (e) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };
  useEffect(() => {
    const clear = () => setTimeout(() => { swallowClick.current = false; }, 0);
    window.addEventListener("pointerup", clear);
    return () => window.removeEventListener("pointerup", clear);
  }, []);

  /* ---------- Wheel (desktop trackpads / mice) ---------- */
  const onWheel = (e) => {
    if (disabled) return;
    const w = wheel.current;
    const now = performance.now();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    clearTimeout(w.timer);
    w.timer = setTimeout(() => { w.acc = 0; }, 200);
    if (now < w.lockedUntil) {
      w.lockedUntil = now + 220; // swallow trackpad inertia
      return;
    }
    w.acc += delta;
    if (Math.abs(w.acc) > 46) {
      const dir = w.acc > 0 ? 1 : -1;
      w.acc = 0;
      if (turnBy(dir)) w.lockedUntil = now + TURN_MS + 120;
    }
  };

  /* ---------- Leaves ---------- */
  const roles = [];
  for (let i = Math.max(0, index - 1); i <= Math.min(count - 1, index + 1); i += 1) {
    let role = i < index ? "prev" : i > index ? "next" : "cur";
    let live = role === "cur";
    let z = role === "cur" ? 2 : 1;
    if (turn?.dir > 0) {
      if (role === "cur") { role = "turning"; z = 3; }
      if (role === "next") live = true;
    } else if (turn?.dir < 0) {
      if (role === "prev") { role = "turning"; live = true; z = 3; }
    }
    roles.push({ i, role, live: live || role === "turning", z });
  }

  return (
    <div
      ref={rootRef}
      className={`gb-pager ${turn ? "is-turning" : ""} ${className}`}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      onWheel={onWheel}
      role="region"
      aria-roledescription={t("翻页书")}
      aria-label={t("{label} · 第 {page} / {count} 页", { label: tx(label), page: index + 1, count })}
    >
      {roles.map(({ i, role, live, z }) => (
        <div
          key={i}
          ref={(el) => {
            if (el) leafRefs.current.set(i, el);
            else leafRefs.current.delete(i);
          }}
          className={`gb-leaf is-${role}${live ? " is-live" : ""}`}
          style={{ zIndex: z }}
          aria-hidden={role === "cur" ? undefined : true}
          inert={role === "cur" ? undefined : true}
        >
          <div className="gb-leaf-face is-front">
            {renderPage(i)}
            <i className="gb-leaf-curl" aria-hidden="true" />
          </div>
          <div className="gb-leaf-face is-back" aria-hidden="true">
            {renderBack?.(i)}
            <i className="gb-leaf-curl" aria-hidden="true" />
          </div>
        </div>
      ))}
      <i ref={castRef} className="gb-pager-cast" aria-hidden="true" />
    </div>
  );
});

export default BinderPager;
