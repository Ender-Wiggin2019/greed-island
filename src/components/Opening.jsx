import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronsRight,
  Crown,
  Eye,
  RotateCcw,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import CardFace, { CardBack } from "./CardFace";
import { Coin, PackArt } from "./Pack";
import { BurstCanvas } from "./AmbientField";
import { series } from "../game";
import { getRarityTier, getRevealSpec, isHighDramaPull } from "../utils/rarity";
import {
  playCardCharge,
  playCardFlip,
  playClick,
  playCoinClaim,
  playHoverTick,
  playPackRipOpen,
  playTearCrackle,
} from "../utils/sound";

const PACK_PALETTE = {
  starter: ["#ffe694", "#8ff5c6", "#f4b942", "#ffffff"],
  spell: ["#9df8cb", "#ffe494", "#55cf9e", "#ffffff"],
  relic: ["#f2a8ff", "#ffe596", "#c678ff", "#ffffff"],
  adventure: ["#ffd982", "#ff9e5e", "#fff4c7", "#8be8ff"],
  rare: ["#fff4b0", "#d8ad55", "#8cf0ce", "#ffffff"],
};

function normalizeAssetReadiness(value) {
  if (!value) return null;
  const status = value.status || value.state || (
    value.ready ? "ready" : value.error ? "error" : "loading"
  );
  const total = Number(value.total ?? value.count ?? 0);
  const loaded = Number(value.loaded ?? value.completed ?? value.done ?? 0);
  return {
    status: status === "ready" || status === "error" ? status : "loading",
    loaded: Number.isFinite(loaded) ? loaded : 0,
    total: Number.isFinite(total) ? total : 0,
    error: value.error?.message || value.message || String(value.error || ""),
  };
}

