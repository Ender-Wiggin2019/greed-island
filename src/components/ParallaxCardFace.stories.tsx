import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Layers, RotateCcw, Eye, Sparkles, Compass, Play, Search, ChevronLeft, ChevronRight, Columns2 } from "lucide-react";
import CardFaceRaw from "./CardFace.jsx";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import ParallaxCardRevealStage from "./ParallaxCardRevealStage.tsx";
import StereoPackOpeningStage from "./StereoPackOpeningStage.tsx";
import { StereoComparison as StereoComparisonRaw } from "./StereoDetailFace.jsx";
import type { CardCatalogEntry } from "../domain/types.ts";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import {
  getParallaxCardAsset,
  getParallaxRaritySpec,
  PARALLAX_CARD_ASSETS,
  STEREO_FULL_ART_ACCESS_LABEL,
  type ParallaxCardAsset,
} from "../utils/parallax-cards.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { stereoAction } from "../utils/stereo-motion.js";
import "../styles/cards.css";
import "../styles/stereo-collection.css";

const CardFace = CardFaceRaw as React.ComponentType<{
  card: CardCatalogEntry;
  variant?: "normal" | "alt";
  tilt?: boolean;
  showcase?: boolean;
  phase?: number;
  className?: string;
}>;

const StereoComparison = StereoComparisonRaw as React.ComponentType<{
  card: CardCatalogEntry;
  asset: ParallaxCardAsset;
}>;

