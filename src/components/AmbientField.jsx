import React, { useEffect, useImperativeHandle, useRef } from "react";

/* Performance-tuned ambient Masadora Nen motes:
 * - Caps DPR at 1.5 and renders at 30fps
 * - Automatically pauses when tab is hidden or `paused` prop is true (e.g. during modal/opening)
 */
export function AmbientField({ paused = false }) {
  const canvasRef = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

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

    const count = Math.min(34, Math.max(16, Math.floor((width * height) / 48000)));
    const motes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.34,
      vy: -(0.18 + Math.random() * 0.45),
      alpha: 0.14 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      hue: Math.random() > 0.32 ? "gold" : "jade",
    }));

    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || pausedRef.current) return;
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
        ctx.fillStyle =
          m.hue === "gold"
            ? `rgba(248, 220, 146, ${a.toFixed(3)})`
            : `rgba(142, 236, 188, ${(a * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-field" aria-hidden="true" />;
}

/* Interactive burst particle canvas for pack tearing & high-rarity card reveals.
 * Sleeps completely (0 RAF loops!) whenever particles array is empty.
 */
export const BurstCanvas = React.forwardRef(function BurstCanvas({ className = "" }, ref) {
  const canvasRef = useRef(null);
  const particlesRef = useRef([]);
  const rafRef = useRef(0);
  const startLoopRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const list = particlesRef.current;
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);

      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.vx *= 0.982;
        p.vy *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        const progress = p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, progress * 1.25));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);

        if (p.shape === "star") {
          ctx.fillStyle = p.color;
          const r = p.size * (0.5 + 0.5 * progress);
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            ctx.lineTo(Math.cos(a) * r * 1.8, Math.sin(a) * r * 1.8);
            ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.45, Math.sin(a + Math.PI / 4) * r * 0.45);
          }
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === "foil") {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (list.length > 0) {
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
      window.removeEventListener("resize", resize);
    };
  }, []);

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
      shapes = ["spark", "star", "foil"],
    } = {}) {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const list = particlesRef.current;
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.35 + Math.random() * 0.85);
        const maxLife = life * (0.65 + Math.random() * 0.6);
        list.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          size: size * (0.6 + Math.random() * 0.9),
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          gravity,
          life: maxLife,
          maxLife,
        });
      }
      if (list.length > 320) list.splice(0, list.length - 320);
      startLoopRef.current?.();
    },
  }));

  return <canvas ref={canvasRef} className={"burst-canvas " + className} aria-hidden="true" />;
});
