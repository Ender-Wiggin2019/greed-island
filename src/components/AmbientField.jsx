import React, { useEffect, useImperativeHandle, useRef } from "react";

/* Performance-tuned ambient island sparkles (flat four-point stars + bubbles):
 * - Caps DPR at 1.5 and renders at 30fps
 * - Automatically pauses when tab is hidden or `paused` prop is true (e.g. during modal/opening)
 */
export function AmbientField({ paused = false }) {
  const canvasRef = useRef(null);
  const pausedRef = useRef(paused);
  const syncPlayRef = useRef(null);
  pausedRef.current = paused;

  useEffect(() => {
    syncPlayRef.current?.();
  }, [paused]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let raf = 0;
    let lastDraw = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    canvas.addEventListener("contextrestored", resize);

    const count = Math.min(34, Math.max(16, Math.floor((width * height) / 48000)));
    const motes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.34,
      vy: -(0.18 + Math.random() * 0.45),
      alpha: 0.14 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      kind: Math.random() > 0.55 ? "star" : "dot",
      color: ["255, 246, 224", "255, 210, 63", "143, 245, 232", "255, 143, 200"][Math.floor(Math.random() * 4)],
      spin: Math.random() * Math.PI,
    }));
    const star = (x, y, r, rot) => {
      const k = r * 0.28;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -r); ctx.lineTo(k, -k); ctx.lineTo(r, 0); ctx.lineTo(k, k);
      ctx.lineTo(0, r); ctx.lineTo(-k, k); ctx.lineTo(-r, 0); ctx.lineTo(-k, -k);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const draw = (t) => {
      raf = 0;
      if (document.hidden || pausedRef.current) return;
      raf = requestAnimationFrame(draw);
      if (t - lastDraw < 33) return; // ~30fps cap for ultra-low GPU overhead
      lastDraw = t;

      ctx.clearRect(0, 0, width, height);
      for (const m of motes) {
        m.x += m.vx + Math.sin(t * 0.0007 + m.phase) * 0.18;
        m.y += m.vy;
        if (m.y < -12) {
          m.y = height + 12;
          m.x = Math.random() * width;
        }
        if (m.x < -12) m.x = width + 12;
        if (m.x > width + 12) m.x = -12;

        const twinkle = 0.55 + 0.45 * Math.sin(t * 0.002 + m.phase);
        const a = m.alpha * twinkle;
        ctx.fillStyle = `rgba(${m.color}, ${a.toFixed(3)})`;
        if (m.kind === "star") {
          star(m.x, m.y, m.r * 2.6, m.spin + t * 0.0004);
        } else {
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const syncPlay = () => {
      const active = !document.hidden && !pausedRef.current;
      if (active && !raf) {
        raf = requestAnimationFrame(draw);
      } else if (!active && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    syncPlayRef.current = syncPlay;
    document.addEventListener("visibilitychange", syncPlay);
    syncPlay();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      syncPlayRef.current = null;
      document.removeEventListener("visibilitychange", syncPlay);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("contextrestored", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-field" aria-hidden="true" />;
}

/* Interactive burst particle, shockwave ring & implosion vortex canvas for pack tearing & dramatic reveals.
 * Sleeps completely (0 RAF loops!) whenever particles & rings arrays are empty.
 */
export const BurstCanvas = React.forwardRef(function BurstCanvas({ className = "", lightweight = false, off = false }, ref) {
  const particleLimit = lightweight ? 120 : 480;
  const canvasRef = useRef(null);
  const particlesRef = useRef([]);
  const ringsRef = useRef([]);
  const rafRef = useRef(0);
  const startLoopRef = useRef(null);

  const sizeRef = useRef({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (off) {
      // 流畅: no particles, and no full-screen bitmap behind the cards.
      canvas.width = canvas.height = 0;
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, lightweight ? 1 : 1.5);
      sizeRef.current.width = rect.width;
      sizeRef.current.height = rect.height;
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width === w && canvas.height === h) return;
      canvas.width = w;
      canvas.height = h;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    // The browser may drop this bitmap under memory pressure. It returns
    // blank and unscaled, so size it again before the next particle.
    const restore = () => {
      canvas.width = 0;
      resize();
    };
    canvas.addEventListener("contextrestored", restore);
    let ro = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      ro = new ResizeObserver(resize);
      ro.observe(canvas.parentElement);
    }

    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const list = particlesRef.current;
      const rings = ringsRef.current;
      ctx.clearRect(0, 0, sizeRef.current.width, sizeRef.current.height);

      // 1. Expanding / collapsing shockwave rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.life -= dt;
        if (ring.life <= 0) {
          rings.splice(i, 1);
          continue;
        }
        const t = 1 - ring.life / ring.maxLife;
        const eased = 1 - Math.pow(1 - t, 3);
        const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * eased;
        ctx.save();
        if (ring.glow) ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.max(0, Math.min(1, ring.alpha * (1 - t)));
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = Math.max(0.8, ring.lineWidth * (1 - t * 0.55));
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, Math.max(1, radius), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Particles (stars, velocity streaks, foil ribbons, embers, implosion sparks)
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        if (p.implodeTarget) {
          // Pull violently toward target center with slight spiral torque
          const dx = p.implodeTarget.x - p.x;
          const dy = p.implodeTarget.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 14) {
            list.splice(i, 1);
            continue;
          }
          const pull = p.pull * dt;
          p.vx += (dx / dist) * pull - (dy / dist) * pull * 0.22;
          p.vy += (dy / dist) * pull + (dx / dist) * pull * 0.22;
          p.vx *= 0.96;
          p.vy *= 0.96;
        } else {
          p.vy += p.gravity * dt;
          p.vx *= p.drag;
          p.vy *= p.drag;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        const progress = p.life / p.maxLife;
        const twinkle =
          p.shape === "star" ? 0.72 + 0.28 * Math.sin(now * 0.022 + p.rot) : 1;
        ctx.save();
        if (p.glow) ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.max(0, Math.min(1, progress * 1.28 * twinkle));
        ctx.translate(p.x, p.y);

        if (p.shape === "streak") {
          const speedAngle = Math.atan2(p.vy, p.vx);
          ctx.rotate(speedAngle);
          const len = Math.max(p.size * 3.2, Math.hypot(p.vx, p.vy) * 0.045);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * 0.58 * (0.4 + 0.6 * progress));
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.lineTo(len * 0.35, 0);
          ctx.stroke();
        } else if (p.shape === "star") {
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          const r = p.size * (0.48 + 0.58 * progress);
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            ctx.lineTo(Math.cos(a) * r * 1.95, Math.sin(a) * r * 1.95);
            ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.42, Math.sin(a + Math.PI / 4) * r * 0.42);
          }
          ctx.closePath();
          ctx.fill();
          // Hot white center core on larger stars
          if (r > 2.2) {
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (p.shape === "foil") {
          ctx.rotate(p.rot);
          const flutter = 0.28 + 0.72 * Math.abs(Math.cos(p.rot * 1.7));
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 1.15, -p.size * 0.5 * flutter, p.size * 2.3, p.size * flutter);
        } else if (p.shape === "ember") {
          const r = p.size * (0.55 + 0.65 * progress);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fffdf2";
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (list.length > 0 || rings.length > 0) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
      }
    };

    startLoopRef.current = () => {
      if (!rafRef.current) {
        last = performance.now();
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      startLoopRef.current = null;
      particlesRef.current = [];
      ringsRef.current = [];
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("contextrestored", restore);
    };
  }, [lightweight, off]);

  useImperativeHandle(ref, () => ({
    emit(x, y, {
      count = 18,
      colors = ["#ffe9a3", "#f0b84c", "#ffffff"],
      speed = 260,
      spread = Math.PI * 2,
      angle = -Math.PI / 2,
      size = 3.5,
      gravity = 240,
      life = 0.85,
      drag = 0.982,
      glow = false,
      shapes = ["spark", "star", "foil", "streak"],
    } = {}) {
      if (off || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const list = particlesRef.current;
      if (lightweight) count = Math.ceil(count / 2);
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.34 + Math.random() * 0.88);
        const maxLife = life * (0.64 + Math.random() * 0.62);
        list.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          size: size * (0.58 + Math.random() * 0.92),
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          gravity,
          drag,
          glow,
          implodeTarget: null,
          pull: 0,
          life: maxLife,
          maxLife,
        });
      }
      if (list.length > particleLimit) list.splice(0, list.length - particleLimit);
      startLoopRef.current?.();
    },

    emitRing(x, y, {
      startRadius = 16,
      endRadius = 260,
      life = 0.62,
      lineWidth = 3,
      alpha = 0.82,
      color = "#ffe896",
      glow = true,
    } = {}) {
      if (off || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const rings = ringsRef.current;
      rings.push({ x, y, startRadius, endRadius, life, maxLife: life, lineWidth, alpha, color, glow });
      if (rings.length > 18) rings.splice(0, rings.length - 18);
      startLoopRef.current?.();
    },

    emitImplosion(x, y, {
      count = 36,
      radius = 210,
      colors = ["#ffe484", "#ff9124", "#ffffff"],
      size = 3.2,
      life = 0.44,
      pull = 1850,
    } = {}) {
      if (off || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const list = particlesRef.current;
      if (lightweight) count = Math.ceil(count / 2);
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const r = radius * (0.62 + Math.random() * 0.55);
        const px = x + Math.cos(theta) * r;
        const py = y + Math.sin(theta) * r;
        const maxLife = life * (0.72 + Math.random() * 0.45);
        list.push({
          x: px,
          y: py,
          vx: -Math.cos(theta) * 140,
          vy: -Math.sin(theta) * 140,
          size: size * (0.65 + Math.random() * 0.75),
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: i % 3 === 0 ? "star" : "streak",
          rot: theta,
          vrot: (Math.random() - 0.5) * 12,
          gravity: 0,
          drag: 0.98,
          glow: true,
          implodeTarget: { x, y },
          pull,
          life: maxLife,
          maxLife,
        });
      }
      if (list.length > particleLimit) list.splice(0, list.length - particleLimit);
      startLoopRef.current?.();
    },

    emitRain({
      count = 46,
      colors = ["#fff8cc", "#ffd83d", "#ff841a", "#ffffff"],
      size = 3.6,
      life = 1.65,
      rising = false,
      glow = true,
    } = {}) {
      if (off || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = sizeRef.current.width || canvas.clientWidth || 800;
      const h = sizeRef.current.height || canvas.clientHeight || 600;
      const list = particlesRef.current;
      if (lightweight) count = Math.ceil(count / 2);
      for (let i = 0; i < count; i++) {
        const maxLife = life * (0.7 + Math.random() * 0.55);
        list.push({
          x: Math.random() * w,
          y: rising ? h * (0.68 + Math.random() * 0.35) : -12 - Math.random() * 80,
          vx: (Math.random() - 0.5) * 90,
          vy: rising ? -(170 + Math.random() * 240) : 110 + Math.random() * 180,
          size: size * (0.62 + Math.random() * 0.88),
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: rising ? (i % 2 === 0 ? "ember" : "star") : (i % 3 === 0 ? "star" : "foil"),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          gravity: rising ? -35 : 95,
          drag: 0.992,
          glow,
          implodeTarget: null,
          pull: 0,
          life: maxLife,
          maxLife,
        });
      }
      if (list.length > particleLimit) list.splice(0, list.length - particleLimit);
      startLoopRef.current?.();
    },

    clear() {
      particlesRef.current = [];
      ringsRef.current = [];
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  }));

  return <canvas ref={canvasRef} className={"burst-canvas " + className} hidden={off} aria-hidden="true" />;
});
