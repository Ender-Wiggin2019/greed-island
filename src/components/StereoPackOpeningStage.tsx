import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Layers,
  RotateCcw,
  Scissors,
  Sparkles,
  Volume2,
  VolumeX,
  Check,
  ChevronsRight,
} from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import CardFaceRaw, { CardBack as CardBackRaw } from "./CardFace.jsx";
import { PackArt as PackArtRaw } from "./Pack.jsx";
import { BurstCanvas as BurstCanvasRaw } from "./AmbientField.jsx";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import type { CardCatalogEntry } from "../domain/types.ts";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import {
  getParallaxCardAsset,
  getParallaxRaritySpec,
  STEREO_FULL_ART_ACCESS_LABEL,
} from "../utils/parallax-cards.ts";
import {
  evaluateParallaxReveal,
  type ParallaxRevealMode,
  type RevealBeatId,
} from "../utils/parallax-reveal-timeline.ts";
import { playParallaxRevealCue } from "../utils/parallaxRevealSfx.js";
import "../styles/cards.css";
import "../styles/opening.css";
import "../styles/opening-cast.css";
import "../styles/stereo-pack-opening.css";

const CardFace = CardFaceRaw as React.ComponentType<{
  card: CardCatalogEntry;
  variant?: "normal" | "alt";
  tilt?: boolean;
  showcase?: boolean;
  flipped?: boolean;
  phase?: number;
}>;

const CardBack = CardBackRaw as React.ComponentType<{
  hint?: string;
  isAlt?: boolean;
}>;

const PackArt = PackArtRaw as React.ComponentType<{
  id: string;
  large?: boolean;
  charging?: boolean;
  compressing?: boolean;
  torn?: boolean;
  tearProgress?: number;
  tearDir?: number;
  interactive?: boolean;
}>;

interface BurstCanvasHandle {
  emit: (x: number, y: number, opts?: Record<string, unknown>) => void;
  emitRing: (x: number, y: number, opts?: Record<string, unknown>) => void;
  emitImplosion: (x: number, y: number, opts?: Record<string, unknown>) => void;
  emitRain: (opts?: Record<string, unknown>) => void;
}

const BurstCanvas = BurstCanvasRaw as React.ForwardRefExoticComponent<
  { className?: string } & React.RefAttributes<BurstCanvasHandle>
>;

export type PackOpeningPhase =
  | "sealed"
  | "tearing"
  | "dealt"
  | "fullart-splash"
  | "stereo-fracture"
  | "assembling"
  | "climax"
  | "summary";

interface CuratedPackPreset {
  id: string;
  packId: "stereo_art";
  label: string;
  packTitle: string;
  cards: [
    { cardId: string; finish: "normal" },
    { cardId: string; finish: "normal" },
    { cardId: string; finish: "stereo" },
  ];
}

const CURATED_PACKS: readonly CuratedPackPreset[] = Object.freeze([
  {
    id: "pack-081",
    packId: "stereo_art",
    label: "立体全幅包 · SS★ 蓝色行星",
    packTitle: "立体全幅包",
    cards: [
      { cardId: "025", finish: "normal" },
      { cardId: "013", finish: "normal" },
      { cardId: "081", finish: "stereo" },
    ],
  },
  {
    id: "pack-017",
    packId: "stereo_art",
    label: "立体全幅包 · SS★ 大天使的气息",
    packTitle: "立体全幅包",
    cards: [
      { cardId: "022", finish: "normal" },
      { cardId: "049", finish: "normal" },
      { cardId: "017", finish: "stereo" },
    ],
  },
  {
    id: "pack-051",
    packId: "stereo_art",
    label: "立体全幅包 · S★ 掌上飞龙",
    packTitle: "立体全幅包",
    cards: [
      { cardId: "074", finish: "normal" },
      { cardId: "085", finish: "normal" },
      { cardId: "051", finish: "stereo" },
    ],
  },
  {
    id: "pack-080",
    packId: "stereo_art",
    label: "立体全幅包 · S★ 浮游石",
    packTitle: "立体全幅包",
    cards: [
      { cardId: "079", finish: "normal" },
      { cardId: "087", finish: "normal" },
      { cardId: "080", finish: "stereo" },
    ],
  },
]);

const STAGE_STEPS: ReadonlyArray<{ id: string; label: string; phases: PackOpeningPhase[] }> = [
  { id: "tear", label: "1 撕包", phases: ["sealed", "tearing"] },
  { id: "deal", label: "2 翻牌", phases: ["dealt"] },
  { id: "fullart", label: "3 全幅播报", phases: ["fullart-splash"] },
  { id: "rift", label: "4 破境", phases: ["stereo-fracture"] },
  { id: "assemble", label: "5 立体组装", phases: ["assembling", "climax"] },
  { id: "summary", label: "6 战果", phases: ["summary"] },
];