const meta: Meta<typeof ParallaxCardFace> = {
  title: "Cards/立体全幅 (全部指定卡 000–099)",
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

type FilterTab =
  | "designated"
  | "new-nb"
  | "exclusive"
  | "all"
  | "sovereign-parallax"
  | "legend-parallax"
  | "epic-parallax"
  | "rare-parallax"
  | "archive-parallax"
  | "event-parallax";

const PAGE_SIZE = 12;

function isNewNanoBananaSlot(asset: ParallaxCardAsset): boolean {
  return asset.rarity === "epic-parallax" || asset.rarity === "rare-parallax" || asset.rarity === "archive-parallax" || asset.cardId === "025";
}

function isExclusiveStereoCard(asset: ParallaxCardAsset): boolean {
  return Boolean(asset.mapExclusive) || RESERVED_EVENT_CARD_IDS.has(asset.cardId);
}

function compareCardId(a: ParallaxCardAsset, b: ParallaxCardAsset): number {
  const na = Number(a.cardId);
  const nb = Number(b.cardId);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a.cardId.localeCompare(b.cardId);
}

function VaultGalleryStage({ initialFilter = "designated" }: { initialFilter?: FilterTab }) {
  const [filter, setFilter] = useState<FilterTab>(initialFilter);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [showcase, setShowcase] = useState(true);
  const [exploded, setExploded] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [opticalDof, setOpticalDof] = useState(true);
  const [watermark, setWatermark] = useState(true);
  const [depthIntensity, setDepthIntensity] = useState(1.1);
  const [foilIntensity, setFoilIntensity] = useState(1.0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const sortedAssets = useMemo(() => [...PARALLAX_CARD_ASSETS].sort(compareCardId), []);

  const counts = useMemo(() => {
    let designated = 0;
    let newNb = 0;
    let exclusive = 0;
    const byRarity: Record<string, number> = {};
    for (const a of sortedAssets) {
      const card = getCatalogCard(a.cardId);
      if (card?.type === "slot") designated += 1;
      if (isNewNanoBananaSlot(a)) newNb += 1;
      if (isExclusiveStereoCard(a)) exclusive += 1;
      byRarity[a.rarity] = (byRarity[a.rarity] || 0) + 1;
    }
    return { designated, newNb, exclusive, total: sortedAssets.length, byRarity };
  }, [sortedAssets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedAssets.filter((asset) => {
      const card = getCatalogCard(asset.cardId);
      if (!card) return false;
      if (filter === "designated" && card.type !== "slot") return false;
      if (filter === "new-nb" && !isNewNanoBananaSlot(asset)) return false;
      if (filter === "exclusive" && !isExclusiveStereoCard(asset)) return false;
      if (filter !== "designated" && filter !== "new-nb" && filter !== "exclusive" && filter !== "all" && asset.rarity !== filter) return false;
      if (!q) return true;
      return (
        asset.cardId.toLowerCase().includes(q) ||
        card.name.toLowerCase().includes(q) ||
        (card.en || "").toLowerCase().includes(q) ||
        asset.mechanismZh.toLowerCase().includes(q)
      );
    });
  }, [sortedAssets, filter, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [filter, query]);

  const selectedIndex = selectedId ? filtered.findIndex((a) => a.cardId === selectedId) : -1;
  const selectedAsset = selectedId ? getParallaxCardAsset(selectedId) : null;
  const selectedCard = selectedId ? getCatalogCard(selectedId) : null;

  const filterButtons: ReadonlyArray<{ id: FilterTab; label: string }> = [
    { id: "designated", label: `全部指定卡 (${counts.designated}/100)` },
    { id: "exclusive", label: `地图/事件限定 (${counts.exclusive})` },
    { id: "new-nb", label: `新增 Nano Banana (${counts.newNb}/73)` },
    { id: "sovereign-parallax", label: `SS★ (${counts.byRarity["sovereign-parallax"] || 0})` },
    { id: "legend-parallax", label: `S★ (${counts.byRarity["legend-parallax"] || 0})` },
    { id: "epic-parallax", label: `A★ (${counts.byRarity["epic-parallax"] || 0})` },
    { id: "rare-parallax", label: `B★ (${counts.byRarity["rare-parallax"] || 0})` },
    { id: "archive-parallax", label: `D★ (${counts.byRarity["archive-parallax"] || 0})` },
    { id: "event-parallax", label: `限定★ (${counts.byRarity["event-parallax"] || 0})` },
    { id: "all", label: `全图鉴立体卡 (${counts.total})` },
  ];

  return (
    <div style={{ maxWidth: 1260, margin: "0 auto", padding: "8px 12px 48px", display: "grid", gap: 18 }}>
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
          <span className="gi-eyebrow">
            GREED ISLAND · STEREO ANIMATED FULL-ART · {STEREO_FULL_ART_ACCESS_LABEL}
          </span>
          <h1 className="gi-title" style={{ margin: 0, fontSize: "clamp(22px, 2.8vw, 32px)" }}>
            指定卡牌 · 立体动画全幅验收馆（{counts.designated} / 100 指定卡）
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: "var(--on-night-2)" }}>
            每张卡均具备三层实景透明景深、对应稀有度 WebGL 全息镀膜与专属三层轻点动画。拖动倾斜查看视差，轻点卡面触发专属动效。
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

      {/* Filter & Search Bar */}
      <section className="gi-panel" style={{ padding: "14px 18px", display: "grid", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                className={`gi-chip ${filter === btn.id ? "is-on" : ""}`}
                aria-pressed={filter === btn.id}
                onClick={() => {
                  setSelectedId(null);
                  setFilter(btn.id);
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid var(--on-night-line-2)",
              background: "rgba(10, 8, 28, 0.55)",
              minWidth: 210,
            }}
          >
            <Search size={14} style={{ color: "var(--on-night-3)", flex: "none" }} />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setSelectedId(null);
                setQuery(e.target.value);
              }}
              placeholder="搜卡号 / 卡名 / 英文…"
              style={{
                border: 0,
                outline: "none",
                background: "transparent",
                color: "var(--cream)",
                fontSize: 13,
                width: "100%",
              }}
            />
          </label>
        </div>

        {/* Sliders + Pagination */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 20,
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 8,
            borderTop: "1px solid var(--on-night-line-1)",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--on-night-2)" }}>
              <span>立体景深</span>
              <input
                type="range"
                min="0"
                max="1.7"
                step="0.05"
                value={depthIntensity}
                onChange={(e) => setDepthIntensity(Number(e.target.value))}
                style={{ width: 128, accentColor: "var(--sun)" }}
              />
              <strong style={{ fontFamily: "var(--font-num)", color: "var(--sun)", minWidth: 36 }}>
                {depthIntensity.toFixed(2)}x
              </strong>
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--on-night-2)" }}>
              <span>全息镀膜</span>
              <input
                type="range"
                min="0"
                max="1.4"
                step="0.05"
                value={foilIntensity}
                onChange={(e) => setFoilIntensity(Number(e.target.value))}
                style={{ width: 128, accentColor: "var(--sea)" }}
              />
              <strong style={{ fontFamily: "var(--font-num)", color: "var(--sea-hi)", minWidth: 36 }}>
                {Math.round(foilIntensity * 100)}%
              </strong>
            </label>
          </div>

          {selectedAsset ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                disabled={selectedIndex <= 0}
                onClick={() => selectedIndex > 0 && setSelectedId(filtered[selectedIndex - 1].cardId)}
              >
                <ChevronLeft size={14} /> 上一张
              </button>
              <span style={{ fontFamily: "var(--font-num)", fontSize: 12, color: "var(--on-night-2)" }}>
                {selectedIndex + 1} / {filtered.length}
              </span>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                disabled={selectedIndex < 0 || selectedIndex >= filtered.length - 1}
                onClick={() =>
                  selectedIndex >= 0 && selectedIndex < filtered.length - 1 && setSelectedId(filtered[selectedIndex + 1].cardId)
                }
              >
                下一张 <ChevronRight size={14} />
              </button>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--paper"
                onClick={() => setSelectedId(null)}
              >
                返回网格
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                disabled={safePage <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                <ChevronLeft size={14} /> 上一页
              </button>
              <span style={{ fontFamily: "var(--font-num)", fontSize: 12.5, color: "var(--cream)" }}>
                第 {safePage + 1} / {pageCount} 页（共 {filtered.length} 张）
              </span>
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-btn--night"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              >
                下一页 <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Single Spotlight OR Paginated Collection Grid */}
      {selectedAsset && selectedCard ? (
        <SingleCardInspector
          key={selectedAsset.cardId}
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
            gridTemplateColumns: "repeat(auto-fill, minmax(245px, 1fr))",
            gap: exploded ? 56 : 20,
            paddingBlock: exploded ? 44 : 8,
            alignItems: "start",
          }}
        >
          {pageItems.map((asset, idx) => {
            const card = getCatalogCard(asset.cardId);
            if (!card) return null;
            const spec = getParallaxRaritySpec(asset.rarity);
            const action = stereoAction(asset.cardId);
            return (
              <div
                key={asset.cardId}
                style={{
                  display: "grid",
                  gap: 12,
                  justifyItems: "center",
                }}
              >
                <div style={{ width: "100%", maxWidth: 280 }}>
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
                    phase={idx * 1.15}
                  />
                </div>
                <div
                  className="gi-panel"
                  style={{
                    width: "100%",
                    maxWidth: 280,
                    padding: "12px 14px",
                    display: "grid",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontFamily: "var(--font-display)", fontSize: 16.5 }}>
                      № {card.number} {card.name}
                    </strong>
                    <span
                      style={{
                        fontFamily: "var(--font-num)",
                        fontSize: 11.5,
                        padding: "2px 8px",
                        borderRadius: 999,
                        border: `1px solid ${spec.accent}`,
                        color: spec.accent,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {spec.code}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--sun-hi)", fontWeight: 600 }}>
                    {asset.mechanismZh}
                  </div>
                  {asset.mapExclusive && (
                    <div style={{ fontSize: 11.5, color: "#7df5c4", fontWeight: 700 }}>
                      地图小游戏限定 · 卡包不可抽取
                    </div>
                  )}
                  {!asset.mapExclusive && RESERVED_EVENT_CARD_IDS.has(asset.cardId) && (
                    <div style={{ fontSize: 11.5, color: "#ffc970", fontWeight: 600 }}>
                      事件限定 · 奇遇收录原卡后入立体包池
                    </div>
                  )}
                  {action && (
                    <div style={{ fontSize: 11.5, color: "var(--sea-hi)" }}>
                      轻点互动：{action}
                    </div>
                  )}
                  <p style={{ margin: 0, fontSize: 12, color: "var(--on-night-2)", lineHeight: 1.45 }}>
                    {asset.taglineZh}
                  </p>
                  <button
                    type="button"
                    className="gi-btn gi-btn--sm gi-btn--night"
                    style={{ marginTop: 4 }}
                    onClick={() => setSelectedId(asset.cardId)}
                  >
                    单卡精赏 · 拆层 &amp; 对比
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
  const [compareMode, setCompareMode] = useState(false);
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
    setCompareMode(false);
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
  const action = stereoAction(asset.cardId);
  const activePreset = TILT_PRESETS.find((p) => p.id === presetId) || TILT_PRESETS[0];

  return (
    <div style={{ maxWidth: 1160, margin: "0 auto", padding: "8px 12px 48px", display: "grid", gap: 20 }}>
      {compareMode ? (
        <section className="gi-panel" style={{ padding: "20px 24px", display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div>
              <span className="gi-eyebrow">SYNCHRONIZED MOTION COMPARISON</span>
              <h2 className="gi-title" style={{ margin: "4px 0 0", fontSize: 24 }}>
                № {card.number} {card.name} · 仅视差 vs 视差＋动效
              </h2>
            </div>
            <button type="button" className="gi-btn gi-btn--sm gi-btn--paper" onClick={() => setCompareMode(false)}>
              返回单卡拆层
            </button>
          </div>
          <StereoComparison card={card} asset={asset} />
        </section>
      ) : (
        <div
          style={{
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
                    background: "rgba(255,216,61,0.12)",
                    border: `1px solid ${spec.accent}`,
                    color: spec.accent,
                  }}
                >
                  {spec.badgeText}
                </span>
                {action && (
                  <span style={{ fontSize: 12, color: "var(--sea-hi)", fontWeight: 600 }}>
                    轻点卡面：{action}
                  </span>
                )}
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
                <button type="button" className="gi-btn gi-btn--sm" onClick={triggerInlineReveal}>
                  <Play size={14} /> 播放开卡拆层合拢
                </button>
                <button
                  type="button"
                  className="gi-chip"
                  onClick={() => setCompareMode(true)}
                >
                  <Columns2 size={14} /> 同步对比（仅视差 vs 动效）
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
                  <figure key={layer.key} style={{ margin: 0, display: "grid", gap: 6 }}>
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
      )}
    </div>
  );
}

function RarityLadderComparisonStage() {
  const sortedAssets = useMemo(() => [...PARALLAX_CARD_ASSETS].sort(compareCardId), []);
  const [activeId, setActiveId] = useState<string>("003");
  const [showcase, setShowcase] = useState(true);
  const [exploded, setExploded] = useState(false);

  const card = getCatalogCard(activeId);
  const asset = getParallaxCardAsset(activeId) || sortedAssets[0];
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

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <select
            value={activeId}
            onChange={(e) => setActiveId(e.target.value)}
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid var(--on-night-line-2)",
              background: "rgba(16, 12, 42, 0.9)",
              color: "var(--cream)",
              fontSize: 13,
            }}
          >
            {sortedAssets.map((entry) => {
              const c = getCatalogCard(entry.cardId);
              if (!c) return null;
              return (
                <option key={entry.cardId} value={entry.cardId}>
                  № {c.number} [{c.rank}] {c.name}
                </option>
              );
            })}
          </select>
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
              Nano Banana 三层原生透明景深 + 专属轻点动画 + WebGL 全息镀膜。
            </small>
          </div>
        </article>
      </div>
    </div>
  );
}

export const DesignatedCardsGallery: Story = {
  name: "00 · 全部指定卡立体动画总览 (000–099)",
  render: () => <VaultGalleryStage initialFilter="designated" />,
};

export const NewNanoBananaCards: Story = {
  name: "01 · 本次新增 Nano Banana 专属展馆",
  render: () => <VaultGalleryStage initialFilter="new-nb" />,
};

export const FullPackOpeningExperience: Story = {
  name: "02 · 立体全幅包 · 专属揭晓",
  render: () => <StereoPackOpeningStage initialPackPresetId="pack-081" initialRevealMode="materialize" />,
};

export const OpeningAssemblyReveal: Story = {
  name: "03 · 单卡演出：逐层轰鸣组装",
  render: () => <ParallaxCardRevealStage initialCardId="081" initialMode="materialize" autoPlay />,
};

export const RarityLadderComparison: Story = {
  name: "04 · 稀有度阶梯 (通常 → 全幅 → 立体全幅)",
  render: () => <RarityLadderComparisonStage />,
};

export const XRayLayerExplode: Story = {
  name: "05 · 3D 透视拆层工坊",
  render: () => <SingleCardInspector cardId="003" initialExploded initialShowcase={false} />,
};
