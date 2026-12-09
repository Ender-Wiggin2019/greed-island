import React, { useEffect, useRef, useState } from "react";
import { getWarmSharedImage } from "../utils/opening-assets";
import { playCoinClaim, playCoinCollectTick, playCoinScatter } from "../utils/sound";
import { getHeldCoins, setCoinFxRunner, splitCoinAmount, subscribeCoinFx } from "../utils/coin-fx";
import { COIN_ART_URL } from "./Coin";
import "../styles/coin-fx.css";

/* ==========================================================================
 * COIN-FX LAYER — one canvas for every coin reward (see utils/coin-fx.js).
 * Phase 1: coins burst out of the source with a hop and hover for a beat.
 * Phase 2: each coin curves along a quadratic Bezier into the live purse
 *          (`[data-coin-target]`), leaving a short trail; every arrival
 *          sparks, ticks a rising note and gulps the purse.
 * The host is a `popover="manual"` element shown only while animating, so it
 * sits in the top layer above open <dialog>s (re-raised whenever a dialog
 * opens mid-flight). Single rAF loop, DPR <= 2, fully idle otherwise.
 * ========================================================================== */

const DPR_CAP = 2;
const TARGET_CACHE_MS = 220;

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function readPalette() {
  const css = getComputedStyle(document.documentElement);
  const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v("--sun", "#ffd23f"),
    sunHi: v("--sun-hi", "#ffe98a"),
    sunDeep: v("--sun-deep", "#ffab1f"),
    cream: v("--cream", "#fff6e0"),
    ink: v("--ink-900", "#16132e"),
  };
}

function isVisibleRect(r) {
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.bottom > 0 &&
    r.right > 0 &&
    r.top < window.innerHeight &&
    r.left < window.innerWidth
  );
}

/** The purse the player can actually see: hit-testable first, else the last visible one. */
function findCoinTarget() {
  const els = document.querySelectorAll("[data-coin-target]");
  let hit = null;
  let fallback = null;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!isVisibleRect(r)) continue;
    fallback = el;
    const probe = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (probe && (probe === el || el.contains(probe))) hit = el;
  }
  return hit || fallback;
}

