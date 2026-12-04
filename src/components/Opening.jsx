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
import { getRarityTier, isHighDramaPull } from "../utils/rarity";
import {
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

const ALT_BURST_COLORS = [
  "#fff5be",
  "#ffd166",
  "#ff8ae2",
  "#7df3ff",
  "#9effc8",
  "#ffffff",
];

const MYTHIC_BURST_COLORS = ["#fff9d4", "#ffd966", "#f0a928", "#ffffff"];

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

  // Phases: "sealed" -> "tearing" -> "cards"
  const [step, setStep] = useState("sealed");
  const [tearProgress, setTearProgress] = useState(0);
  const [tearDir, setTearDir] = useState(1);
  const [shown, setShown] = useState([]);
  const [shaking, setShaking] = useState(false);
  const [flashMode, setFlashMode] = useState(""); // "" | "pack" | "mythic" | "alt"
  const [callout, setCallout] = useState(null); // { title, sub, kind }
  const [ripFinished, setRipFinished] = useState(false);

  const stageRef = useRef(null);
  const closeButtonRef = useRef(null);
  const burstRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, width: 220 });
  const timersRef = useRef([]);
  const autoRipRaf = useRef(0);
  const rippingRef = useRef(false);

  // Reset cleanly if user hits "Buy Again" and openingId changes
  useEffect(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    cancelAnimationFrame(autoRipRaf.current);
    rippingRef.current = false;
    setStep("sealed");
    setTearProgress(0);
    setTearDir(1);
    setShown([]);
    setShaking(false);
    setFlashMode("");
    setCallout(null);
    setRipFinished(false);
  }, [opening.openingId]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";

    // The fixed overlay owns the interaction while it is mounted. Move focus
    // off the now-covered purchase button without asking the browser to scroll.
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
        return {
          entry,
          card,
          tier: getRarityTier(card),
          isAlt: entry.variant === "alt",
        };
      }),
    [opening.cards, byId],
  );

  // `main.jsx` owns the purchase-scoped preload. Opening only consumes that
  // state so a retry decodes the same already-purchased result.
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

  const completeRip = useCallback(() => {
    if (rippingRef.current) return;
    rippingRef.current = true;
    setTearProgress(1);
    setStep("tearing");
    setRipFinished(false);
    setShaking(true);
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
    queueTimer(() => setShaking(false), 380);
    queueTimer(() => setFlashMode(""), 560);
    queueTimer(
      () => {
        setRipFinished(true);
      },
      reduced ? 40 : 620,
    );
  }, [emitCenter, id, queueTimer]);

  // The pouch animation may finish before the purchase-scoped preload has
  // completed. Keep the already-purchased result in the torn state until every
  // visible art asset is decoded.
  useEffect(() => {
    if (step !== "tearing" || !ripFinished || !assetsReady) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setStep("cards"), reduced ? 0 : 90);
    return () => clearTimeout(timer);
  }, [assetsReady, ripFinished, step]);

  // Smooth animated tear when user clicks "一键撕开" button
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
      // Ease out cubic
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

  // Interactive horizontal drag-to-tear on the pack stage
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

  // Flip a single card with rarity-calibrated drama & particle burst
  const flipCard = useCallback(
    (index, event = null) => {
      const item = resolvedCards[index];
      if (!item) return;

      setShown((prev) => {
        if (prev.includes(index)) return prev;
        return [...prev, index];
      });

      playCardFlip(item.tier.soundTier, item.isAlt);
      if (welcomeReward > 0) playCoinClaim();

      // Compute burst origin from clicked card or fan slot
      let bx = (stageRef.current?.clientWidth || 800) * (0.18 + index * 0.16);
      let by = (stageRef.current?.clientHeight || 600) * 0.48;
      if (event?.currentTarget && stageRef.current) {
        const sr = stageRef.current.getBoundingClientRect();
        const cr = event.currentTarget.getBoundingClientRect();
        bx = cr.left - sr.left + cr.width / 2;
        by = cr.top - sr.top + cr.height / 2;
      }

      if (item.isAlt) {
        setShaking(true);
        setFlashMode("alt");
        setCallout({
          kind: "alt",
          title: `✦ 全幅异画 · ${item.card.name}`,
          sub: `${item.card.number} · ${item.tier.label}`,
        });
        burstRef.current?.emit(bx, by, {
          count: 74,
          colors: ALT_BURST_COLORS,
          speed: 440,
          spread: Math.PI * 2,
          size: 4.8,
          gravity: 190,
          life: 1.25,
        });
        queueTimer(() => setShaking(false), 360);
        queueTimer(() => setFlashMode(""), 620);
        queueTimer(() => setCallout(null), 2600);
      } else if (item.tier.id === "mythic" || item.tier.id === "cosmos") {
        setShaking(item.tier.id === "mythic");
        setFlashMode("mythic");
        setCallout({
          kind: item.tier.id,
          title: `${item.tier.id === "mythic" ? "★ SS 秘宝" : "✧ S 级珍稀"} · ${item.card.name}`,
          sub: `${item.card.number} · ${item.tier.label}`,
        });
        burstRef.current?.emit(bx, by, {
          count: item.tier.id === "mythic" ? 56 : 36,
          colors: MYTHIC_BURST_COLORS,
          speed: 360,
          spread: Math.PI * 2,
          size: 4.1,
          gravity: 210,
          life: 1.05,
        });
        queueTimer(() => setShaking(false), 280);
        queueTimer(() => setFlashMode(""), 460);
        queueTimer(() => setCallout(null), 2200);
      } else if (item.tier.id === "holo") {
        burstRef.current?.emit(bx, by, {
          count: 20,
          colors: ["#a2ffe6", "#ffe596", "#ffffff"],
          speed: 240,
          spread: Math.PI * 2,
          size: 3.1,
          life: 0.75,
        });
      } else {
        burstRef.current?.emit(bx, by, {
          count: 8,
          colors: ["#f0dfba", "#ffffff"],
          speed: 150,
          spread: Math.PI * 2,
          size: 2.2,
          life: 0.5,
        });
      }
    },
    [queueTimer, resolvedCards, welcomeReward],
  );

  // Staggered dramatic reveal-all cascade!
  const revealAllCascade = useCallback(() => {
    const remaining = resolvedCards
      .map((_, i) => i)
      .filter((i) => !shown.includes(i));
    if (remaining.length === 0) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setShown(resolvedCards.map((_, i) => i));
      return;
    }

    remaining.forEach((cardIdx, stepIdx) => {
      queueTimer(() => {
        flipCard(cardIdx);
      }, stepIdx * 190);
    });
  }, [flipCard, queueTimer, resolvedCards, shown]);

  const done = shown.length === resolvedCards.length;
  const altHits = resolvedCards.filter((x) => x.isAlt).length;
  const highRankHits = resolvedCards.filter(
    (x) => x.tier.id === "mythic" || x.tier.id === "cosmos",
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
        shaking ? "stage-shake" : "",
        flashMode ? "flash-" + flashMode : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title + " · 拆包舞台"}
    >
      {/* Swirling dark velvet Nen radial atmosphere */}
      <div className="opening-bg-swirl" aria-hidden="true" />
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
              已揭示 <b>{shown.length}</b> / {resolvedCards.length}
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

      {/* High-Rarity Celebration Callout Toast */}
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
                const isUp = shown.includes(i);
                const centerOffset = i - (resolvedCards.length - 1) / 2;
                const fanRot = centerOffset * 3.8;
                const fanY = Math.abs(centerOffset) * Math.abs(centerOffset) * 5.5;
                const dramatic = isHighDramaPull(item.card, item.entry.variant);

                return (
                  <div
                    key={i}
                    className={[
                      "fan-slot",
                      isUp ? "is-revealed" : "is-sealed",
                      item.isAlt ? "is-alt" : "",
                      "rank-" + item.tier.id,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{
                      "--slot-index": i,
                      "--fan-rot": `${fanRot.toFixed(1)}deg`,
                      "--fan-y": `${fanY.toFixed(1)}px`,
                    }}
                    onMouseEnter={() => {
                      if (!isUp) playHoverTick();
                    }}
                  >
                    {isUp ? (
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
                          {item.isAlt ? (
                            <span className="cap-badge cap-alt">
                              <Sparkles size={11} /> 全幅异画
                            </span>
                          ) : item.tier.id === "mythic" ? (
                            <span className="cap-badge cap-mythic">
                              <Crown size={11} /> SS 秘宝
                            </span>
                          ) : item.tier.id === "cosmos" ? (
                            <span className="cap-badge cap-cosmos">
                              ✦ S 珍稀
                            </span>
                          ) : (
                            <span className="cap-badge cap-std">
                              {item.card.rank} · {item.tier.short}
                            </span>
                          )}
                          <span className="cap-inspect">
                            <Eye size={11} /> 鉴赏
                          </span>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="fan-card-unflipped"
                        aria-label={`翻开第 ${i + 1} 张卡`}
                        onPointerDown={(e) => e.currentTarget.classList.add("is-pressed")}
                        onPointerUp={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onPointerCancel={(e) => e.currentTarget.classList.remove("is-pressed")}
                        onClick={(e) => flipCard(i, e)}
                      >
                        <CardBack
                          auraTier={item.tier}
                          isAlt={item.isAlt}
                          hint="点击翻开"
                          compact
                        />
                        {item.isAlt && (
                          <span className="sneak-hint sneak-alt">✦ 异常念气</span>
                        )}
                        {!item.isAlt && item.tier.id === "mythic" && (
                          <span className="sneak-hint sneak-mythic">★ 强烈金光</span>
                        )}
                        {!item.isAlt && item.tier.id === "cosmos" && (
                          <span className="sneak-hint sneak-cosmos">✧ 珍稀波动</span>
                        )}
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
                      <Sparkles size={13} /> {altHits} 张全幅异画
                    </b>
                  )}
                  {highRankHits > 0 && (
                    <b className="sum-gold">
                      <Crown size={13} /> {highRankHits} 张 S/SS 珍稀
                    </b>
                  )}
                </>
              ) : (
                <span>
                  {isStarter
                    ? "点击卡片翻开你的登岛首位伙伴「A-22 虎艾蒙」（随机普通 / 全幅异画）"
                    : "逐张点击翻开，翻开后可点击单卡 3D 放大鉴赏"}
                </span>
              )}
            </div>

            <div className="dock-actions">
              {!done ? (
                <button
                  type="button"
                  className="gold-btn dock-cta"
                  onClick={() => {
                    playClick();
                    revealAllCascade();
                  }}
                >
                  <Sparkles size={16} />
                  <span>{isStarter ? "翻开命运首卡" : "依次全部翻开"}</span>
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
