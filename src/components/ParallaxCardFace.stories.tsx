import React, { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Layers, RotateCcw, Eye, Sparkles, Compass, Play } from "lucide-react";
import CardFaceRaw from "./CardFace.jsx";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import ParallaxCardRevealStage from "./ParallaxCardRevealStage.tsx";
import StereoPackOpeningStage from "./StereoPackOpeningStage.tsx";
import type { CardCatalogEntry } from "../domain/types.ts";

const CardFace = CardFaceRaw as React.ComponentType<{
  card: CardCatalogEntry;
  variant?: "normal" | "alt";
  tilt?: boolean;
  showcase?: boolean;
  phase?: number;
  className?: string;
}>;
import { getCatalogCard } from "../domain/cards-catalog.ts";
import {
  getParallaxCardAsset,
  getParallaxRaritySpec,
  PARALLAX_CARD_ASSETS,
  STEREO_FULL_ART_ACCESS_LABEL,
  type ParallaxCardAsset,
} from "../utils/parallax-cards.ts";
import "../styles/cards.css";

const meta: Meta<typeof ParallaxCardFace> = {
  title: "Cards/立体全幅 (SS★ & S★)",
  component: ParallaxCardFace,
  parameters: {
    viewport: {
      defaultViewport: "desktop1280",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ParallaxCardFace>;

const TILT_PRESETS: ReadonlyArray<{ id: string; label: string; tilt: { nx: number; ny: number } | null }> = [
  { id: "live", label: "自由交互", tilt: null },
  { id: "tl", label: "左上俯视", tilt: { nx: -0.78, ny: -0.68 } },
  { id: "tr", label: "右上俯视", tilt: { nx: 0.78, ny: -0.68 } },
  { id: "bl", label: "左下仰视", tilt: { nx: -0.74, ny: 0.72 } },
  { id: "br", label: "右下仰视", tilt: { nx: 0.74, ny: 0.72 } },
];

function VaultGalleryStage() {
  const [showcase, setShowcase] = useState(true);
  const [exploded, setExploded] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [opticalDof, setOpticalDof] = useState(true);
  const [watermark, setWatermark] = useState(true);
  const [depthIntensity, setDepthIntensity] = useState(1.1);
  const [foilIntensity, setFoilIntensity] = useState(1.0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedAsset = selectedId ? getParallaxCardAsset(selectedId) : null;
  const selectedCard = selectedId ? getCatalogCard(selectedId) : null;

  return (
    <div style={{ maxWidth: 1220, margin: "0 auto", padding: "8px 12px 48px", display: "grid", gap: 20 }}>
      {/* Exhibition Header */}
      <header
        className="gi-panel"
        style={{
          padding: "18px 22px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "grid", gap: 6 }}>
          <span className="gi-eyebrow">GREED ISLAND · STEREO FULL-ART · {STEREO_FULL_ART_ACCESS_LABEL}</span>
          <h1 className="gi-title" style={{ margin: 0, fontSize: "clamp(24px, 3vw, 34px)" }}>
            最高稀有度 · 立体全幅（SS★ &amp; S★）
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: "var(--on-night-2)" }}>
            立于全幅异画之上的最高稀有度，仅可从立体全幅包获得。三层实景透明构图 + 夹层念光 + 实时层间投影 + 欧泊/熔金全息镀膜。
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className={`gi-chip ${showcase ? "is-on" : ""}`}
            aria-pressed={showcase}
            onClick={() => setShowcase((v) => !v)}
          >
            <Compass size={14} /> 自动巡航
          </button>
          <button
            type="button"
            className={`gi-chip ${exploded ? "is-on" : ""}`}
            aria-pressed={exploded}
            onClick={() => {
              setFlipped(false);
              setExploded((v) => !v);
            }}
          >
            <Layers size={14} /> 透视拆层
          </button>
          <button
            type="button"
            className={`gi-chip ${flipped ? "is-on" : ""}`}
            aria-pressed={flipped}
            onClick={() => {
              setExploded(false);
              setFlipped((v) => !v);
            }}
          >
            <RotateCcw size={14} /> 翻转卡背
          </button>
          <button
            type="button"
            className={`gi-chip ${opticalDof ? "is-on" : ""}`}
            aria-pressed={opticalDof}
            onClick={() => setOpticalDof((v) => !v)}
          >
            <Eye size={14} /> 光学景深
          </button>
          <button
            type="button"
            className={`gi-chip ${watermark ? "is-on" : ""}`}
            aria-pressed={watermark}
            onClick={() => setWatermark((v) => !v)}
          >
            <Sparkles size={14} /> 夹层铭文
          </button>
        </div>
      </header>

      {/* Live Parameter Sliders */}
      <section
        className="gi-panel"
        style={{
          padding: "12px 20px",
          display: "flex",
          flexWrap: "wrap",
          gap: 24,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--on-night-2)" }}>
          <span>立体景深倍率</span>
          <input
            type="range"
            min="0"
            max="1.7"
            step="0.05"
            value={depthIntensity}
            onChange={(e) => setDepthIntensity(Number(e.target.value))}
            style={{ width: 150, accentColor: "var(--sun)" }}
          />
          <strong style={{ fontFamily: "var(--font-num)", color: "var(--sun)", minWidth: 38 }}>
            {depthIntensity.toFixed(2)}x
          </strong>
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--on-night-2)" }}>
          <span>全息镀膜强度</span>
          <input
            type="range"
            min="0"
            max="1.4"
            step="0.05"
            value={foilIntensity}
            onChange={(e) => setFoilIntensity(Number(e.target.value))}
            style={{ width: 150, accentColor: "var(--sea)" }}
          />
          <strong style={{ fontFamily: "var(--font-num)", color: "var(--sea-hi)", minWidth: 38 }}>
            {Math.round(foilIntensity * 100)}%
          </strong>
        </label>

        {selectedAsset && (
          <button
            type="button"
            className="gi-btn gi-btn--sm gi-btn--paper"
            onClick={() => setSelectedId(null)}
          >
            返回全部卡面
          </button>
        )}
      </section>

      {/* Single Spotlight OR Collection Grid */}
      {selectedAsset && selectedCard ? (
        <SingleCardInspector
          cardId={selectedAsset.cardId}
          initialExploded={exploded}
          initialShowcase={showcase}
          depthIntensity={depthIntensity}
          foilIntensity={foilIntensity}
        />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
            gap: exploded ? 56 : 20,
            paddingBlock: exploded ? 44 : 8,
            alignItems: "start",
          }}
        >
          {PARALLAX_CARD_ASSETS.map((asset, idx) => {
            const card = getCatalogCard(asset.cardId);
            if (!card) return null;
            const spec = getParallaxRaritySpec(asset.rarity);
            return (
              <div
                key={asset.cardId}
                style={{
                  display: "grid",
                  gap: 14,
                  justifyItems: "center",
                }}
              >
                <div style={{ width: "100%", maxWidth: 290 }}>
                  <ParallaxCardFace
                    card={card}
                    asset={asset}
                    showcase={showcase}
                    exploded={exploded}
                    flipped={flipped}
                    opticalDof={opticalDof}
                    showSandwichedWatermark={watermark}
                    depthIntensity={depthIntensity}
                    foilIntensity={foilIntensity}
                    phase={idx * 1.45}
                  />
                </div>
                <div
                  className="gi-panel"
                  style={{
                    width: "100%",
                    maxWidth: 290,
                    padding: "12px 14px",
                    display: "grid",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontFamily: "var(--font-display)", fontSize: 17 }}>
                      № {card.number} {card.name}
                    </strong>
                    <span
                      style={{
                        fontFamily: "var(--font-num)",
                        fontSize: 12,
                        padding: "2px 8px",
                        borderRadius: 999,
                        border: "1px solid var(--on-night-line-2)",
                        color: spec.accent,
                      }}
                    >
                      {spec.badgeText}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--sun-hi)", fontWeight: 600 }}>
                    {asset.mechanismZh}
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--on-night-2)", lineHeight: 1.45 }}>
                    {asset.taglineZh}
                  </p>
                  <button
                    type="button"
                    className="gi-btn gi-btn--sm gi-btn--night"
                    style={{ marginTop: 4 }}
                    onClick={() => setSelectedId(asset.cardId)}
                  >
                    单卡精赏与图层拆解
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SingleCardInspector({
  cardId,
  initialExploded = false,
  initialShowcase = true,
  depthIntensity: extDepth,
  foilIntensity: extFoil,
}: {
  cardId: string;
  initialExploded?: boolean;
  initialShowcase?: boolean;
  depthIntensity?: number;
  foilIntensity?: number;
}) {
  const card = getCatalogCard(cardId);
  const asset = getParallaxCardAsset(cardId);
  const [showcase, setShowcase] = useState(initialShowcase);
  const [exploded, setExploded] = useState(initialExploded);
  const [flipped, setFlipped] = useState(false);
  const [opticalDof, setOpticalDof] = useState(true);
  const [presetId, setPresetId] = useState("live");
  const [depth, setDepth] = useState(extDepth ?? 1.15);
  const [foil, setFoil] = useState(extFoil ?? 1.0);
  const [revealProgress, setRevealProgress] = useState<number | null>(null);
  const revealRafRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (revealRafRef.current) cancelAnimationFrame(revealRafRef.current);
    };
  }, []);

  const triggerInlineReveal = () => {
    if (revealRafRef.current) cancelAnimationFrame(revealRafRef.current);
    setExploded(false);
    setFlipped(false);
    setPresetId("live");
    const startTs = performance.now();
    const duration = 3100;
    const step = (now: number) => {
      const p = Math.min(1, (now - startTs) / duration);
      setRevealProgress(p >= 1 ? null : p);
      if (p < 1) {
        revealRafRef.current = requestAnimationFrame(step);
      } else {
        revealRafRef.current = 0;
      }
    };
    setRevealProgress(0);
    revealRafRef.current = requestAnimationFrame(step);
  };

  if (!card || !asset) return null;
  const spec = getParallaxRaritySpec(asset.rarity);
  const activePreset = TILT_PRESETS.find((p) => p.id === presetId) || TILT_PRESETS[0];

  return (
    <div
      style={{
        maxWidth: 1120,
        margin: "0 auto",
        padding: "12px 16px 48px",
        display: "grid",
        gridTemplateColumns: "minmax(300px, 400px) minmax(300px, 1fr)",
        gap: 36,
        alignItems: "center",
      }}
    >
      {/* Left: Hero Parallax Stage */}
      <div
        style={{
          padding: exploded || revealProgress !== null ? "42px 24px" : "18px 12px",
          display: "grid",
          placeItems: "center",
        }}
      >
        <div style={{ width: "100%", maxWidth: 360 }}>
          <ParallaxCardFace
            card={card}
            asset={asset}
            showcase={showcase && !activePreset.tilt && revealProgress === null}
            exploded={exploded}
            flipped={flipped}
            opticalDof={opticalDof}
            depthIntensity={depth}
            foilIntensity={foil}
            forceTilt={activePreset.tilt}
            revealProgress={revealProgress}
            showRevealLayerTags
          />
        </div>
      </div>

      {/* Right: Technical Inspector + Individual Nano Banana Layer Breakdown */}
      <div style={{ display: "grid", gap: 16 }}>
        <section className="gi-panel" style={{ padding: "18px 20px", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <span className="gi-eyebrow">{spec.titleEn}</span>
            <span
              style={{
                fontFamily: "var(--font-num)",
                fontSize: 12,
                padding: "3px 10px",
                borderRadius: 999,
                background: "rgba(255,216,61,0.14)",
                border: `1px solid ${spec.accent}`,
                color: spec.accent,
              }}
            >
              {spec.badgeText}
            </span>
          </div>
          <h2 className="gi-title" style={{ margin: 0, fontSize: 30 }}>
            № {card.number} {card.name}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--sun-hi)" }}>{spec.tierLine}</p>
          <p style={{ margin: 0, fontSize: 13, color: "var(--on-night-2)", lineHeight: 1.55 }}>
            {card.gameDescription || card.description}
          </p>

          {/* Controls */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6, alignItems: "center" }}>
            <button
              type="button"
              className="gi-btn gi-btn--sm"
              onClick={triggerInlineReveal}
            >
              <Play size={14} /> 播放开卡拆层合拢
            </button>
            <button
              type="button"
              className={`gi-chip ${exploded ? "is-on" : ""}`}
              aria-pressed={exploded}
              onClick={() => {
                setRevealProgress(null);
                setFlipped(false);
                setExploded((v) => !v);
              }}
            >
              <Layers size={14} /> 透视拆层
            </button>
            <button
              type="button"
              className={`gi-chip ${showcase ? "is-on" : ""}`}
              aria-pressed={showcase}
              onClick={() => {
                setPresetId("live");
                setShowcase((v) => !v);
              }}
            >
              <Compass size={14} /> 自动巡航
            </button>
            <button
              type="button"
              className={`gi-chip ${flipped ? "is-on" : ""}`}
              aria-pressed={flipped}
              onClick={() => {
                setExploded(false);
                setFlipped((v) => !v);
              }}
            >
              <RotateCcw size={14} /> 翻转卡背
            </button>
            <button
              type="button"
              className={`gi-chip ${opticalDof ? "is-on" : ""}`}
              aria-pressed={opticalDof}
              onClick={() => setOpticalDof((v) => !v)}
            >
              <Eye size={14} /> 光学景深
            </button>
          </div>

          {/* Angle Presets */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 }}>
            <span style={{ fontSize: 12, color: "var(--on-night-3)", marginRight: 4 }}>锁定视角：</span>
            {TILT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`gi-chip ${presetId === preset.id ? "is-on" : ""}`}
                aria-pressed={presetId === preset.id}
                onClick={() => setPresetId(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Fine Sliders */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, marginTop: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--on-night-2)" }}>
              <span>景深</span>
              <input
                type="range"
                min="0"
                max="1.7"
                step="0.05"
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                style={{ width: 120, accentColor: "var(--sun)" }}
              />
              <strong style={{ fontFamily: "var(--font-num)", color: "var(--sun)" }}>{depth.toFixed(2)}x</strong>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--on-night-2)" }}>
              <span>镀膜</span>
              <input
                type="range"
                min="0"
                max="1.4"
                step="0.05"
                value={foil}
                onChange={(e) => setFoil(Number(e.target.value))}
                style={{ width: 120, accentColor: "var(--sea)" }}
              />
              <strong style={{ fontFamily: "var(--font-num)", color: "var(--sea-hi)" }}>
                {Math.round(foil * 100)}%
              </strong>
            </label>
          </div>
        </section>

        {/* Raw 3-Plane Asset Plates */}
        <section className="gi-panel" style={{ padding: "14px 16px", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="gi-eyebrow">3-PLANE STEREO DECOMPOSITION</span>
            <span style={{ fontSize: 12, color: "var(--on-night-3)" }}>{asset.mechanismZh}</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
            {(
              [
                { key: "far", label: "z-far · 远景背幕", sub: "Opaque 1024×1474", src: asset.layers.far, checker: false },
                { key: "mid", label: "z-mid · 主体层", sub: "Native RGBA Alpha", src: asset.layers.mid, checker: true },
                { key: "near", label: "z-near · 前景层", sub: "Native RGBA Alpha", src: asset.layers.near, checker: true },
              ] as const
            ).map((layer) => (
              <figure
                key={layer.key}
                style={{
                  margin: 0,
                  display: "grid",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    aspectRatio: "2048 / 2947",
                    borderRadius: 10,
                    overflow: "hidden",
                    border: "1.5px solid var(--on-night-line-2)",
                    background: layer.checker
                      ? "repeating-conic-gradient(#261c5c 0% 25%, #191242 0% 50%) 50% / 14px 14px"
                      : "#120c33",
                  }}
                >
                  <img
                    src={layer.src}
                    alt={layer.label}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                </div>
                <figcaption style={{ display: "grid", gap: 2 }}>
                  <strong style={{ fontSize: 12, color: "var(--cream)" }}>{layer.label}</strong>
                  <span style={{ fontSize: 11, color: "var(--on-night-3)" }}>{layer.sub}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function RarityLadderComparisonStage() {
  const [activeId, setActiveId] = useState<string>("017");
  const [showcase, setShowcase] = useState(true);
  const [exploded, setExploded] = useState(false);

  const card = getCatalogCard(activeId);
  const asset = getParallaxCardAsset(activeId);
  if (!card || !asset) return null;
  const spec = getParallaxRaritySpec(asset.rarity);

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "12px 16px 48px", display: "grid", gap: 22 }}>
      <header
        className="gi-panel"
        style={{
          padding: "16px 20px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div style={{ display: "grid", gap: 4 }}>
          <span className="gi-eyebrow">RARITY EVOLUTION LADDER</span>
          <h2 className="gi-title" style={{ margin: 0, fontSize: 28 }}>
            稀有度阶梯对比：通常版 → 全幅异画 → {spec.badgeText}
          </h2>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {PARALLAX_CARD_ASSETS.map((entry: ParallaxCardAsset) => {
            const c = getCatalogCard(entry.cardId);
            if (!c) return null;
            return (
              <button
                key={entry.cardId}
                type="button"
                className={`gi-chip ${activeId === entry.cardId ? "is-on" : ""}`}
                aria-pressed={activeId === entry.cardId}
                onClick={() => setActiveId(entry.cardId)}
              >
                {c.rank} · {c.name}
              </button>
            );
          })}
          <button
            type="button"
            className={`gi-chip ${showcase ? "is-on" : ""}`}
            aria-pressed={showcase}
            onClick={() => setShowcase((v) => !v)}
          >
            <Compass size={14} /> 自动巡航
          </button>
          <button
            type="button"
            className={`gi-chip ${exploded ? "is-on" : ""}`}
            aria-pressed={exploded}
            onClick={() => setExploded((v) => !v)}
          >
            <Layers size={14} /> 拆层透视
          </button>
        </div>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 28,
          alignItems: "start",
        }}
      >
        {/* Tier 1: Normal */}
        <article style={{ display: "grid", gap: 12, justifyItems: "center" }}>
          <div style={{ width: "100%", maxWidth: 295 }}>
            <CardFace card={card} variant="normal" tilt showcase={showcase} phase={0} />
          </div>
          <div className="gi-panel" style={{ width: "100%", maxWidth: 295, padding: "12px 14px", display: "grid", gap: 4 }}>
            <span className="gi-eyebrow">TIER 1 · BASE COLLECTIBLE</span>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>
              {card.rank} 级通常版
            </strong>
            <small style={{ color: "var(--on-night-2)" }}>
              经典三段式贪婪之岛卡框 + 4:3 画窗 + 基础稀有度烫箔。
            </small>
          </div>
        </article>

        {/* Tier 2: Alt Full-Art */}
        <article style={{ display: "grid", gap: 12, justifyItems: "center" }}>
          <div style={{ width: "100%", maxWidth: 295 }}>
            <CardFace card={card} variant="alt" tilt showcase={showcase} phase={0.8} />
          </div>
          <div className="gi-panel" style={{ width: "100%", maxWidth: 295, padding: "12px 14px", display: "grid", gap: 4 }}>
            <span className="gi-eyebrow">TIER 2 · FULL-ART ALT</span>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>
              {card.rank} 级全幅异画
            </strong>
            <small style={{ color: "var(--on-night-2)" }}>
              单层无边全幅插画 + 极光彩虹全息箔 + 鎏金罗盘装饰框。
            </small>
          </div>
        </article>

        {/* Tier 3: NEW Higher Rarity Parallax */}
        <article style={{ display: "grid", gap: 12, justifyItems: "center" }}>
          <div style={{ width: "100%", maxWidth: 295 }}>
            <ParallaxCardFace
              card={card}
              asset={asset}
              showcase={showcase}
              exploded={exploded}
              depthIntensity={1.15}
              phase={1.6}
            />
          </div>
          <div
            className="gi-panel"
            style={{
              width: "100%",
              maxWidth: 295,
              padding: "12px 14px",
              display: "grid",
              gap: 4,
              borderColor: spec.accent,
            }}
          >
            <span className="gi-eyebrow" style={{ color: spec.accent }}>
              TIER 3 · 最高稀有度 · 立体全幅包独占
            </span>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 18, color: spec.accent }}>
              {spec.badgeText} · {spec.titleZh}
            </strong>
            <small style={{ color: "var(--on-night-2)" }}>
              先触发全幅异画播报与闪光，随后维度破境，三层实景轰鸣组装合拢。
            </small>
          </div>
        </article>
      </div>
    </div>
  );
}

export const FullPackOpeningExperience: Story = {
  name: "00 · 立体全幅包 · 专属揭晓",
  render: () => <StereoPackOpeningStage initialPackPresetId="pack-081" initialRevealMode="materialize" />,
};

export const OpeningAssemblyReveal: Story = {
  name: "01 · 单卡演出：逐层轰鸣组装",
  render: () => <ParallaxCardRevealStage initialCardId="081" initialMode="materialize" autoPlay />,
};

export const VaultGallery: Story = {
  name: "02 · 立体全幅总览 (SS★ & S★)",
  render: () => <VaultGalleryStage />,
};

export const RarityLadderComparison: Story = {
  name: "03 · 稀有度阶梯 (通常 → 全幅 → 立体全幅)",
  render: () => <RarityLadderComparisonStage />,
};

export const AngelBreathSS: Story = {
  name: "04 · SS★ 017 大天使的气息",
  render: () => <SingleCardInspector cardId="017" />,
};

export const BluePlanetSS: Story = {
  name: "05 · SS★ 081 蓝色行星 (晶洞窥窗)",
  render: () => <SingleCardInspector cardId="081" />,
};

export const MiniatureDragonS: Story = {
  name: "06 · S★ 051 掌上飞龙",
  render: () => <SingleCardInspector cardId="051" />,
};

export const LevitationStoneS: Story = {
  name: "07 · S★ 080 浮游石 (反重力晶柱)",
  render: () => <SingleCardInspector cardId="080" />,
};

export const XRayLayerExplode: Story = {
  name: "08 · 3D 透视拆层工坊",
  render: () => <SingleCardInspector cardId="081" initialExploded initialShowcase={false} />,
};

export const GoldenDictionary = {
  name: "S★ 012 黄金辞典 · 星盘书库",
  render: () => <SingleCardInspector cardId="012" />,
};