export default function Opening({
  opening,
  packConfig,
  coins = 0,
  busy = false,
  byId,
  preloadState = null,
  openingAssets = null,
  onRetryPreload = null,
  onRetryOpeningAssets = null,
  onBuyAgain,
  onInspect,
  onClose,
}) {
  const id = opening.pack.id;
  const isStarter = id === "starter";
  const welcomeReward = isStarter ? Number(opening.welcomeReward) || 0 : 0;
  const meta = series[id] || { title: opening.pack.name, en: "BOOSTER PACK" };

  // Stage phases: "sealed" -> "tearing" -> "cards"
  const [step, setStep] = useState("sealed");
  const [tearProgress, setTearProgress] = useState(0);
  const [tearDir, setTearDir] = useState(1);
  // Per-card Hearthstone phases: "sealed" | "charging" | "flipping" | "revealed"
  const [cardPhases, setCardPhases] = useState({});
  const [shakeLevel, setShakeLevel] = useState(0); // 0 | 1 | 2 | 3
  const [flashMode, setFlashMode] = useState(""); // "" | "pack" | "satin" | "holo" | "cosmos" | "mythic" | "alt"
  const [spotlightIdx, setSpotlightIdx] = useState(-1);
  const [callout, setCallout] = useState(null); // { title, sub, kind }
  const [ripFinished, setRipFinished] = useState(false);

  const stageRef = useRef(null);
  const slotRefs = useRef([]);
  const closeButtonRef = useRef(null);
  const burstRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, width: 220 });
  const timersRef = useRef([]);
  const phasesRef = useRef({});
  const autoRipRaf = useRef(0);
  const rippingRef = useRef(false);

  // Reset cleanly if user hits "Buy Again" and openingId changes
  useEffect(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    cancelAnimationFrame(autoRipRaf.current);
    rippingRef.current = false;
    phasesRef.current = {};
    slotRefs.current = [];
    setStep("sealed");
    setTearProgress(0);
    setTearDir(1);
    setCardPhases({});
    setShakeLevel(0);
    setFlashMode("");
    setSpotlightIdx(-1);
    setCallout(null);
    setRipFinished(false);
  }, [opening.openingId]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";

    const focusFrame = requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(focusFrame);
      document.body.style.overflow = prev;
      if (
        prevFocus instanceof HTMLElement &&
        prevFocus !== document.body &&
        prevFocus.isConnected
      ) {
        prevFocus.focus({ preventScroll: true });
      }
      timersRef.current.forEach(clearTimeout);
      cancelAnimationFrame(autoRipRaf.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const queueTimer = useCallback((fn, ms) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
    return t;
  }, []);

  const setSlotPhase = useCallback((idx, nextPhase) => {
    phasesRef.current = { ...phasesRef.current, [idx]: nextPhase };
    setCardPhases((prev) => ({ ...prev, [idx]: nextPhase }));
  }, []);

  const resolvedCards = useMemo(
    () =>
      opening.cards.map((entry) => {
        const card = byId.get(entry.id) || {
          ...entry,
          name: "未收录卡牌",
          number: entry.id,
          rank: "—",
          type: "item",
        };
        const tier = getRarityTier(card);
        const reveal = getRevealSpec(card, entry.variant);
        return {
          entry,
          card,
          tier,
          reveal,
          isAlt: entry.variant === "alt",
        };
      }),
    [opening.cards, byId],
  );

  const assets = normalizeAssetReadiness(preloadState || openingAssets) || {
    status: "loading",
    loaded: 0,
    total: 0,
    error: "",
  };
  const assetsReady = assets.status === "ready";
  const assetProgress = assets.total > 0
    ? Math.max(0, Math.min(1, assets.loaded / assets.total))
    : assetsReady ? 1 : 0;

  const retryOpeningAssets = useCallback(() => {
    (onRetryPreload || onRetryOpeningAssets)?.();
  }, [onRetryOpeningAssets, onRetryPreload]);

  const emitCenter = useCallback((opts) => {
    const stage = stageRef.current;
    const burst = burstRef.current;
    if (!stage || !burst) return;
    const r = stage.getBoundingClientRect();
    burst.emit(r.width * 0.5, r.height * 0.44, opts);
  }, []);

  const getSlotCenter = useCallback((index) => {
    const stage = stageRef.current;
    const slotEl = slotRefs.current[index];
    if (stage && slotEl) {
      const sr = stage.getBoundingClientRect();
      const cr = slotEl.getBoundingClientRect();
      return {
        x: cr.left - sr.left + cr.width / 2,
        y: cr.top - sr.top + cr.height / 2,
      };
    }
    const count = Math.max(1, resolvedCards.length);
    const frac = count === 1 ? 0.5 : 0.24 + (index / (count - 1)) * 0.52;
    return {
      x: (stage?.clientWidth || 800) * frac,
      y: (stage?.clientHeight || 600) * 0.48,
    };
  }, [resolvedCards.length]);

  const completeRip = useCallback(() => {
    if (rippingRef.current) return;
    rippingRef.current = true;
    setTearProgress(1);
    setStep("tearing");
    setRipFinished(false);
    setShakeLevel(2);
    setFlashMode("pack");
    playPackRipOpen();

    emitCenter({
      count: 68,
      colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
      speed: 480,
      spread: Math.PI * 2,
      size: 4.4,
      gravity: 260,
      life: 1.05,
    });

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    queueTimer(() => setShakeLevel(0), 380);
    queueTimer(() => setFlashMode(""), 560);
    queueTimer(
      () => {
        setRipFinished(true);
      },
      reduced ? 40 : 620,
    );
  }, [emitCenter, id, queueTimer]);

  useEffect(() => {
    if (step !== "tearing" || !ripFinished || !assetsReady) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setStep("cards"), reduced ? 0 : 90);
    return () => clearTimeout(timer);
  }, [assetsReady, ripFinished, step]);

  const triggerAutoRip = useCallback(() => {
    if (step !== "sealed" || rippingRef.current) return;
    playClick();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      completeRip();
      return;
    }
    setTearDir(1);
    const startTime = performance.now();
    const duration = 360;
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();

    const animate = (now) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 2.4);
      setTearProgress(eased);
      playTearCrackle(eased);

      if (rect && burstRef.current && Math.random() < 0.7) {
        const sx = rect.width * (0.4 + eased * 0.2);
        const sy = rect.height * 0.31;
        burstRef.current.emit(sx, sy, {
          count: 4,
          colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
          speed: 190,
          spread: 1.4,
          angle: -Math.PI / 2,
          size: 2.8,
          life: 0.45,
        });
      }

      if (p < 1) {
        autoRipRaf.current = requestAnimationFrame(animate);
      } else {
        completeRip();
      }
    };
    autoRipRaf.current = requestAnimationFrame(animate);
  }, [completeRip, id, step]);

  function onTearPointerDown(e) {
    if (step !== "sealed" || rippingRef.current || !e.isPrimary || e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      tapEligible: Boolean(e.target.closest(".tear-pack-wrap")),
      startX: e.clientX,
      startY: e.clientY,
      width: Math.max(120, Math.min(240, box.width * 0.42)),
      progress: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onTearPointerMove(e) {
    if (!dragRef.current.active || step !== "sealed" || rippingRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const progress = Math.min(1, Math.abs(dx) / dragRef.current.width);
    dragRef.current.progress = progress;
    if (Math.hypot(dx, e.clientY - dragRef.current.startY) > 8) dragRef.current.tapEligible = false;
    if (Math.abs(dx) > 4) setTearDir(dx >= 0 ? 1 : -1);
    setTearProgress(progress);

    if (progress > 0.06) {
      playTearCrackle(progress);
      if (burstRef.current && stageRef.current) {
        const sr = stageRef.current.getBoundingClientRect();
        burstRef.current.emit(e.clientX - sr.left, e.clientY - sr.top, {
          count: progress > 0.6 ? 5 : 2,
          colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
          speed: 140 + progress * 180,
          spread: 1.9,
          angle: -Math.PI / 2,
          size: 2.6 + progress * 1.4,
          life: 0.48,
        });
      }
    }

    if (progress >= 0.94) {
      dragRef.current.active = false;
      completeRip();
    }
  }

  function onTearPointerEnd() {
    if (!dragRef.current.active) return;
    const finalProgress = dragRef.current.progress;
    dragRef.current.active = false;
    if (finalProgress >= 0.5) {
      completeRip();
    } else if (dragRef.current.tapEligible) {
      triggerAutoRip();
    } else {
      dragRef.current.progress = 0;
      setTearProgress(0);
    }
  }

  function onTearPointerCancel() {
    dragRef.current.active = false;
    dragRef.current.tapEligible = false;
    if (step === "sealed" && !rippingRef.current) {
      dragRef.current.progress = 0;
      setTearProgress(0);
    }
  }

  /* ==========================================================================
   * HEARTHSTONE-INSPIRED 2-BEAT REVEAL CHOREOGRAPHY (ZERO PRE-CLICK SPOILERS!)
   *  Beat 1 ("charging"): Rarity-colored god-rays & edge light erupt behind the
   *                       trembling card back with rising anticipation audio!
   *  Beat 2 ("flipping"): Real double-sided 3D spin flip (180° -> 540° -> 900°)
   *                       with shockwave ring, flash, camera shake & particles!
   *  Settled ("revealed"): Interactive 3D tilt + automatic shimmer on high rarities!
   * ========================================================================== */
  const triggerReveal = useCallback(
    (index) => {
      const item = resolvedCards[index];
      if (!item) return;
      const current = phasesRef.current[index] || "sealed";
      if (current !== "sealed") return;

      const spec = item.reveal;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        setSlotPhase(index, "revealed");
        playCardFlip(spec.soundTier, spec.isAlt);
        if (welcomeReward > 0) playCoinClaim();
        if (spec.callout) {
          setCallout(spec.callout);
          queueTimer(() => setCallout(null), 2200);
        }
        return;
      }

      // ---- BEAT 1: CHARGE & RARITY LIGHT TELEGRAPH ----
      setSlotPhase(index, "charging");
      playCardCharge(spec.soundTier, spec.isAlt);
      if (spec.spotlight) {
        setSpotlightIdx(index);
      }

      const origin = getSlotCenter(index);
      const chargeCount =
        spec.kind === "alt"
          ? 28
          : spec.kind === "mythic"
            ? 24
            : spec.kind === "cosmos"
              ? 18
              : spec.kind === "holo"
                ? 12
                : 7;

      burstRef.current?.emit(origin.x, origin.y, {
        count: chargeCount,
        colors: spec.burstColors,
        speed: spec.spotlight ? 210 : 140,
        spread: Math.PI * 2,
        size: spec.spotlight ? 3.4 : 2.4,
        gravity: -40,
        life: Math.min(1.05, spec.chargeMs / 900),
      });

      // Secondary charge spark flare halfway through high-tier telegraph
      if (spec.spotlight) {
        queueTimer(() => {
          const midOrigin = getSlotCenter(index);
          burstRef.current?.emit(midOrigin.x, midOrigin.y, {
            count: spec.kind === "alt" ? 26 : 18,
            colors: spec.burstColors,
            speed: 260,
            spread: Math.PI * 2,
            size: 3.8,
            gravity: -25,
            life: 0.72,
          });
        }, Math.floor(spec.chargeMs * 0.52));
      }

      // ---- BEAT 2: REAL 3D SPIN-FLIP CLIMAX ----
      queueTimer(() => {
        setSlotPhase(index, "flipping");
        playCardFlip(spec.soundTier, spec.isAlt);
        if (welcomeReward > 0) playCoinClaim();

        const flipOrigin = getSlotCenter(index);

        if (spec.flashMode) {
          setFlashMode(spec.flashMode);
          queueTimer(() => setFlashMode(""), spec.kind === "alt" ? 760 : spec.spotlight ? 620 : 420);
        }

        if (spec.shakeLevel > 0) {
          setShakeLevel(spec.shakeLevel);
          queueTimer(() => setShakeLevel(0), spec.shakeLevel >= 3 ? 520 : spec.shakeLevel === 2 ? 400 : 260);
        }

        if (spec.callout) {
          setCallout(spec.callout);
          queueTimer(() => setCallout(null), spec.kind === "alt" ? 3200 : spec.spotlight ? 2600 : 1900);
        }

        const burstCounts = {
          alt: 118,
          mythic: 88,
          cosmos: 64,
          gm: 72,
          holo: 38,
          satin: 22,
          matte: 12,
        };
        const burstSpeeds = {
          alt: 540,
          mythic: 470,
          cosmos: 410,
          gm: 430,
          holo: 310,
          satin: 240,
          matte: 175,
        };

        burstRef.current?.emit(flipOrigin.x, flipOrigin.y, {
          count: burstCounts[spec.kind] || 14,
          colors: spec.burstColors,
          speed: burstSpeeds[spec.kind] || 200,
          spread: Math.PI * 2,
          size: spec.kind === "alt" ? 5.2 : spec.spotlight ? 4.4 : 3.0,
          gravity: spec.spotlight ? 195 : 140,
          life: spec.kind === "alt" ? 1.45 : spec.spotlight ? 1.2 : 0.78,
        });

        // Secondary celebratory confetti/ember wave on Mythic & Full-Art!
        if (spec.kind === "alt" || spec.kind === "mythic") {
          queueTimer(() => {
            const afterOrigin = getSlotCenter(index);
            burstRef.current?.emit(afterOrigin.x, afterOrigin.y, {
              count: spec.kind === "alt" ? 64 : 42,
              colors: spec.burstColors,
              speed: 360,
              spread: Math.PI * 2,
              size: 4.1,
              gravity: 165,
              life: 1.2,
            });
          }, 260);
        }

        // ---- SETTLE INTO INTERACTIVE REVEALED CARD ----
        queueTimer(() => {
          setSlotPhase(index, "revealed");
          setSpotlightIdx((cur) => (cur === index ? -1 : cur));
        }, spec.flipMs);
      }, spec.chargeMs);
    },
    [getSlotCenter, queueTimer, resolvedCards, setSlotPhase, welcomeReward],
  );

  // Staggered dramatic reveal-all cascade (still plays Hearthstone light + spin per card!)
  const revealAllCascade = useCallback(() => {
    const remaining = resolvedCards
      .map((_, i) => i)
      .filter((i) => (phasesRef.current[i] || "sealed") === "sealed");
    if (remaining.length === 0) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      remaining.forEach((i) => setSlotPhase(i, "revealed"));
      playCardFlip(2, false);
      return;
    }

    remaining.forEach((cardIdx, stepIdx) => {
      queueTimer(() => {
        triggerReveal(cardIdx);
      }, stepIdx * 340);
    });
  }, [queueTimer, resolvedCards, setSlotPhase, triggerReveal]);

  const revealedCount = resolvedCards.filter((_, i) => cardPhases[i] === "revealed").length;
  const sealedCount = resolvedCards.filter((_, i) => (cardPhases[i] || "sealed") === "sealed").length;
  const done = resolvedCards.length > 0 && revealedCount === resolvedCards.length;
  const altHits = resolvedCards.filter((x) => x.isAlt).length;
  const highRankHits = resolvedCards.filter(
    (x) => !x.isAlt && (x.tier.id === "mythic" || x.tier.id === "cosmos"),
  ).length;
  const canBuyAgain =
    Boolean(onBuyAgain && packConfig) && coins >= (packConfig?.cost ?? Infinity) && !busy;

  return (
    <div
      ref={stageRef}
      className={[
        "opening-overlay",
        "theme-" + id,
        "phase-" + step,
        shakeLevel > 0 ? `stage-shake shake-${shakeLevel}` : "",
        flashMode ? "flash-" + flashMode : "",
        spotlightIdx >= 0 ? "has-spotlight" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title + " · 拆包舞台"}
    >
      {/* Swirling dark velvet Nen radial atmosphere */}
      <div className="opening-bg-swirl" aria-hidden="true" />
      <div className="opening-spotlight-scrim" aria-hidden="true" />
      <div className="opening-flash-layer" aria-hidden="true" />
      <BurstCanvas ref={burstRef} className="opening-particles" />

      {/* Minimal Game-Client Top HUD */}
      <header className="opening-hud">
        <div className="opening-brand">
          <span className="opening-series">{meta.en}</span>
          <h2>{meta.title}</h2>
        </div>

        <div className="opening-hud-right">
          {step === "cards" && (
            <div className="opening-progress-pill">
              已揭示 <b>{revealedCount}</b> / {resolvedCards.length}
            </div>
          )}
          <button
            type="button"
            className="opening-close-btn"
            ref={closeButtonRef}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label="关闭开包舞台"
          >
            <X size={20} />
          </button>
        </div>
      </header>

      {welcomeReward > 0 && step === "sealed" && (
        <div className="opening-callout starter-announcement" role="status" aria-live="polite" aria-atomic="true">
          <span>BOOK 通讯台 · A-22 登岛事件</span>
          <strong>虎艾蒙的见面礼</strong>
          <b><Coin size="sm" /> +{welcomeReward} 金币已到账</b>
        </div>
      )}

      {/* Rarity Celebration Callout Toast */}
      {callout && (
        <div className={"opening-callout kind-" + callout.kind} role="status">
          <strong>{callout.title}</strong>
          <span>{callout.sub}</span>
        </div>
      )}

      {/* MAIN STAGE CENTER */}
      <div className="opening-center">
        {step !== "cards" ? (
          <div
            className="tear-arena"
            onPointerDown={onTearPointerDown}
            onPointerMove={onTearPointerMove}
            onPointerUp={onTearPointerEnd}
            onPointerCancel={onTearPointerCancel}
          >
            <div className="tear-pack-wrap">
              <PackArt
                id={id}
                large
                torn={step === "tearing"}
                tearProgress={tearProgress}
                tearDir={tearDir}
              />
            </div>

            {/* Interactive Swipe Guide */}
            <div
              className={"tear-guide" + (step === "tearing" ? " is-hidden" : "")}
            >
              <div className="tear-guide-track">
                <Scissors size={14} className="tear-scissor-icon" />
                <span>
                  {isStarter
                    ? "轻点卡包或横向滑动，免费撕开命运首包（必得 A-22 虎艾蒙）"
                    : "轻点卡包，或沿封口横向撕开"}
                </span>
                <ChevronsRight size={15} className="tear-chevron-anim" />
              </div>
              <div className="tear-meter" aria-hidden="true">
                <i style={{ transform: `scaleX(${tearProgress})` }} />
              </div>
            </div>

            {step === "tearing" && !assetsReady && (
              <div
                className={"opening-asset-readiness state-" + assets.status}
                role={assets.status === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                {assets.status === "error" ? (
                  <>
                    <strong>卡面还在念气中</strong>
                    <span>{assets.error || "插画未能完成解码"}</span>
                    <button type="button" className="secondary readiness-retry" onClick={retryOpeningAssets}>
                      <RotateCcw size={14} /> 重新载入卡面
                    </button>
                  </>
                ) : (
                  <>
                    <strong>正在展开卡面</strong>
                    <span>
                      {assets.total > 0
                        ? `${assets.loaded} / ${assets.total} 张插画已解码`
                        : "正在同步岛屿图鉴"}
                    </span>
                    <div className="readiness-progress" aria-hidden="true">
                      <i style={{ transform: `scaleX(${assets.total > 0 ? assetProgress : 0.42})` }} />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className={"reveal-arena" + (resolvedCards.length === 1 ? " is-single" : "")}>
            <div className={`balatro-fan fan-count-${resolvedCards.length}`}>
              {resolvedCards.map((item, i) => {
                const phase = cardPhases[i] || "sealed";
                const isRevealed = phase === "revealed";
                const isAnimating = phase === "charging" || phase === "flipping";
                const isSealed = phase === "sealed";
                const spec = item.reveal;
                const centerOffset = i - (resolvedCards.length - 1) / 2;
                const fanRot = centerOffset * 2.2;
                const fanY = Math.abs(centerOffset) * 4;
                const dramatic = isHighDramaPull(item.card, item.entry.variant);

                // ZERO SPOILERS: Never attach rarity classes while sealed!
                const slotClasses = [
                  "fan-slot",
                  `phase-${phase}`,
                  !isSealed ? `reveal-${spec.kind}` : "",
                  isRevealed ? "is-revealed" : "",
                  isSealed ? "is-sealed" : "",
                  spotlightIdx === i ? "is-spotlighted" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <div
                    key={i}
                    ref={(el) => {
                      slotRefs.current[i] = el;
                    }}
                    className={slotClasses}
                    style={{
                      "--slot-index": i,
                      "--fan-rot": `${fanRot.toFixed(1)}deg`,
                      "--fan-y": `${fanY.toFixed(1)}px`,
                      "--charge-ms": `${spec.chargeMs}ms`,
                      "--flip-ms": `${spec.flipMs}ms`,
                    }}
                    onMouseEnter={() => {
                      if (isSealed) playHoverTick();
                    }}
                  >
                    {/* Backlit Rarity God-Rays, Halo & Shockwaves (ONLY mounted once clicked!) */}
                    {!isSealed && (
                      <div className={"hs-fx-backdrop reveal-" + spec.kind} aria-hidden="true">
                        <div className="hs-backglow" />
                        {(isAnimating || spec.spotlight) && <div className="hs-godrays" />}
                        {phase === "flipping" && (
                          <>
                            <div className="hs-shockwave" />
                            {(spec.spotlight || spec.kind === "holo") && (
                              <div className="hs-shockwave hs-shockwave-2" />
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {isRevealed ? (
                      <div
                        className="fan-card-revealed"
                        role="button"
                        tabIndex={0}
                        aria-label={`查看 ${item.card.name} 详情`}
                        onClick={() => {
                          playClick();
                          onInspect?.(item.card, item.entry.variant);
                        }}
                        onPointerDown={(e) => e.currentTarget.classList.add("is-pressed")}
                        onPointerUp={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onPointerCancel={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onInspect?.(item.card, item.entry.variant);
                          }
                        }}
                      >
                        <CardFace
                          card={item.card}
                          variant={item.entry.variant}
                          tilt
                          idleWobble={dramatic}
                          compact
                          phase={i * 1.15}
                        />
                        <div className="fan-card-caption">
                          <span className={"cap-badge cap-" + spec.kind}>
                            {spec.kind === "alt" && <Sparkles size={11} />}
                            {spec.kind === "mythic" && <Crown size={11} />}
                            {spec.kind === "alt"
                              ? "彩虹全幅"
                              : spec.kind === "mythic"
                                ? "SS 神话"
                                : spec.kind === "cosmos"
                                  ? "✦ S 传说"
                                  : spec.kind === "holo"
                                    ? `${item.card.rank} · 史诗`
                                    : spec.kind === "satin"
                                      ? `${item.card.rank} · 精良`
                                      : `${item.card.rank} · 普通`}
                          </span>
                          <span className="cap-inspect">
                            <Eye size={11} /> 鉴赏
                          </span>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={"fan-card-unflipped phase-" + phase}
                        aria-label={`翻开第 ${i + 1} 张卡`}
                        disabled={isAnimating}
                        onPointerDown={(e) => isSealed && e.currentTarget.classList.add("is-pressed")}
                        onPointerUp={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onPointerCancel={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onClick={() => triggerReveal(i)}
                      >
                        <div className="hs-flip-stage">
                          <div
                            className={
                              "hs-flipper" +
                              (phase === "charging" ? " is-charging" : "") +
                              (phase === "flipping" ? ` is-flipping flip-${spec.kind}` : "")
                            }
                          >
                            {/* Neutral Spoiler-Free Card Back (0deg) */}
                            <div className="hs-face hs-face-back">
                              <CardBack
                                hint={isSealed ? "点击翻开" : ""}
                                compact
                              />
                              {phase === "charging" && (
                                <div className={"hs-rim-crack reveal-" + spec.kind} aria-hidden="true" />
                              )}
                            </div>

                            {/* Pre-mounted Front Face (180deg, mounted only after click so sealed state is 100% spoiler-free!) */}
                            <div className="hs-face hs-face-front" aria-hidden={isSealed}>
                              {!isSealed && (
                                <CardFace
                                  card={item.card}
                                  variant={item.entry.variant}
                                  compact
                                  autoShimmer={false}
                                  phase={i * 1.15}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM TACTILE ACTION DOCK */}
      <footer className="opening-dock">
        {step !== "cards" ? (
          step === "sealed" ? (
            <button
              type="button"
              className="gold-btn dock-cta"
              onClick={triggerAutoRip}
            >
              <Scissors size={16} />
              <span>{isStarter ? "一键撕开命运首包" : "一键撕开封口"}</span>
              <ChevronsRight size={16} />
            </button>
          ) : (
            <div className="opening-dock-status" role="status" aria-live="polite">
              {assets.status === "error" ? (
                <button type="button" className="secondary readiness-retry" onClick={retryOpeningAssets}>
                  <RotateCcw size={14} /> 重新载入卡面
                </button>
              ) : (
                <span>{assetsReady ? "正在铺开卡面…" : "等待卡面解码…"}</span>
              )}
            </div>
          )
        ) : isStarter && done ? (
          <div className="starter-wealth-card" role="status">
            <div className="swc-copy">
              <span className={"swc-eyebrow" + (resolvedCards[0]?.isAlt ? " is-alt" : "")}>
                <Sparkles size={13} />
                {resolvedCards[0]?.isAlt
                  ? "✦ 欧气降临 · 随机获得全幅异画「A-22 虎艾蒙」！"
                  : "✦ 登岛必得伙伴 · 「A-22 虎艾蒙」已收入集卡书"}
              </span>
              <h3>{welcomeReward > 0 ? `虎艾蒙送来了 ${welcomeReward} 金币` : "虎艾蒙的四次元腹袋已开启"}</h3>
              <p>
                每过 <b>5 分钟</b>，腹袋会攒下 <b>10 金币</b>，最多存 30 金币。到商店找虎艾蒙领取，就能用来买卡包。
              </p>
            </div>
            <button
              type="button"
              className="gold-btn swc-cta"
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <span>收下虎艾蒙 · 开始开包</span>
            </button>
          </div>
        ) : (
          <div className="dock-cards-bar">
            <div className="dock-summary">
              {done ? (
                <>
                  <span>本包已全部收入集卡书</span>
                  {altHits > 0 && (
                    <b className="sum-alt">
                      <Sparkles size={13} /> {altHits} 张彩虹全幅
                    </b>
                  )}
                  {highRankHits > 0 && (
                    <b className="sum-gold">
                      <Crown size={13} /> {highRankHits} 张 S/SS 传说
                    </b>
                  )}
                </>
              ) : (
                <span>
                  {isStarter
                    ? "点击卡片唤醒稀有念光，旋转翻开你的首位伙伴「A-22 虎艾蒙」"
                    : "逐张点击翻开 — 稀有度光芒将在翻面前瞬间绽放"}
                </span>
              )}
            </div>

            <div className="dock-actions">
              {!done ? (
                <button
                  type="button"
                  className="gold-btn dock-cta"
                  disabled={sealedCount === 0}
                  onClick={() => {
                    playClick();
                    revealAllCascade();
                  }}
                >
                  <Sparkles size={16} />
                  <span>
                    {sealedCount === 0
                      ? "正在绽放…"
                      : isStarter
                        ? "翻开命运首卡"
                        : "依次全部翻开"}
                  </span>
                </button>
              ) : (
                <>
                  {packConfig && onBuyAgain && (
                    <button
                      type="button"
                      className="secondary dock-again"
                      disabled={!canBuyAgain}
                      onClick={() => {
                        playClick();
                        onBuyAgain(packConfig);
                      }}
                    >
                      <RotateCcw size={15} />
                      <span>{busy ? "取包中…" : "再来一包"}</span>
                      <span className="dock-cost">
                        <Coin size="sm" />
                        {packConfig.cost}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="gold-btn dock-cta"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>收进集卡书</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