/** Custom SVG Prismatic Full-Art Broadcast Crest (zero emojis) */
function FullArtCrestSvg() {
  return (
    <svg className="gipo-fullart-crest" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="gi-prism-crest" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff5ad6" />
          <stop offset="32%" stopColor="#ffe866" />
          <stop offset="68%" stopColor="#48ffe0" />
          <stop offset="100%" stopColor="#9f6cff" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="52" stroke="url(#gi-prism-crest)" strokeWidth="2.5" strokeDasharray="8 6" />
      <polygon
        points="60,6 73,47 114,60 73,73 60,114 47,73 6,60 47,47"
        fill="url(#gi-prism-crest)"
        fillOpacity="0.28"
        stroke="#fff8cc"
        strokeWidth="2.4"
      />
      <polygon points="60,26 70,50 94,60 70,70 60,94 50,70 26,60 50,50" fill="#fffce4" />
    </svg>
  );
}

/** Custom SVG Diagonal Prismatic Dimension Rift Crack (Stereo Full-Art Fracture!) */
function DimensionRiftSvg({ accent, secondary }: { accent: string; secondary: string }) {
  return (
    <svg className="gipo-rift-svg" viewBox="0 0 1000 640" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <path
        d="M-40 560 L210 420 L310 448 L495 315 L540 342 L745 190 L820 212 L1050 60"
        stroke={secondary}
        strokeWidth="22"
        strokeOpacity="0.34"
        strokeLinecap="square"
      />
      <path
        d="M-40 560 L210 420 L310 448 L495 315 L540 342 L745 190 L820 212 L1050 60"
        stroke={accent}
        strokeWidth="9"
        strokeLinecap="square"
      />
      <path
        d="M-40 560 L210 420 L310 448 L495 315 L540 342 L745 190 L820 212 L1050 60"
        stroke="#ffffff"
        strokeWidth="3.5"
        strokeLinecap="square"
      />
      {/* Secondary splinter cracks branching off the main rift */}
      <path d="M310 448 L365 545 M495 315 L440 205 M540 342 L645 430 M745 190 L690 88" stroke={secondary} strokeWidth="3.5" strokeOpacity="0.9" />
      <path d="M310 448 L365 545 M495 315 L440 205 M540 342 L645 430 M745 190 L690 88" stroke="#ffffff" strokeWidth="1.4" />
    </svg>
  );
}

/** Custom SVG Octagram Shockwave Ring for Magnetic Slam-Lock */
function LockShockwaveSvg({ accent, secondary }: { accent: string; secondary: string }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true">
      <circle cx="200" cy="200" r="174" stroke={accent} strokeWidth="3.2" strokeOpacity="0.95" />
      <circle cx="200" cy="200" r="146" stroke={secondary} strokeWidth="1.8" strokeDasharray="14 10" strokeOpacity="0.86" />
      <polygon
        points="200,14 226,154 366,200 226,246 200,386 174,246 34,200 174,154"
        stroke={accent}
        strokeWidth="2.4"
        fill="none"
        strokeOpacity="0.88"
      />
      <polygon
        points="66,66 200,140 334,66 260,200 334,334 200,260 66,334 140,200"
        stroke={secondary}
        strokeWidth="1.5"
        fill="none"
        strokeOpacity="0.65"
      />
    </svg>
  );
}

export interface StereoPackOpeningStageProps {
  initialPackPresetId?: string;
  initialRevealMode?: ParallaxRevealMode;
}