function targetPoint(el) {
  if (!el || !el.isConnected) return { x: window.innerWidth - 72, y: 30 };
  const icon = el.querySelector(".coin");
  const r = (icon && icon.getBoundingClientRect().width > 0 ? icon : el).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function pulseTarget(el) {
  if (!el || !el.isConnected) return;
  el.classList.remove("is-receiving");
  void el.offsetWidth; // restart the gulp keyframes per coin
  el.classList.add("is-receiving");
  clearTimeout(el.__coinFxPulse);
  el.__coinFxPulse = setTimeout(() => el.classList.remove("is-receiving"), 320);
}

function makeHaloSprite(palette) {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.07, size / 2, size / 2, size / 2);
  grad.addColorStop(0, palette.sunHi);
  grad.addColorStop(1, "rgba(255, 210, 63, 0)");
  g.globalAlpha = 0.6;
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export default function CoinFxLayer() {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return undefined;

    let sprite = getWarmSharedImage(COIN_ART_URL) || null;
    if (!sprite && typeof Image !== "undefined") {
      const img = new Image();
      img.decoding = "async";
      img.src = COIN_ART_URL;
      img.onload = () => {
        sprite = img;
      };
    }

    const s = { bursts: [], sparks: [], popups: [] };
    let raf = 0;
    let active = false;
    let lastNow = 0;
    let dpr = 1;
    let width = 0;
    let height = 0;
    let palette = null;
    let halo = null;
    let target = null;
    let targetAt = -Infinity;
    let observer = null;
    let ctx = null;

    const size = () => {
      dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const raise = () => {
      if (typeof host.showPopover !== "function") return;
      try {
        if (host.matches(":popover-open")) host.hidePopover();
        host.showPopover();
      } catch {
        /* unsupported / disconnected: the fixed z-index fallback still paints */
      }
    };

    const activate = () => {
      if (active) return;
      active = true;
      size();
      ctx = canvas.getContext("2d");
      host.classList.add("is-active");
      raise();
      observer = new MutationObserver((records) => {
        if (records.some((r) => r.target instanceof HTMLDialogElement && r.target.open)) raise();
      });
      observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
      window.addEventListener("resize", size);
    };

    const deactivate = () => {
      if (!active) return;
      active = false;
      cancelAnimationFrame(raf);
      raf = 0;
      observer?.disconnect();
      observer = null;
      window.removeEventListener("resize", size);
      try {
        if (host.matches(":popover-open")) host.hidePopover();
      } catch {
        /* ignore */
      }
      host.classList.remove("is-active");
      // Release the full-viewport backing store while idle.
      canvas.width = 0;
      canvas.height = 0;
      target = null;
    };

    const currentTarget = (now) => {
      if (now - targetAt > TARGET_CACHE_MS || !target?.isConnected) {
        target = findCoinTarget();
        targetAt = now;
      }
      return target;
    };

    const emitSparks = (x, y, n, speed, colors, lift = 0) => {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.35 + Math.random() * 0.65);
        s.sparks.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - lift,
          size: 1.8 + Math.random() * 2.6,
          color: colors[k % colors.length],
          life: 0.3 + Math.random() * 0.4,
          age: 0,
        });
      }
    };

    const launch = (job) => {
      if (!palette) {
        palette = readPalette();
        halo = makeHaloSprite(palette);
      }
      activate();
      const now = performance.now();
      const deltas = splitCoinAmount(job.amount, job.count);
      const count = deltas.length;
      const fromX = Math.max(16, Math.min(width - 16, job.from.x));
      const fromY = Math.max(16, Math.min(height - 16, job.from.y));
      const spread = Math.min(1, 0.45 + count / 22);
      const maxRadius = Math.min(width * 0.28, 185) * spread;
      const minRadius = Math.min(width * 0.12, 76) * spread;

      // Sources hugging the top bar (HUD claim pill) or the bottom edge fan
      // their coins into the open half of the screen instead of a full ring.
      const fan = fromY < 150 ? 1 : fromY > height - 150 ? -1 : 0;
      const burst = { job, count, arrived: 0, coins: [] };
      for (let i = 0; i < count; i++) {
        const jitter = (Math.random() - 0.5) * 0.34;
        const angle = fan
          ? fan * Math.PI * (0.08 + (0.84 * (i + 0.5)) / count) + jitter
          : (Math.PI * 2 * i) / count + jitter;
        const radius = minRadius + Math.random() * (maxRadius - minRadius);
        burst.coins.push({
          delta: deltas[i],
          fromX,
          fromY,
          scatterX: Math.max(28, Math.min(width - 28, fromX + Math.cos(angle) * radius)),
          scatterY: Math.max(72, Math.min(height - 40, fromY + Math.sin(angle) * radius * 0.78 - 22)),
          bowSide: i % 2 === 0 ? 1 : -1,
          bowMag: 55 + Math.random() * 95,
          born: now + i * 26 + Math.random() * 24,
          scatterDur: 400 + Math.random() * 110,
          pauseDur: 60 + Math.random() * 70,
          flyDur: 500 + Math.random() * 170,
          spinPhase: Math.random() * Math.PI * 2,
          spinSpeed: 10 + Math.random() * 6,
          size: (width < 520 ? 24 : 28) + Math.random() * 8,
          trail: [],
          done: false,
        });
      }
      s.bursts.push(burst);
      // "+N" floats up from the source (kept below the top bar for HUD sources).
      s.popups.push({ x: fromX, y: Math.max(fromY - 24, 136), text: `+${job.amount}`, born: now + 80, life: 1150 });
      emitSparks(fromX, fromY, Math.min(28, 10 + count), 330, [palette.cream, palette.sunHi, palette.sunDeep], 60);
      playCoinScatter();
      if (!raf) {
        lastNow = now;
        raf = requestAnimationFrame(tick);
      }
    };

    const drawCoin = (c, x, y, scale, elapsed) => {
      const spin = Math.cos(c.spinPhase + (elapsed / 1000) * c.spinSpeed);
      const squashX = Math.max(0.24, Math.abs(spin));
      const d = c.size * scale;
      if (halo) ctx.drawImage(halo, x - d * 0.72, y - d * 0.72, d * 1.44, d * 1.44);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(squashX, 1);
      if (sprite && sprite.complete && sprite.naturalWidth > 0) {
        ctx.drawImage(sprite, -d / 2, -d / 2, d, d);
      } else {
        ctx.fillStyle = palette.sun;
        ctx.beginPath();
        ctx.arc(0, 0, d * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    };

    function tick(now) {
      raf = 0;
      if (!active || !ctx) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const tgtEl = s.bursts.length ? currentTarget(now) : null;
      const to = s.bursts.length ? targetPoint(tgtEl) : null;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // 1. Sparks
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

      // 2. Coins
      for (let b = s.bursts.length - 1; b >= 0; b--) {
        const burst = s.bursts[b];
        let live = 0;
        for (const c of burst.coins) {
          if (c.done) continue;
          const elapsed = now - c.born;
          live += 1;
          if (elapsed < 0) continue;

          let x;
          let y;
          let scale;
          let inFlight = false;
          if (elapsed < c.scatterDur) {
            const t = elapsed / c.scatterDur;
            const e = easeOutBack(t);
            x = c.fromX + (c.scatterX - c.fromX) * e;
            y = c.fromY + (c.scatterY - c.fromY) * e + Math.sin(t * Math.PI) * -42;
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
            const midX = (c.scatterX + to.x) * 0.5 + c.bowSide * c.bowMag;
            const midY = Math.min(c.scatterY, to.y) - 24 + c.bowSide * c.bowMag * 0.25;
            const inv = 1 - e;
            x = inv * inv * c.scatterX + 2 * inv * e * midX + e * e * to.x;
            y = inv * inv * c.scatterY + 2 * inv * e * midY + e * e * to.y;
            scale = 1.08 - e * 0.42;
            if (flyT >= 1) {
              c.done = true;
              live -= 1;
              burst.arrived += 1;
              const isFinal = burst.arrived >= burst.count;
              emitSparks(to.x, to.y, 7, 175, [palette.cream, palette.sunDeep]);
              pulseTarget(tgtEl);
              playCoinCollectTick(burst.arrived / burst.count);
              if (isFinal) playCoinClaim();
              burst.job.arrive(c.delta, isFinal);
              continue;
            }
          }

          if (inFlight) {
            c.trail.push(x, y);
            if (c.trail.length > 14) c.trail.splice(0, 2);
          }
          const n = c.trail.length / 2;
          if (n > 1) {
            ctx.strokeStyle = palette.sunHi;
            ctx.lineCap = "round";
            for (let k = 1; k < n; k++) {
              const frac = k / n;
              ctx.globalAlpha = frac * 0.58;
              ctx.lineWidth = Math.max(1.5, c.size * 0.28 * frac);
              ctx.beginPath();
              ctx.moveTo(c.trail[(k - 1) * 2], c.trail[(k - 1) * 2 + 1]);
              ctx.lineTo(c.trail[k * 2], c.trail[k * 2 + 1]);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }
          drawCoin(c, x, y, scale, elapsed);
        }
        if (live <= 0) s.bursts.splice(b, 1);
      }

      // 3. "+N" callouts (Lilita One numerals, ink keyline)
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
        const popScale = t < 0.2 ? 0.7 + easeOutBack(t / 0.2) * 0.45 : 1.15 - t * 0.1;
        ctx.save();
        ctx.translate(pop.x, pop.y - t * 66);
        ctx.scale(popScale, popScale);
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = '400 32px "GI Numeral", "GI Display", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineWidth = 7;
        ctx.strokeStyle = palette.ink;
        ctx.fillStyle = palette.ink;
        ctx.fillText(pop.text, 0, 3);
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = palette.sunHi;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }

      if (s.bursts.length || s.sparks.length || s.popups.length) {
        raf = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        deactivate();
      }
    }

    const unregister = setCoinFxRunner(launch);
    return () => {
      unregister();
      // Credit anything still in flight before the layer goes away.
      s.bursts.forEach((burst) => burst.job.cancel());
      s.bursts = [];
      s.sparks = [];
      s.popups = [];
      deactivate();
    };
  }, []);

  return (
    <div ref={hostRef} className="coin-fx-layer" popover="manual" aria-hidden="true">
      <canvas ref={canvasRef} className="coin-fx-canvas" />
    </div>
  );
}

/**
 * The purse balance owner (main.jsx): returns the coins currently held back
 * by celebrations. `applyBalance(event)` is called in the same tick as a hold
 * that carries `balance` / `addToBalance`, so both state updates batch.
 */
export function useCoinPurse(applyBalance) {
  const [held, setHeld] = useState(getHeldCoins);
  const applyRef = useRef(applyBalance);
  applyRef.current = applyBalance;
  useEffect(() => {
    setHeld(getHeldCoins());
    return subscribeCoinFx((event) => {
      if (event.type === "hold" && (event.balance !== undefined || event.addToBalance)) {
        applyRef.current?.(event);
      }
      setHeld(getHeldCoins());
    });
  }, []);
  return held;
}
