import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Volume2, VolumeX, Layers, Sparkles } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import {
  getParallaxCardAsset,
  getParallaxRaritySpec,
  PARALLAX_CARD_ASSETS,
} from "../utils/parallax-cards.ts";
import {
  evaluateParallaxReveal,
  REVEAL_BEATS,
  type ParallaxRevealMode,
  type RevealBeatId,
} from "../utils/parallax-reveal-timeline.ts";
import { playParallaxRevealCue } from "../utils/parallaxRevealSfx.js";
import "../styles/parallax-reveal.css";

const BASE_DURATION_MS = 3250;

const BEAT_JUMP_PROGRESS: Record<ParallaxRevealMode, Record<RevealBeatId, number>> = {
  materialize: {
    cage: 0.05,
    far: 0.22,
    mid: 0.42,
    near: 0.60,
    hold: 0.72,
    lock: 0.822,
    settled: 1.0,
  },
  "cascade-lock": {
    cage: 0.16,
    far: 0.36,
    mid: 0.52,
    near: 0.66,
    hold: 0.78,
    lock: 0.842,
    settled: 1.0,
  },
};

const SPEED_OPTIONS = [
  { id: "slow", label: "0.5x 慢镜细赏", value: 0.5 },
  { id: "normal", label: "1.0x 戏剧张力", value: 1.0 },
  { id: "fast", label: "1.5x 疾风开包", value: 1.5 },
] as const;

/** Custom SVG Dual Concentric Octagram Shockwave (zero emojis per UI guidelines) */
function ShockwaveBurstSvg({ accent, secondary }: { accent: string; secondary: string }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true">
      <circle cx="200" cy="200" r="168" stroke={accent} strokeWidth="2.8" strokeOpacity="0.9" />
      <circle cx="200" cy="200" r="142" stroke={secondary} strokeWidth="1.5" strokeDasharray="12 10" strokeOpacity="0.82" />
      <polygon
        points="200,18 228,154 364,200 228,246 200,382 172,246 36,200 172,154"
        stroke={accent}
        strokeWidth="2.2"
        fill="none"
        strokeOpacity="0.82"
      />
      <polygon
        points="72,72 200,144 328,72 256,200 328,328 200,256 72,328 144,200"
        stroke={secondary}
        strokeWidth="1.4"
        fill="none"
        strokeOpacity="0.58"
      />
    </svg>
  );
}

export interface ParallaxCardRevealStageProps {
  initialCardId?: string;
  initialMode?: ParallaxRevealMode;
  /** Optional frozen progress (0..1) for deterministic Storybook/QA inspection */
  initialProgress?: number | null;
  autoPlay?: boolean;
}