export const StereoPackOpeningStage: React.FC<StereoPackOpeningStageProps> = ({
  initialPackPresetId = "pack-081",
  initialRevealMode = "materialize",
}) => {
  const { lang, t, tx, cardNameById } = useI18n();
  const [presetId, setPresetId] = useState(initialPackPresetId);
  const [revealMode, setRevealMode] = useState<ParallaxRevealMode>(initialRevealMode);
  const [phase, setPhase] = useState<PackOpeningPhase>("sealed");
  const [tearProgress, setTearProgress] = useState(0);
  const [tearDir, setTearDir] = useState(1);
  const [packCharging, setPackCharging] = useState(false);
  const [packCompressing, setPackCompressing] = useState(false);
  const [packTorn, setPackTorn] = useState(false);
  const [flippedSlots, setFlippedSlots] = useState<[boolean, boolean]>([false, false]);
  const [rainbowFlashKey, setRainbowFlashKey] = useState(0);
  const [assembleProgress, setAssembleProgress] = useState<number>(0);
  const [climaxExploded, setClimaxExploded] = useState(false);
  const [showLayerTags, setShowLayerTags] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const burstRef = useRef<BurstCanvasHandle | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; width: number }>({
    active: false,
    startX: 0,
    width: 280,
  });
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number>(0);
  const lastCueRef = useRef<RevealBeatId | null>(null);
  const layerBurstsFiredRef = useRef<{ mid: boolean; near: boolean; lock: boolean }>({
    mid: false,
    near: false,
    lock: false,
  });
  const soundRef = useRef<boolean>(soundOn);
  soundRef.current = soundOn;

  const preset = CURATED_PACKS.find((p) => p.id === presetId) || CURATED_PACKS[0];
  const card1 = getCatalogCard(preset.cards[0].cardId);
  const card2 = getCatalogCard(preset.cards[1].cardId);
  const card3 = getCatalogCard(preset.cards[2].cardId);
  const stereoAsset = getParallaxCardAsset(preset.cards[2].cardId);
  const stereoSpec = stereoAsset ? getParallaxRaritySpec(stereoAsset.rarity) : null;
  const isSovereign = stereoAsset?.rarity === "sovereign-parallax";

  const clearAsync = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  useEffect(() => clearAsync, [clearAsync]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const getStageCenter = useCallback(() => {
    const el = stageRef.current;
    if (!el) return { x: 440, y: 310 };
    const r = el.getBoundingClientRect();
    return { x: r.width * 0.5, y: r.height * 0.48 };
  }, []);

  const sfx = useCallback(
    (cue: string) => {
      if (soundRef.current) playParallaxRevealCue(cue, isSovereign);
    },
    [isSovereign],
  );

  const resetPack = useCallback(
    (nextPresetId?: string) => {
      clearAsync();
      if (nextPresetId) setPresetId(nextPresetId);
      setPhase("sealed");
      setTearProgress(0);
      setTearDir(1);
      setPackCharging(false);
      setPackCompressing(false);
      setPackTorn(false);
      setFlippedSlots([false, false]);
      setAssembleProgress(0);
      setClimaxExploded(false);
      lastCueRef.current = null;
      layerBurstsFiredRef.current = { mid: false, near: false, lock: false };
    },
    [clearAsync],
  );

  const completeTearSequence = useCallback(() => {
    clearAsync();
    setPhase("tearing");
    setTearProgress(1);
    setPackCharging(true);
    sfx("pack-tear");

    const { x, y } = getStageCenter();
    burstRef.current?.emit(x, y - 90, {
      count: 32,
      colors: ["#fff6c2", "#ffd83d", "#5ef2ff", "#ffffff"],
      speed: 320,
      glow: true,
    });

    schedule(() => setPackCompressing(true), 230);

    schedule(() => {
      setPackCharging(false);
      setPackCompressing(false);
      setPackTorn(true);
      sfx("pack-burst");
      const c = getStageCenter();
      burstRef.current?.emit(c.x, c.y - 26, {
        count: 72,
        colors: ["#fffbe0", "#ffd83d", "#ff68d4", "#5ef2ff", "#ffffff"],
        speed: 440,
        glow: true,
      });
      burstRef.current?.emitRing(c.x, c.y - 26, {
        startRadius: 20,
        endRadius: 320,
        color: "#ffe896",
        lineWidth: 3.5,
      });
    }, 460);

    schedule(() => setPhase("dealt"), 940);
  }, [clearAsync, getStageCenter, schedule, sfx]);

  const handlePackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (phase !== "sealed") return;
      const rect = e.currentTarget.getBoundingClientRect();
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        width: Math.max(160, rect.width * 0.65),
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [phase],
  );

  const handlePackPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragStateRef.current.active || phase !== "sealed") return;
      const dx = e.clientX - dragStateRef.current.startX;
      setTearDir(dx < 0 ? -1 : 1);
      const next = Math.min(1, Math.abs(dx) / dragStateRef.current.width);
      setTearProgress(next);

      if (next > 0.14 && Math.random() < 0.35 && stageRef.current) {
        const sr = stageRef.current.getBoundingClientRect();
        burstRef.current?.emit(e.clientX - sr.left, e.clientY - sr.top, {
          count: 3,
          colors: ["#fff8c8", "#5ef2ff", "#ffd83d"],
          speed: 140,
          life: 0.35,
          glow: true,
        });
      }

      if (next >= 0.72) {
        dragStateRef.current.active = false;
        completeTearSequence();
      }
    },
    [completeTearSequence, phase],
  );

  const handlePackPointerUp = useCallback(() => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    if (phase === "sealed") setTearProgress(0);
  }, [phase]);

  const flipSlot = useCallback(
    (idx: 0 | 1) => {
      setFlippedSlots((prev) => {
        if (prev[idx]) return prev;
        const next: [boolean, boolean] = [...prev] as [boolean, boolean];
        next[idx] = true;
        return next;
      });
      sfx(idx === 1 ? "card-flip-alt" : "card-flip");
      const { x, y } = getStageCenter();
      const offsetX = idx === 0 ? -210 : 0;
      burstRef.current?.emit(x + offsetX, y, {
        count: idx === 1 ? 36 : 20,
        colors: idx === 1 ? ["#d47eff", "#6ed8ff", "#fff8cc", "#ffffff"] : ["#fff6d4", "#8ce4ff", "#ffffff"],
        speed: idx === 1 ? 290 : 210,
        glow: idx === 1,
      });
    },
    [getStageCenter, sfx],
  );

  const runAssemblySequence = useCallback(() => {
    if (!stereoAsset) return;
    clearAsync();
    setPhase("assembling");
    setClimaxExploded(false);
    setAssembleProgress(0);
    lastCueRef.current = null;
    layerBurstsFiredRef.current = { mid: false, near: false, lock: false };

    const startTs = performance.now();
    const duration = 2950;
    const scales = {
      far: stereoAsset.tuning.far.scale,
      mid: stereoAsset.tuning.mid.scale,
      near: stereoAsset.tuning.near.scale,
    };

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTs) / duration);
      setAssembleProgress(p);

      const frame = evaluateParallaxReveal(p, revealMode, scales);
      const c = getStageCenter();
      const palette = isSovereign
        ? ["#fffbe0", "#ffd83d", "#ff5ed4", "#5ef2ff", "#6effb8", "#ffffff"]
        : ["#fff5cf", "#ffba3b", "#ff6824", "#ff4f86", "#ffffff"];

      if (frame.beat.id !== lastCueRef.current) {
        lastCueRef.current = frame.beat.id;
        if (frame.beat.id !== "settled") sfx(frame.beat.id);
        if (frame.beat.id === "hold") {
          // Massive eclipse inward implosion pulling starlight right before railgun slam!
          burstRef.current?.emitImplosion(c.x, c.y, {
            count: 58,
            radius: 260,
            colors: palette,
            life: 0.34,
            pull: 2250,
          });
        }
      }

      // Per-layer heavy impact bursts when z-mid & z-near cannonball into place!
      if (p >= 0.415 && !layerBurstsFiredRef.current.mid) {
        layerBurstsFiredRef.current.mid = true;
        burstRef.current?.emit(c.x, c.y, {
          count: 46,
          colors: [stereoAsset.themeAccent, "#fff8d6", "#ffffff"],
          speed: 380,
          size: 3.8,
          life: 0.72,
          glow: true,
        });
        burstRef.current?.emitRing(c.x, c.y, {
          startRadius: 16,
          endRadius: 240,
          color: stereoAsset.themeAccent,
          lineWidth: 2.8,
          life: 0.46,
        });
      }

      if (p >= 0.585 && !layerBurstsFiredRef.current.near) {
        layerBurstsFiredRef.current.near = true;
        burstRef.current?.emit(c.x, c.y, {
          count: 54,
          colors: [stereoSpec?.accent || "#ffd83d", stereoAsset.themeAccent, "#ffffff"],
          speed: 420,
          size: 4.0,
          life: 0.78,
          glow: true,
        });
        burstRef.current?.emitRing(c.x, c.y, {
          startRadius: 18,
          endRadius: 290,
          color: stereoSpec?.accent || "#ffd83d",
          lineWidth: 3.2,
          life: 0.52,
        });
      }

      // Cataclysmic magnetic slam-lock supernova!
      const lockThreshold = revealMode === "cascade-lock" ? 0.835 : 0.812;
      if (p >= lockThreshold && !layerBurstsFiredRef.current.lock) {
        layerBurstsFiredRef.current.lock = true;
        burstRef.current?.emit(c.x, c.y, {
          count: 160,
          colors: palette,
          speed: 580,
          size: 4.6,
          life: 1.18,
          glow: true,
        });
        burstRef.current?.emitRing(c.x, c.y, {
          startRadius: 20,
          endRadius: 430,
          color: "#ffffff",
          lineWidth: 5,
          life: 0.72,
        });
        burstRef.current?.emitRing(c.x, c.y, {
          startRadius: 16,
          endRadius: 340,
          color: stereoSpec?.accent || "#ffd83d",
          lineWidth: 3.8,
          life: 0.64,
        });
        burstRef.current?.emitRing(c.x, c.y, {
          startRadius: 12,
          endRadius: 250,
          color: stereoAsset.themeAccent,
          lineWidth: 2.6,
          life: 0.54,
        });
        burstRef.current?.emitRain({
          count: 56,
          colors: palette,
          life: 1.9,
          glow: true,
        });
      }

      if (p >= 1) {
        rafRef.current = 0;
        setPhase("climax");
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [clearAsync, getStageCenter, isSovereign, revealMode, sfx, stereoAsset, stereoSpec]);

  /**
   * 3-Act Climax Reveal:
   *   Act 1 (0..1120ms): Authentic Full-Art Rainbow Broadcast -> Blinding Rainbow Flash at 760ms!
   *   Act 2 (1120..1820ms): Post-flash Eclipse -> Dimension Rift Fracture -> 立体全幅觉醒!
   *   Act 3 (1820ms+): High-impact 6-layer stereo cannonball assembly + magnetic slam-lock!
   */
  const triggerFullArtToStereoClimax = useCallback(() => {
    clearAsync();
    setFlippedSlots([true, true]);
    setPhase("fullart-splash");
    sfx("fullart-splash");

    const c = getStageCenter();
    burstRef.current?.emit(c.x, c.y, {
      count: 96,
      colors: ["#ff52d9", "#ff9f2e", "#fff04d", "#47ff9c", "#3be8ff", "#a86eff", "#ffffff"],
      speed: 480,
      size: 4.2,
      life: 0.96,
      glow: true,
    });
    burstRef.current?.emitRing(c.x, c.y, {
      startRadius: 20,
      endRadius: 360,
      color: "#ff6be6",
      lineWidth: 4,
      life: 0.64,
    });

    // Trigger blinding rainbow Full-Art flash right at the climax of Act 1!
    schedule(() => {
      setRainbowFlashKey((k) => k + 1);
    }, 740);

    // Act 2: RIGHT AFTER the flash clears -> sudden eclipse & Dimension Rift Crack!
    schedule(() => {
      setPhase("stereo-fracture");
      sfx("dimension-rift");
      const c2 = getStageCenter();
      burstRef.current?.emitImplosion(c2.x, c2.y, {
        count: 52,
        radius: 260,
        colors: isSovereign
          ? ["#fff7bf", "#ffd83d", "#5ef2ff", "#ff68d4", "#ffffff"]
          : ["#ffe69a", "#ff841a", "#ff4f86", "#ffffff"],
        life: 0.56,
        pull: 2150,
      });
      burstRef.current?.emitRing(c2.x, c2.y, {
        startRadius: 24,
        endRadius: 380,
        color: stereoAsset?.themeAccent || "#5ef2ff",
        lineWidth: 4.2,
        life: 0.55,
      });
    }, 1120);

    // Act 3: Shatter straight into explosive 6-layer stereo assembly!
    schedule(() => {
      runAssemblySequence();
    }, 1820);
  }, [clearAsync, getStageCenter, isSovereign, runAssemblySequence, schedule, sfx, stereoAsset]);

  if (!card1 || !card2 || !card3 || !stereoAsset || !stereoSpec) return null;
  const card1Name = cardNameById(card1.id, card1.name);
  const card2Name = cardNameById(card2.id, card2.name);
  const card3Name = cardNameById(card3.id, card3.name);
  const viewCard1 = lang === "zh" ? card1 : { ...card1, name: card1Name };
  const viewCard2 = lang === "zh" ? card2 : { ...card2, name: card2Name };
  const viewCard3 = lang === "zh" ? card3 : { ...card3, name: card3Name };
  const badgeText = tx(stereoSpec.badgeText);
  const accessLabel = tx(STEREO_FULL_ART_ACCESS_LABEL);

  const currentStepIdx = STAGE_STEPS.findIndex((s) => s.phases.includes(phase));
  const assembleFrame =
    phase === "assembling"
      ? evaluateParallaxReveal(assembleProgress, revealMode, {
          far: stereoAsset.tuning.far.scale,
          mid: stereoAsset.tuning.mid.scale,
          near: stereoAsset.tuning.near.scale,
        })
      : null;

  const veilOpacity =
    phase === "fullart-splash"
      ? 0.88
      : phase === "stereo-fracture"
        ? 0.98
        : phase === "assembling" && assembleFrame
          ? assembleFrame.stageDim
          : phase === "climax"
            ? 0.34
            : 0.16;

  const stageShakeTransform =
    phase === "assembling" &&
    assembleFrame &&
    (Math.abs(assembleFrame.camera.arenaShakeX) > 0.05 ||
      Math.abs(assembleFrame.camera.arenaShakeY) > 0.05)
      ? `translate3d(${assembleFrame.camera.arenaShakeX.toFixed(2)}px, ${assembleFrame.camera.arenaShakeY.toFixed(2)}px, 0)`
      : undefined;

  const showRays =
    phase === "fullart-splash" ||
    phase === "stereo-fracture" ||
    phase === "assembling" ||
    phase === "climax";

  const shockScale = assembleFrame ? 0.4 + assembleFrame.shockwave * 1.85 : 0.4;
  const shockOpacity = assembleFrame
    ? assembleFrame.shockwave > 0
      ? Math.sin(assembleFrame.shockwave * Math.PI) * 0.98
      : assembleFrame.layerPulse * 0.55
    : 0;

  return (
    <div className="gipo-shell">
      <section
        ref={stageRef}
        className="gipo-stage"
        style={
          {
            "--stage-glow": stereoAsset.ambientGlow,
            transform: stageShakeTransform,
          } as React.CSSProperties
        }
      >
        <div className="gipo-veil" style={{ opacity: veilOpacity }} aria-hidden="true" />
        <div
          className="gipo-spotlight"
          style={{
            opacity:
              phase === "fullart-splash" || phase === "stereo-fracture" || phase === "assembling"
                ? 0.96
                : 0.45,
          }}
          aria-hidden="true"
        />
        {showRays && (
          <div
            className="gipo-stage-rays"
            style={{
              opacity:
                phase === "fullart-splash"
                  ? 0.95
                  : phase === "assembling" && assembleFrame
                    ? 0.35 + assembleFrame.foilOverdrive * 0.65
                    : 0.25,
            }}
            aria-hidden="true"
          />
        )}

        {/* Full-stage Rainbow Flash (Act 1 -> Act 2 transition) */}
        {rainbowFlashKey > 0 && (
          <div key={rainbowFlashKey} className="gipo-super-flash is-rainbow-flash" aria-hidden="true" />
        )}

        {/* Assembly Supernova Flash & Horizontal Anamorphic Flare Bar */}
        {phase === "assembling" && assembleFrame && (
          <>
            <div
              className="gipo-anamorphic-flare"
              style={{
                opacity: assembleFrame.anamorphicFlare.toFixed(3),
                transform: `translateY(-50%) scaleX(${(0.4 + assembleFrame.anamorphicFlare * 0.95).toFixed(3)}) scaleY(${(0.32 + assembleFrame.anamorphicFlare * 1.25).toFixed(3)})`,
              }}
              aria-hidden="true"
            />
            <div
              className="gipo-super-flash"
              style={{ opacity: (assembleFrame.impactFlash * 0.78).toFixed(3) }}
              aria-hidden="true"
            />
          </>
        )}

        <BurstCanvas ref={burstRef} className="gipo-burst-canvas" />

        {/* Stage Top HUD */}
        <header className="gipo-head">
          <div className="gipo-head-left">
            <span className="gi-eyebrow">
              {t("GREED ISLAND · 立体全幅演出预览 · 另含两张普通对照卡 · {access}", { access: accessLabel })}
            </span>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--cream)" }}>
              {t(preset.packTitle)} · {t("{badge}体验包", { badge: badgeText })}
            </strong>
          </div>

          <div className="gipo-step-pills" aria-label={t("开包流程进度")}>
            {STAGE_STEPS.map((step, i) => (
              <span
                key={step.id}
                className={`gipo-step-pill ${
                  i === currentStepIdx ? "is-active" : i < currentStepIdx ? "is-done" : ""
                }`}
              >
                {t(step.label)}
              </span>
            ))}
          </div>
        </header>

        {/* Center Dynamic Stage */}
        <main className="gipo-center">
          {/* 1. SEALED / TEARING BOOSTER PACK */}
          {(phase === "sealed" || phase === "tearing") && (
            <div className="gipo-pack-wrap">
              <div
                className="gipo-pack-hit"
                onPointerDown={handlePackPointerDown}
                onPointerMove={handlePackPointerMove}
                onPointerUp={handlePackPointerUp}
                onPointerCancel={handlePackPointerUp}
              >
                <PackArt
                  id={preset.packId}
                  large
                  charging={packCharging}
                  compressing={packCompressing}
                  torn={packTorn}
                  tearProgress={tearProgress}
                  tearDir={tearDir}
                  interactive={phase === "sealed"}
                />
              </div>
              <span className="gipo-tear-guide">
                <Scissors size={14} />
                {phase === "tearing"
                  ? t("念能涌出 · 卡包破封中...")
                  : tearProgress > 0.05
                    ? t("正在划开封口 {pct}%", { pct: Math.round(tearProgress * 100) })
                    : t("在卡包顶部横向滑动撕开，或点击下方按钮开封")}
              </span>
            </div>
          )}

          {/* 2. DEALT 3-CARD FAN */}
          {phase === "dealt" && (
            <div className="gipo-deal-grid">
              <div className="gipo-deal-slot" style={{ animationDelay: "0ms" }}>
                <button
                  type="button"
                  className="gipo-card-btn"
                  aria-label={t("翻开第 1 张卡：{name}", { name: card1Name })}
                  onClick={() => flipSlot(0)}
                >
                  <CardFace
                    card={viewCard1}
                    variant="normal"
                    tilt={flippedSlots[0]}
                    flipped={!flippedSlots[0]}
                    phase={0}
                  />
                </button>
                <span className="gipo-slot-tag">
                  {flippedSlots[0] ? t("{rank} 通常 · {name}", { rank: card1.rank, name: card1Name }) : t("第 1 张 · 点击翻开")}
                </span>
              </div>

              <div className="gipo-deal-slot" style={{ animationDelay: "110ms" }}>
                <button
                  type="button"
                  className="gipo-card-btn"
                  aria-label={t("翻开第 2 张卡：{name}", { name: card2Name })}
                  onClick={() => flipSlot(1)}
                >
                  <CardFace
                    card={viewCard2}
                    variant="normal"
                    tilt={flippedSlots[1]}
                    flipped={!flippedSlots[1]}
                    phase={0.8}
                  />
                </button>
                <span className="gipo-slot-tag">
                  {flippedSlots[1] ? t("{rank} 通常 · {name}", { rank: card2.rank, name: card2Name }) : t("第 2 张 · 点击翻开")}
                </span>
              </div>

              <div className="gipo-deal-slot" style={{ animationDelay: "220ms" }}>
                <button
                  type="button"
                  className="gipo-card-btn is-mystery-climax"
                  aria-label={t("翻开第 3 张全幅异画底牌")}
                  onClick={triggerFullArtToStereoClimax}
                >
                  <CardBack isAlt hint={t("虹光征兆 · 全幅异画")} />
                </button>
                <span className="gipo-slot-tag is-alt">
                  <Sparkles size={13} /> {t("第 3 张压轴 · 虹彩征兆")}
                </span>
              </div>
            </div>
          )}

          {/* 3. ACT 1: AUTHENTIC FULL-ART RAINBOW BROADCAST SPLASH */}
          {phase === "fullart-splash" && (
            <div className="gipo-fullart-splash">
              <FullArtCrestSvg />
              <span className="gipo-fullart-code">
                ✦ {card3.rank} · {t("全幅异画")} ✦
              </span>
              <h2 className="gipo-fullart-title">
                {isSovereign ? t("至 高 虹 耀 神 话") : t("传 说 虹 耀 全 幅")}
              </h2>
              <span className="gipo-fullart-sub">
                {isSovereign ? "SUPREME PRISMATIC FULL ART" : "LEGENDARY PRISMATIC FULL ART"}
              </span>
            </div>
          )}

          {/* 4. ACT 2: POST-FLASH DIMENSION FRACTURE (立体全幅觉醒!) */}
          {phase === "stereo-fracture" && (
            <div className="gipo-fracture-wrap">
              <DimensionRiftSvg accent={stereoSpec.accent} secondary={stereoAsset.themeAccent} />
              <div className="gipo-fracture-callout">
                <span className="gipo-odds-badge">
                  {t("最高稀有度 · 立体全幅")}
                </span>
                <h2 className="gi-title" style={{ margin: 0, fontSize: "clamp(28px, 4.2vw, 46px)", letterSpacing: "0.1em" }}>
                  {t("维 度 破 境 · 立体全幅觉醒！")}
                </h2>
                <span className="gi-eyebrow" style={{ color: stereoAsset.themeAccent }}>
                  {stereoSpec.titleEn} · {t("空间拆解重组启动")}
                </span>
              </div>
            </div>
          )}

          {/* 5 & 6. ACT 3: HIGH-IMPACT 6-LAYER STEREO ASSEMBLY -> CLIMAX INSPECT */}
          {(phase === "assembling" || phase === "climax") && (
            <div className="gipo-climax-wrap">
              <div className="gipo-climax-callout">
                <span className="gi-eyebrow" style={{ color: stereoSpec.accent }}>
                  {phase === "assembling" && assembleFrame
                    ? t("{en} · {beat} · 立体全幅组装", { en: assembleFrame.beat.labelEn, beat: tx(assembleFrame.beat.labelZh) })
                    : `${badgeText} · ${accessLabel}`}
                </span>
                <h2 className="gi-title" style={{ margin: 0, fontSize: "clamp(24px, 3vw, 34px)" }}>
                  {phase === "assembling"
                    ? t("№ {num} {name} · 空间立体轰合", { num: card3.number, name: card3Name })
                    : `№ ${card3.number} ${card3Name} · ${lang === "en" ? stereoSpec.titleEn : tx(stereoSpec.titleZh)}`}
                </h2>
              </div>

              <div className="gipo-climax-card-slot">
                {phase === "assembling" && assembleFrame && (
                  <div
                    className="gipo-climax-shockwave"
                    style={{
                      opacity: shockOpacity.toFixed(3),
                      transform: `translate(-50%, -50%) scale(${shockScale.toFixed(3)}) rotate(${(assembleFrame.shockwave * 48).toFixed(1)}deg)`,
                    }}
                    aria-hidden="true"
                  >
                    <LockShockwaveSvg accent={stereoSpec.accent} secondary={stereoAsset.themeAccent} />
                  </div>
                )}
                <ParallaxCardFace
                  card={viewCard3}
                  asset={stereoAsset}
                  revealProgress={phase === "assembling" ? assembleProgress : null}
                  revealMode={revealMode}
                  showRevealLayerTags={phase === "assembling" && showLayerTags}
                  exploded={phase === "climax" && climaxExploded}
                  showcase={phase === "climax" && !climaxExploded}
                  depthIntensity={1.2}
                  foilIntensity={1.12}
                />
              </div>
            </div>
          )}

          {/* 7. PACK SUMMARY LEDGER */}
          {phase === "summary" && (
            <div className="gipo-summary-grid">
              <article className="gipo-summary-item">
                <div style={{ width: "100%" }}>
                  <CardFace card={viewCard1} variant="normal" tilt phase={0} />
                </div>
                <span className="gipo-slot-tag">{t("{rank} 通常 · {name}", { rank: card1.rank, name: card1Name })}</span>
              </article>

              <article className="gipo-summary-item">
                <div style={{ width: "100%" }}>
                  <CardFace card={viewCard2} variant="normal" tilt phase={0.8} />
                </div>
                <span className="gipo-slot-tag">{t("{rank} 通常 · {name}", { rank: card2.rank, name: card2Name })}</span>
              </article>

              <article className="gipo-summary-item is-featured">
                <div style={{ width: "100%" }}>
                  <ParallaxCardFace
                    card={viewCard3}
                    asset={stereoAsset}
                    showcase
                    depthIntensity={1.15}
                    phase={1.4}
                  />
                </div>
                <span className="gipo-slot-tag is-climax">
                  <Sparkles size={13} /> {badgeText} · {card3Name}
                </span>
              </article>
            </div>
          )}
        </main>

        {/* Contextual Bottom Action Bar */}
        <footer className="gipo-footer-actions">
          {phase === "sealed" && (
            <button type="button" className="gi-btn gi-btn--lg" onClick={completeTearSequence}>
              <Scissors size={18} /> {t("划开卡包封口")}
            </button>
          )}

          {phase === "dealt" && (
            <>
              {(!flippedSlots[0] || !flippedSlots[1]) && (
                <button
                  type="button"
                  className="gi-btn gi-btn--sm gi-btn--night"
                  onClick={() => {
                    flipSlot(0);
                    schedule(() => flipSlot(1), 220);
                  }}
                >
                  <ChevronsRight size={15} /> {t("先翻开前两张")}
                </button>
              )}
              <button
                type="button"
                className="gi-btn"
                onClick={triggerFullArtToStereoClimax}
              >
                <Sparkles size={16} /> {t("揭晓立体全幅")}
              </button>
            </>
          )}

          {phase === "climax" && (
            <>
              <button
                type="button"
                className={`gi-chip ${climaxExploded ? "is-on" : ""}`}
                aria-pressed={climaxExploded}
                onClick={() => setClimaxExploded((v) => !v)}
              >
                <Layers size={14} /> {t("透视拆层细赏")}
              </button>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                onClick={triggerFullArtToStereoClimax}
              >
                <RotateCcw size={14} /> {t("重看全幅闪光 → 立体组装")}
              </button>
              <button
                type="button"
                className="gi-btn"
                onClick={() => setPhase("summary")}
              >
                <Check size={16} /> {t("收纳入册 · 查看本包战果")}
              </button>
            </>
          )}

          {phase === "summary" && (
            <>
              <button
                type="button"
                className="gi-btn gi-btn--lg"
                onClick={() => resetPack()}
              >
                <RotateCcw size={17} /> {t("再来一包")}
              </button>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                onClick={() => {
                  const idx = CURATED_PACKS.findIndex((p) => p.id === presetId);
                  const next = CURATED_PACKS[(idx + 1) % CURATED_PACKS.length];
                  resetPack(next.id);
                }}
              >
                <ChevronsRight size={15} /> {t("换下一款卡包")}
              </button>
            </>
          )}
        </footer>
      </section>

      {/* Pack Preset & Reveal Mode Switcher Deck */}
      <section className="gi-panel gipo-deck-bar">
        <div className="gipo-deck-group">
          <span style={{ fontSize: 12, color: "var(--on-night-3)" }}>{t("切换模拟卡包：")}</span>
          {CURATED_PACKS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`gi-chip ${presetId === p.id ? "is-on" : ""}`}
              aria-pressed={presetId === p.id}
              onClick={() => resetPack(p.id)}
            >
              {t(p.label)}
            </button>
          ))}
        </div>

        <div className="gipo-deck-group">
          <button
            type="button"
            className={`gi-chip ${revealMode === "materialize" ? "is-on" : ""}`}
            aria-pressed={revealMode === "materialize"}
            onClick={() => setRevealMode("materialize")}
          >
            {t("逐层轰鸣组装")}
          </button>
          <button
            type="button"
            className={`gi-chip ${revealMode === "cascade-lock" ? "is-on" : ""}`}
            aria-pressed={revealMode === "cascade-lock"}
            onClick={() => setRevealMode("cascade-lock")}
          >
            {t("破境逐层压合")}
          </button>
          <button
            type="button"
            className={`gi-chip ${showLayerTags ? "is-on" : ""}`}
            aria-pressed={showLayerTags}
            onClick={() => setShowLayerTags((v) => !v)}
          >
            <Layers size={14} /> {t("组装分层标牌")}
          </button>
          <button
            type="button"
            className={`gi-chip ${soundOn ? "is-on" : ""}`}
            aria-pressed={soundOn}
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              if (next) playParallaxRevealCue("fullart-splash", isSovereign);
            }}
          >
            {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {soundOn ? t("开包音效：开") : t("开包音效：关")}
          </button>
        </div>
      </section>
    </div>
  );
};

export default StereoPackOpeningStage;
