import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { getWarmSharedImage } from "../utils/opening-assets";
import { playCoinClaim, playCoinCollectTick, playCoinScatter } from "../utils/sound";

/* ==========================================================================
 * HIGH-FPS 2D CANVAS COIN SHOWER & MAGNET COLLECT ENGINE
 * Phase 1: Coins burst outward & arc playfully around A-22 Toraemon.
 * Phase 2: Each coin curves along a smooth quadratic Bezier arc into the
 *          top-right HUD coin counter pill with golden trails, arrival sparks,
 *          and live incremental counter ticking!
 * ========================================================================== */

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const CoinShowerCanvas = forwardRef(function CoinShowerCanvas({ className = "" }, ref) {
  const canvasRef = useRef(null);
  const rafRef = useRef(0);
  const spriteRef = useRef(null);
  const stateRef = useRef({
    coins: [],
    sparks: [],
    popups: [],
    active: false,
  });

  // Load or reuse the prewarmed coin sprite
  useEffect(() => {
    const warm = getWarmSharedImage("/art/icons/coin.webp");
    if (warm) {
      spriteRef.current = warm;
      return;
    }
    if (typeof Image === "undefined") return;
    const img = new Image();
    img.src = "/art/icons/coin.webp";
    img.onload = () => {
      spriteRef.current = img;
    };
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      stateRef.current.active = false;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    launch({
      fromX,
      fromY,
      toX,
      toY,
      amount = 100,
      count = 16,
      getTarget = null,
      onCoinArrive = null,
      onComplete = null,
    }) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const startNow = performance.now();
      const safeCount = Math.max(8, Math.min(22, count));
      const baseDelta = Math.floor(amount / safeCount);
      let remainder = amount - baseDelta * safeCount;
      let credited = 0;
      let arrived = 0;

      const s = stateRef.current;
      s.coins = [];
      s.sparks = [];
      s.popups = [
        {
          x: fromX,
          y: fromY - 24,
          text: `+${amount}`,
          born: startNow + 80,
          life: 1150,
        },
      ];

      playCoinScatter();

      const maxRadius = Math.min(width * 0.28, 185);
      const minRadius = Math.min(width * 0.12, 76);

      for (let i = 0; i < safeCount; i++) {
        const delta = baseDelta + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder -= 1;

        const angle = (Math.PI * 2 * i) / safeCount + (Math.random() - 0.5) * 0.34;
        const radius = minRadius + Math.random() * (maxRadius - minRadius);
        const scatterX = Math.max(36, Math.min(width - 36, fromX + Math.cos(angle) * radius));
        const scatterY = Math.max(
          84,
          Math.min(height - 96, fromY + Math.sin(angle) * radius * 0.78 - 22),
        );

        const stagger = i * 26 + Math.random() * 24;
        const scatterDur = 400 + Math.random() * 110;
        const pauseDur = 60 + Math.random() * 70;
        const flyDur = 500 + Math.random() * 170;

        // Curve control point bows gracefully outward from the line connecting scatter -> target
        const bowSide = i % 2 === 0 ? 1 : -1;
        const bowMag = 55 + Math.random() * 95;

        s.coins.push({
          idx: i,
          delta,
          fromX,
          fromY,
          scatterX,
          scatterY,
          toX,
          toY,
          bowSide,
          bowMag,
          born: startNow + stagger,
          scatterDur,
          pauseDur,
          flyDur,
          spinPhase: Math.random() * Math.PI * 2,
          spinSpeed: 10 + Math.random() * 6,
          size: 28 + Math.random() * 8,
          trail: [],
          done: false,
        });
      }

      // Initial golden fountain sparks from A-22
      for (let k = 0; k < 28; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 90 + Math.random() * 240;
        s.sparks.push({
          x: fromX,
          y: fromY,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 60,
          size: 2 + Math.random() * 2.8,
          color: k % 3 === 0 ? "#ffffff" : k % 2 === 0 ? "#ffe57a" : "#ffae2b",
          life: 0.45 + Math.random() * 0.38,
          age: 0,
        });
      }

      const emitArrivalSparks = (ax, ay) => {
        for (let k = 0; k < 7; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 55 + Math.random() * 120;
          s.sparks.push({
            x: ax,
            y: ay,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 1.8 + Math.random() * 2.2,
            color: k % 2 === 0 ? "#fff6c2" : "#ffbe3b",
            life: 0.28 + Math.random() * 0.22,
            age: 0,
          });
        }
      };

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      cancelAnimationFrame(rafRef.current);
      s.active = true;
      let lastNow = startNow;

      const tick = (now) => {
        if (!s.active) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        const liveTarget = getTarget?.();
        const curToX = liveTarget?.x ?? toX;
        const curToY = liveTarget?.y ?? toY;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        // 1. Update & render golden sparks
        for (let i = s.sparks.length - 1; i >= 0; i--) {
          const p = s.sparks[i];
          p.age += dt;
          if (p.age >= p.life) {
            s.sparks.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 260 * dt;
          const alpha = 1 - p.age / p.life;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // 2. Update & render flying coins + glowing golden trails
        let remainingCoins = 0;
        const sprite = spriteRef.current;

        for (const c of s.coins) {
          if (c.done) continue;
          const elapsed = now - c.born;
          if (elapsed < 0) {
            remainingCoins += 1;
            continue;
          }

          let x = c.fromX;
          let y = c.fromY;
          let scale = 1;
          let inFlight = false;

          if (elapsed < c.scatterDur) {
            const t = elapsed / c.scatterDur;
            const e = easeOutBack(t);
            x = c.fromX + (c.scatterX - c.fromX) * e;
            // Subtle parabolic hop during outward burst
            const hop = Math.sin(t * Math.PI) * -42;
            y = c.fromY + (c.scatterY - c.fromY) * e + hop;
            scale = 0.55 + Math.min(1, t * 1.6) * 0.55;
          } else if (elapsed < c.scatterDur + c.pauseDur) {
            const pT = (elapsed - c.scatterDur) / c.pauseDur;
            x = c.scatterX;
            y = c.scatterY + Math.sin(pT * Math.PI) * 4;
            scale = 1.08;
          } else {
            inFlight = true;
            const flyT = Math.min(1, (elapsed - c.scatterDur - c.pauseDur) / c.flyDur);
            const e = easeInOutCubic(flyT);
            const midX = (c.scatterX + curToX) * 0.5 + c.bowSide * c.bowMag;
            const midY = Math.min(c.scatterY, curToY) - 24 + c.bowSide * c.bowMag * 0.25;
            const inv = 1 - e;
            x = inv * inv * c.scatterX + 2 * inv * e * midX + e * e * curToX;
            y = inv * inv * c.scatterY + 2 * inv * e * midY + e * e * curToY;
            scale = 1.08 - e * 0.42;

            if (flyT >= 1) {
              c.done = true;
              arrived += 1;
              credited = Math.min(amount, credited + c.delta);
              const isFinal = arrived >= safeCount;
              emitArrivalSparks(curToX, curToY);
              playCoinCollectTick(arrived / safeCount);
              onCoinArrive?.(c.delta, credited, isFinal);
              if (isFinal) {
                playCoinClaim();
                onComplete?.();
              }
              continue;
            }
          }

          remainingCoins += 1;

          // Record trail during magnetic flight
          if (inFlight) {
            c.trail.push({ x, y });
            if (c.trail.length > 7) c.trail.shift();
          }
          if (c.trail.length > 1) {
            for (let tIdx = 1; tIdx < c.trail.length; tIdx++) {
              const prev = c.trail[tIdx - 1];
              const curr = c.trail[tIdx];
              const frac = tIdx / c.trail.length;
              ctx.strokeStyle = `rgba(255, 220, 102, ${(frac * 0.58).toFixed(3)})`;
              ctx.lineWidth = Math.max(1.5, c.size * 0.28 * frac);
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(curr.x, curr.y);
              ctx.stroke();
            }
          }

          // Draw 3D spinning coin with golden halo
          const spin = Math.cos(c.spinPhase + (elapsed / 1000) * c.spinSpeed);
          const squashX = Math.max(0.24, Math.abs(spin));
          const drawSize = c.size * scale;

          ctx.save();
          ctx.translate(x, y);

          // Soft warm halo behind coin
          const halo = ctx.createRadialGradient(0, 0, drawSize * 0.1, 0, 0, drawSize * 0.72);
          halo.addColorStop(0, "rgba(255, 232, 128, 0.55)");
          halo.addColorStop(1, "rgba(255, 190, 48, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, drawSize * 0.72, 0, Math.PI * 2);
          ctx.fill();

          ctx.scale(squashX, 1);
          if (sprite && sprite.complete && sprite.naturalWidth > 0) {
            ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          } else {
            ctx.fillStyle = "#f5c242";
            ctx.beginPath();
            ctx.arc(0, 0, drawSize * 0.44, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#fff4bd";
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Render floating "+100" golden burst callout
        for (let i = s.popups.length - 1; i >= 0; i--) {
          const pop = s.popups[i];
          const age = now - pop.born;
          if (age < 0) continue;
          if (age >= pop.life) {
            s.popups.splice(i, 1);
            continue;
          }
          const t = age / pop.life;
          const alpha = t < 0.18 ? t / 0.18 : Math.max(0, 1 - (t - 0.45) / 0.55);
          const riseY = pop.y - t * 66;
          const popScale = t < 0.2 ? 0.7 + easeOutBack(t / 0.2) * 0.45 : 1.15 - t * 0.1;

          ctx.save();
          ctx.translate(pop.x, riseY);
          ctx.scale(popScale, popScale);
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.font = "800 30px Georgia, serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.lineWidth = 5;
          ctx.strokeStyle = "rgba(42, 22, 4, 0.88)";
          ctx.strokeText(pop.text, 0, 0);
          ctx.fillStyle = "#ffe57a";
          ctx.fillText(pop.text, 0, 0);
          ctx.restore();
        }

        ctx.restore();

        if (remainingCoins > 0 || s.sparks.length > 0 || s.popups.length > 0) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          s.active = false;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    clear() {
      cancelAnimationFrame(rafRef.current);
      stateRef.current.active = false;
      stateRef.current.coins = [];
      stateRef.current.sparks = [];
      stateRef.current.popups = [];
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  }));

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
});

export default CoinShowerCanvas;