export const ParallaxCardRevealStage: React.FC<ParallaxCardRevealStageProps> = ({
  initialCardId = "081",
  initialMode = "materialize",
  initialProgress = null,
  autoPlay = true,
}) => {
  const { lang, t, tx, cardNameById } = useI18n();
  const [cardId, setCardId] = useState(initialCardId);
  const [mode, setMode] = useState<ParallaxRevealMode>(initialMode);
  const [speed, setSpeed] = useState<number>(1.0);
  const [soundOn, setSoundOn] = useState<boolean>(false);
  const [showLayerTags, setShowLayerTags] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(initialProgress === null && autoPlay);
  const [progress, setProgress] = useState<number>(initialProgress ?? 0);

  const rafRef = useRef<number>(0);
  const lastTsRef = useRef<number>(0);
  const lastCueRef = useRef<RevealBeatId | null>(null);
  const progressRef = useRef<number>(progress);
  progressRef.current = progress;

  const card = getCatalogCard(cardId);
  const asset = getParallaxCardAsset(cardId);
  const spec = asset ? getParallaxRaritySpec(asset.rarity) : null;
  const isSovereign = asset?.rarity === "sovereign-parallax";

  const frame = useMemo(() => {
    if (!asset) return null;
    return evaluateParallaxReveal(progress, mode, {
      far: asset.tuning.far.scale,
      mid: asset.tuning.mid.scale,
      near: asset.tuning.near.scale,
    });
  }, [asset, mode, progress]);

  // Trigger optional procedural Web Audio cue whenever playback enters a new beat
  useEffect(() => {
    if (!frame || !playing || !soundOn) return;
    if (frame.beat.id !== lastCueRef.current) {
      lastCueRef.current = frame.beat.id;
      if (frame.beat.id !== "settled") {
        playParallaxRevealCue(frame.beat.id, isSovereign);
      }
    }
  }, [frame, isSovereign, playing, soundOn]);

  // 60/120fps playback loop
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      lastTsRef.current = 0;
      return;
    }

    const tick = (now: number) => {
      if (!lastTsRef.current) {
        lastTsRef.current = now;
      }
      const dt = Math.min(64, now - lastTsRef.current);
      lastTsRef.current = now;

      const deltaP = (dt / BASE_DURATION_MS) * speed;
      const nextP = Math.min(1, progressRef.current + deltaP);
      progressRef.current = nextP;
      setProgress(nextP);

      if (nextP >= 1) {
        setPlaying(false);
        rafRef.current = 0;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [playing, speed]);

  const replay = useCallback(
    (nextCardId?: string, nextMode?: ParallaxRevealMode) => {
      if (nextCardId) setCardId(nextCardId);
      if (nextMode) setMode(nextMode);
      lastCueRef.current = null;
      lastTsRef.current = 0;
      progressRef.current = 0;
      setProgress(0);
      setPlaying(true);
    },
    [],
  );

  const togglePlay = useCallback(() => {
    if (progressRef.current >= 0.995) {
      replay();
      return;
    }
    lastTsRef.current = 0;
    setPlaying((v) => !v);
  }, [replay]);

  const scrubTo = useCallback((nextP: number) => {
    setPlaying(false);
    lastCueRef.current = null;
    progressRef.current = nextP;
    setProgress(nextP);
  }, []);

  if (!card || !asset || !spec || !frame) return null;
  const displayName = cardNameById(card.id, card.name);
  const localizedCard = lang === "zh" ? card : { ...card, name: displayName };

  const isComplete = progress >= 0.998;
  const shockScale = 0.42 + frame.shockwave * 1.65;
  const shockOpacity = frame.shockwave > 0 ? Math.sin(frame.shockwave * Math.PI) * 0.95 : frame.layerPulse * 0.42;
  const shockRot = frame.shockwave * 42;
  const raysOpacity = Math.min(0.9, frame.foilOverdrive * 0.72 + (isComplete ? 0.16 : 0.08));

  return (
    <div className="gip-reveal-shell">
      {/* Immersive Spotlight Theatre Arena (physically shakes on heavy slams & magnetic lock!) */}
      <section
        className="gip-reveal-arena"
        style={
          {
            "--stage-glow": asset.ambientGlow,
            transform:
              Math.abs(frame.camera.arenaShakeX) > 0.05 || Math.abs(frame.camera.arenaShakeY) > 0.05
                ? `translate3d(${frame.camera.arenaShakeX.toFixed(2)}px, ${frame.camera.arenaShakeY.toFixed(2)}px, 0)`
                : undefined,
          } as React.CSSProperties
        }
      >
        <div
          className="gip-reveal-veil"
          style={{ opacity: frame.stageDim.toFixed(3) }}
          aria-hidden="true"
        />
        <div
          className="gip-reveal-aura"
          style={{
            opacity: (0.42 + frame.foilOverdrive * 0.55 + frame.layerPulse * 0.28).toFixed(3),
            transform: `translate(-50%, -50%) scale(${(0.92 + frame.foilOverdrive * 0.26).toFixed(3)})`,
          }}
          aria-hidden="true"
        />
        <div
          className="gip-reveal-rays"
          style={{
            opacity: raysOpacity.toFixed(3),
            transform: `rotate(${(progress * 28).toFixed(1)}deg)`,
          }}
          aria-hidden="true"
        />
        <div
          className="gip-reveal-shockwave"
          style={{
            opacity: shockOpacity.toFixed(3),
            transform: `translate(-50%, -50%) scale(${shockScale.toFixed(3)}) rotate(${shockRot.toFixed(1)}deg)`,
          }}
          aria-hidden="true"
        >
          <ShockwaveBurstSvg accent={spec.accent} secondary={asset.themeAccent} />
        </div>

        {/* Full-width horizontal anamorphic lens flare + supernova flash on slams */}
        <div
          className="gip-anamorphic-flare"
          style={{
            opacity: frame.anamorphicFlare.toFixed(3),
            transform: `translateY(-50%) scaleX(${(0.45 + frame.anamorphicFlare * 0.9).toFixed(3)}) scaleY(${(0.35 + frame.anamorphicFlare * 1.15).toFixed(3)})`,
          }}
          aria-hidden="true"
        />
        <div
          className="gip-arena-superflash"
          style={{ opacity: (frame.impactFlash * 0.72).toFixed(3) }}
          aria-hidden="true"
        />

        {/* Top Ceremonial Beat Callout */}
        <header className="gip-reveal-banner">
          <span className="gip-reveal-beat-pill">
            <b>{frame.beat.labelEn}</b>
            <span>{tx(frame.beat.labelZh)}</span>
            <span style={{ opacity: 0.65 }}>·</span>
            <span style={{ color: spec.accent }}>{tx(spec.badgeText)}</span>
          </span>
          <h2 className="gi-title gip-reveal-headline">
            {isComplete
              ? t("№ {num} {name} · 具现完成，移动指针赏玩", { num: card.number, name: displayName })
              : frame.beat.id === "lock"
                ? t("{title} · 磁吸合拢", { title: lang === "en" ? spec.titleEn : tx(spec.titleZh) })
                : `№ ${card.number} ${displayName} · ${lang === "en" ? asset.mechanismEn : tx(asset.mechanismZh)}`}
          </h2>
        </header>

        {/* Center Hero Card */}
        <div className="gip-reveal-card-slot">
          <ParallaxCardFace
            card={localizedCard}
            asset={asset}
            revealProgress={isComplete ? null : progress}
            revealMode={mode}
            showRevealLayerTags={showLayerTags}
            showcase={isComplete}
            depthIntensity={1.15}
            foilIntensity={1.05}
          />
        </div>

        {/* Interactive 7-Beat Progress Rail */}
        <nav className="gip-beat-rail" aria-label={t("开卡演出分镜节点")}>
          {REVEAL_BEATS.map((beat) => {
            const isActive = frame.beat.id === beat.id;
            const isPassed = beat.index < frame.beat.index;
            return (
              <button
                key={beat.id}
                type="button"
                className={`gip-beat-btn ${isActive ? "is-active" : isPassed ? "is-passed" : ""}`}
                onClick={() => scrubTo(BEAT_JUMP_PROGRESS[mode][beat.id])}
              >
                <small>{beat.labelEn}</small>
                <span>{tx(beat.labelZh)}</span>
              </button>
            );
          })}
        </nav>
      </section>

      {/* Tactile Director Controls Deck */}
      <section className="gi-panel gip-reveal-controls">
        {/* Timeline Scrubber */}
        <div className="gip-scrubber-bar">
          <button type="button" className="gi-btn gi-btn--sm" onClick={() => replay()}>
            <RotateCcw size={15} /> {t("重播开卡演出")}
          </button>
          <button
            type="button"
            className="gi-btn gi-btn--sm gi-btn--night"
            onClick={togglePlay}
            aria-label={playing ? t("暂停") : t("播放")}
          >
            {playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? t("暂停") : isComplete ? t("再播一次") : t("继续")}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.002"
            value={progress}
            aria-label={t("演出时间轴")}
            onChange={(e) => scrubTo(Number(e.target.value))}
          />
          <span className="gip-scrubber-pct">{Math.round(progress * 100)}%</span>
        </div>

        {/* Mode + Card + Speed + Sound Controls */}
        <div className="gip-reveal-row">
          <div className="gip-reveal-group">
            <span style={{ fontSize: 12, color: "var(--on-night-3)" }}>{t("演出编排：")}</span>
            <button
              type="button"
              className={`gi-chip ${mode === "materialize" ? "is-on" : ""}`}
              aria-pressed={mode === "materialize"}
              onClick={() => replay(undefined, "materialize")}
            >
              <Sparkles size={13} /> {t("逐层具现合拢")}
            </button>
            <button
              type="button"
              className={`gi-chip ${mode === "cascade-lock" ? "is-on" : ""}`}
              aria-pressed={mode === "cascade-lock"}
              onClick={() => replay(undefined, "cascade-lock")}
            >
              <Layers size={13} /> {t("破境逐层压合")}
            </button>
          </div>

          <div className="gip-reveal-group">
            <span style={{ fontSize: 12, color: "var(--on-night-3)" }}>{t("切换卡牌：")}</span>
            {PARALLAX_CARD_ASSETS.map((entry) => {
              const c = getCatalogCard(entry.cardId);
              if (!c) return null;
              return (
                <button
                  key={entry.cardId}
                  type="button"
                  className={`gi-chip ${cardId === entry.cardId ? "is-on" : ""}`}
                  aria-pressed={cardId === entry.cardId}
                  onClick={() => replay(entry.cardId)}
                >
                  {c.rank}★ {cardNameById(c.id, c.name)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="gip-reveal-row">
          <div className="gip-reveal-group">
            <span style={{ fontSize: 12, color: "var(--on-night-3)" }}>{t("节奏倍率：")}</span>
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`gi-chip ${speed === opt.value ? "is-on" : ""}`}
                aria-pressed={speed === opt.value}
                onClick={() => setSpeed(opt.value)}
              >
                {t(opt.label)}
              </button>
            ))}
          </div>

          <div className="gip-reveal-group">
            <button
              type="button"
              className={`gi-chip ${showLayerTags ? "is-on" : ""}`}
              aria-pressed={showLayerTags}
              onClick={() => setShowLayerTags((v) => !v)}
            >
              <Layers size={13} /> {t("分层标牌")}
            </button>
            <button
              type="button"
              className={`gi-chip ${soundOn ? "is-on" : ""}`}
              aria-pressed={soundOn}
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                if (next) playParallaxRevealCue("mid", isSovereign);
              }}
            >
              {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {soundOn ? t("仪式音效：开") : t("仪式音效：关")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ParallaxCardRevealStage;
