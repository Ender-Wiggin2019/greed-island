import React, { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { effectiveRateForPack } from "../domain/pack-pricing.js";
export { effectiveRateForPack };
import { Eye, Layers3, Sparkles, X } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { fullArtTypeName, series } from "../game";
import { computeEffectiveAltChance, eligibleCards, packArtId, regularPoolProgress, visibleDiscoveryStreak } from "../game-rules";
import { chanceLabel } from "../domain/effect-scaling.ts";
import {
  ALL_LADDER_PACKS,
  ENDGAME_TEN_PACKS,
  FULL_ART_TYPES,
  PACK_LADDER,
  isEndgameTenPack,
} from "../pack-ladder";
import { effectivePackCost } from "../book-engine";
import useOffscreenPause from "../utils/useOffscreenPause";
import {
  decodeOpeningImage,
  getPackFoilUrl,
  getPackImageUrl,
  getWarmPackUrl,
  preloadPackArt,
} from "../utils/opening-assets";
import { prefersLightRendering } from "../utils/opening-render";
import { useRenderQuality } from "../utils/render-quality";
import StereoPackWindow from "./StereoPackWindow";
import useSpringTilt from "../utils/useSpringTilt";
import { playClick, playHoverTick, playLockedTap } from "../utils/sound";
import { defaultShopPack, orderShopPacks } from "../utils/pack-order";
import { AffixPrismGlyph, BrassPadlockGlyph, RainbowPrismGlyph } from "./IslandGlyphs";
import { CoinText } from "./CoinText";
import "../styles/shop-art.css";
import "../styles/shop.css";
import "../styles/shop-stereo.css";

import { Coin } from "./Coin";
export { Coin };

/* ============================================================================
 * 拆包台 · PackCounter (v4 pack ladder, docs/gameplay-v4.md §3 / §9)
 *
 * <PackCounter
 *   packs          — catalogue pack views [{ id, name, cost, cardsPerPack, altChance, forceAlt? }]
 *   ladder         — session.adventure.packLadder: [{ id, name, cost, cardsPerPack, unlocked,
 *                    gifted, conditions: [{ kind?, label, value, target, done }], best }]
 *                    Optional: old sessions fall back to `unlockedPacks` + static ladder labels.
 *   coins busy pendingId
 *   buy(pack, chargeCost) — hand the selected pack to the opening stage; the
 *                           charge is settled when the tear is completed
 *   preview(pack)  — open the pool dialog
 *   unlockedPacks  — session.book.unlockedPacks (fallback + union with the ladder)
 *   freePacks      — { [packId]: n } free vouchers
 *   fullArtRemaining / stereoArtRemaining — separate live collection counts
 *   fullArtCounts / fullArtType / onFullArtTypeChange — category selector and remaining counts
 *   stereoUnlocked / stereoEligibleIds — optional stereo progress fallback
 *   discountRate revealReady />
 *
 * The rail lists every unlocked pack in ladder order, then up to two brass
 * lock slots for the next locked packs. Clicking a lock opens a paper popover
 * with the live unlock progress (one bar per alternative condition).
 * No extra props beyond the contract.
 * ========================================================================== */

const PACK_PHASE = {
  starter: 0.6,
  "milestone-passbook": 0.9,
  "milestone-dice": 1.6,
  spell: 0.2,
  relic: 2.1,
  trade_ten: 3.1,
  adventure: 4.0,
  dorias: 1.7,
  rare: 1.2,
  rare_ten: 1.5,
  pure_slot: 2.6,
  slot_trio: 3.6,
  full_art: 0.9,
  full_art_ten: 1.0,
  stereo_art: 5.2,
  stereo_ten: 5.5,
};

// Keep the visible wrapper stable while the preferred 640 px print is loading.
// Smaller files are tried off-DOM, one at a time, only as finite fallbacks.
const PACK_IMAGE_FALLBACK_SIZES = [640, 384, 128];

function packImageCandidates(artId) {
  return PACK_IMAGE_FALLBACK_SIZES.map((size) => getPackImageUrl(artId, size));
}

/* Seam just under the printed top seal (the new wrappers' crimp ends at ~11%).
 * A deterministic jagged edge per pack keeps the torn lip identical between
 * the body and the strip, so the two halves always fit back together. */
const TEAR_Y = 10.6;
const tearEdgeCache = new Map();
function tearEdge(id) {
  if (tearEdgeCache.has(id)) return tearEdgeCache.get(id);
  let seed = [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const x = (i / 28) * 100;
    const y = TEAR_Y + (i % 2 ? 0.55 : -0.35) + (rand() - 0.5) * 0.5;
    pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  }
  const edge = {
    body: `polygon(${pts.join(", ")}, 100% 100%, 0% 100%)`,
    strip: `polygon(0% 0%, 100% 0%, ${[...pts].reverse().join(", ")})`,
  };
  tearEdgeCache.set(id, edge);
  return edge;
}

export function PackArt({
  id,
  large = false,
  charging = false,
  compressing = false,
  torn = false,
  tearProgress = null,
  tearing = false,
  tearDir = 1,
  interactive = true,
  stageRef = null,
}) {
  const { t, tx } = useI18n();
  const artId = packArtId(id);
  const packUrl = getPackImageUrl(artId);
  const lightRendering = useRenderQuality() !== "high";
  const controlledTear = tearProgress != null;
  const tension = controlledTear ? Math.max(0, Math.min(1, tearProgress)) : 0;
  const activeTear = controlledTear ? tension > 0.02 : Boolean(tearing);
  const hasStartedTear = controlledTear ? tension > 0 : Boolean(tearing);
  const hideCutHint = controlledTear ? tension >= 0.04 : Boolean(tearing);

  const { ref, handlers } = useSpringTilt({
    enabled: interactive && !torn && !charging && !activeTear,
    maxTilt: large ? 16 : 14,
    idleWobble: interactive && !lightRendering && !torn && !charging && !hasStartedTear,
    baseOpacity: large ? 0.52 : 0.36,
    phase: PACK_PHASE[artId] ?? 0,
  });

  const setStageEl = useCallback((node) => {
    ref.current = node;
    if (stageRef) stageRef.current = node;
  }, [ref, stageRef]);

  const imgRef = useRef(null);
  const [visualPack, setVisualPack] = useState(() => ({
    id: artId,
    url: packUrl,
    ready: Boolean(getWarmPackUrl(artId)),
  }));
  const visualArtId = visualPack.id || artId;
  const visualCandidates = useMemo(() => packImageCandidates(artId), [artId]);

  useEffect(() => {
    const warm = getWarmPackUrl(artId);
    if (warm) {
      setVisualPack((current) => current.id === artId && current.ready && current.url === warm
        ? current : { id: artId, url: warm, ready: true });
      return;
    }

    let cancelled = false;
    const warmCandidate = async () => {
      for (let index = 0; index < visualCandidates.length; index += 1) {
        const url = visualCandidates[index];
        try {
          const image = index === 0
            ? await preloadPackArt(artId, "high")
            : await decodeOpeningImage(url, { priority: "high" });
          if (cancelled) return;
          if (!image) continue;
          setVisualPack((current) => current.id === artId && current.ready
            ? current
            : { id: artId, url, ready: true });
          return;
        } catch {
          if (cancelled) return;
          // Try the next finite size. The currently visible wrapper remains
          // untouched until one candidate has decoded successfully.
        }
      }
      if (!cancelled) {
        // All finite candidates failed: replace a stale previous wrapper with
        // a neutral shell for the current selection rather than lying forever.
        setVisualPack((current) => current.id === artId && current.ready
          ? current
          : { id: artId, url: packUrl, ready: false });
      }
    };
    void warmCandidate();
    return () => {
      cancelled = true;
    };
  }, [artId, packUrl, visualCandidates]);

  const onPackLoad = useCallback(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0 && img.dataset.packArtId === artId) {
      setVisualPack((current) => current.id === artId && !current.ready
        ? { ...current, ready: true } : current);
    }
  }, [artId]);
  useLayoutEffect(onPackLoad, [onPackLoad]);

  const mask = visualPack.ready ? visualPack.url : null;
  const visualUrl = visualPack.url;
  const splitPct = `${(tension * 100).toFixed(1)}%`;

  return (
    <div
      ref={setStageEl}
      {...handlers}
      data-printed={Boolean(mask)}
      data-pack-state={visualPack.ready ? "ready" : "loading"}
      className={[
        "pack-stage",
        "shop-art-v3",
        visualArtId,
        large ? "large" : "",
        charging ? "is-pack-charging" : "",
        compressing ? "is-pack-compressing" : "",
        torn ? "torn" : "",
        activeTear && !charging && !torn ? "is-tearing" : "",
        tearDir < 0 ? "dir-rtl" : "dir-ltr",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        "--wrapper-mask": mask ? `url("${mask}")` : undefined,
        "--foil-mask": `url("${getPackFoilUrl(visualArtId)}")`,
        ...(controlledTear ? { "--tear-progress": tension.toFixed(4), "--tear-pct": splitPct } : null),
        ...(large ? { "--tear-body-clip": tearEdge(visualArtId).body, "--tear-strip-clip": tearEdge(visualArtId).strip } : null),
      }}
    >
      <div className="pack-backdrop-aura" aria-hidden="true" />
      {large && charging && (
        <div className="pack-charge-rings" aria-hidden="true">
          <i className="pack-charge-ring ring-a" />
          <i className="pack-charge-ring ring-b" />
        </div>
      )}
      {large && <div className="pack-mouth-fan" aria-hidden="true" />}
      <div className="orbit orbit-1" aria-hidden="true" />
      <div className="orbit orbit-2" aria-hidden="true" />
      <div className="orbit orbit-3" aria-hidden="true" />

      {/* Dynamic cast shadow reacting to 3D tilt */}
      <div className="wrapper-shadow" aria-hidden="true" />

      {/* 3D Floating Foil Packet Assembly */}
      <div className="packet-3d">
        <div className="packet-sleeve">
          {/* Lower / Main Body of Foil Pack */}
          <div className="packet-body-layer">
            <img
              ref={imgRef}
              className="packet"
              src={visualUrl}
              data-pack-art-id={visualPack.id}
              fetchPriority="high"
              onLoad={onPackLoad}
              alt={t("{title}包装正面", { title: tx(series[visualArtId]?.title || series[id]?.title || "卡包") })}
              draggable="false"
              decoding="async"
            />
            {visualArtId === "stereo_art" && <StereoPackWindow />}
            <span aria-hidden="true" className="packet-pillow" />
            <span aria-hidden="true" className="packet-holo" />
            <span aria-hidden="true" className="packet-glitter" />
            <span aria-hidden="true" className="packet-lettering" />
            <span aria-hidden="true" className="packet-foil-sheen" />
            <span aria-hidden="true" className="packet-foil-prism" />
            <span aria-hidden="true" className="packet-foil-glare" />
          </div>

          {/* Top Crimped Rip Strip (peels dynamically as tearProgress 0 -> 1, flies away when torn) */}
          {large && (
            <div className="packet-top-strip" aria-hidden="true">
              <img
                className="packet packet-top-img"
                src={visualUrl}
                data-pack-art-id={visualPack.id}
                fetchPriority="high"
                alt=""
                draggable="false"
                decoding="async"
              />
              <span className="packet-holo" />
              <span className="packet-glitter" />
              <span className="packet-foil-sheen" />
              <span className="packet-foil-glare" />
            </div>
          )}

          {/* Glowing Nen Energy Seam leaking through the torn slit */}
          {large && (
            <>
              <div className="tear-slit-glow" aria-hidden="true" />
              <div className="tear-perforation" aria-hidden="true">
                {!torn && !charging && !hideCutHint && (
                  <span className="pack-cut-hint">
                    <i className="pack-cut-tail" />
                    <i className="pack-cut-orb" />
                  </span>
                )}
                <span className="tear-progress-bar" />
                <span className="tear-spark-tip" />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* Two-character labels for the narrow / mobile rail. */
const railLabels = {
  trade_ten: "十连",
  relic: "基础",
  adventure: "冒险",
  dorias: "奇运",
  spell: "咒语",
  pure_slot: "指定",
  rare: "稀有",
  rare_ten: "稀十",
  slot_trio: "三连",
  full_art: "全幅",
  full_art_ten: "全十",
  stereo_art: "立体",
  stereo_ten: "立十",
};

const LADDER_ORDER = new Map(ALL_LADDER_PACKS.map((pack, idx) => [pack.id, idx]));
const STARTER_PACK_IDS = PACK_LADDER.filter((pack) => pack.starterUnlocked).map((pack) => pack.id);
const MAX_LOCK_SLOTS = 2;
/* Rail tiles switch to compact vertical stickers above this count (desktop). */
const DENSE_RAIL_AT = 7;
const COIN_CONDITION_KINDS = new Set(["harvestTotal", "bestHarvest", "widgetCoins", "packSpend"]);
const NO_PACKS = [];

export function packTitle(id, fallback = "") {
  return series[id]?.title || fallback || "卡包";
}

export function isFullArtPack(pack) {
  if (!pack) return false;
  if (isStereoPack(pack)) return false;
  if (pack.forceAlt || pack.id === "full_art" || pack.id === "full_art_ten") return true;
  return Number(pack.altChance) >= 1;
}

/** The dedicated highest-rarity pool is separate from ordinary full-art. */
export function isStereoPack(pack) {
  return pack?.id === "stereo_art" || pack?.id === "stereo_ten";
}

function toIdList(value) {
  if (Array.isArray(value)) return value.map(String);
  if (value instanceof Set) return Array.from(value, String);
  return null;
}

function ladderIndex(id) {
  return LADDER_ORDER.has(id) ? LADDER_ORDER.get(id) : Number.MAX_SAFE_INTEGER;
}

/* Lock-slot view model: live ladder entry when the session has one, else the
 * static ladder labels without progress numbers. */
function lockEntryFor(def, live) {
  if (live) {
    const conditions = Array.isArray(live.conditions) && live.conditions.length > 0
      ? live.conditions
      : def.unlock.map((c) => ({ kind: c.kind, label: c.label, target: c.target, value: null, done: false }));
    const best = Number(live.best);
    return {
      id: def.id,
      name: live.name || def.name,
      cost: live.cost ?? def.cost,
      gifted: live.gifted ?? def.gift,
      matchAll: Boolean(live.matchAll ?? def.matchAll),
      conditions,
      best: Number.isFinite(best) ? Math.max(0, Math.min(1, best)) : null,
    };
  }
  return {
    id: def.id,
    name: def.name,
    cost: def.cost,
    gifted: def.gift,
    matchAll: Boolean(def.matchAll),
    conditions: def.unlock.map((c) => ({ kind: c.kind, label: c.label, target: c.target, value: null, done: false })),
    best: null,
  };
}

/* Which unlocked packs the player has already been shown (for the one-time
 * "NEW" celebration). Stored per browser; failures just skip the celebration. */
const SEEN_PACKS_KEY = "gi:shop:seen-packs:v1";
function readSeenPacks() {
  try {
    const raw = window.localStorage.getItem(SEEN_PACKS_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) ? new Set(list.map(String)) : null;
  } catch {
    return null;
  }
}
function writeSeenPacks(ids) {
  try {
    window.localStorage.setItem(SEEN_PACKS_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    /* storage unavailable: celebration simply repeats next visit */
  }
}

function PackPrice({ cost, discountedCost, freeCount }) {
  return (
    <span className="gi-coins counter-price">
      <Coin size="sm" />
      {freeCount > 0 ? (
        <em className="pack-cost-strike">{cost}</em>
      ) : discountedCost < cost ? (
        <>
          <em className="pack-cost-strike">{cost}</em>
          {discountedCost}
        </>
      ) : (
        cost
      )}
    </span>
  );
}

/* ---------- Lock popover: live unlock conditions ---------- */

function ConditionRow({ condition }) {
  const { t, tx } = useI18n();
  const target = Math.max(0, Number(condition.target) || 0);
  const rawValue = Number(condition.value);
  const hasValue = condition.value !== null && condition.value !== undefined && Number.isFinite(rawValue);
  const value = hasValue ? Math.max(0, Math.min(target || rawValue, rawValue)) : 0;
  const done = Boolean(condition.done) || (hasValue && target > 0 && value >= target);
  const ratio = done ? 1 : target > 0 ? value / target : 0;
  const coinKind = COIN_CONDITION_KINDS.has(condition.kind) || /金币/.test(condition.label || "");
  const multKind = condition.kind === "maxCardMult";
  const binary = condition.kind === "ownsAny";

  return (
    <li className={"plp-cond" + (done ? " is-done" : "")}>
      <span className="plp-label">
        <CoinText text={String(condition.label || "")} />
      </span>
      {hasValue && (
        <b className="plp-count">
          {binary ? (
            done ? t("已拥有") : t("未拥有")
          ) : multKind ? (
            <span className="gi-coins">
              ×{Number(value.toFixed(1))}
              <i>/</i>
              ×{target}
            </span>
          ) : (
            <span className="gi-coins">
              {coinKind && <Coin size="xs" />}
              {value}
              <i>/</i>
              {target}
            </span>
          )}
        </b>
      )}
      {hasValue && (
        <span
          className="plp-bar"
          role="progressbar"
          aria-label={tx(condition.label)}
          aria-valuemin={0}
          aria-valuemax={target || 1}
          aria-valuenow={done ? target || 1 : value}
        >
          <i style={{ transform: `scaleX(${ratio.toFixed(4)})` }} />
        </span>
      )}
    </li>
  );
}

function LockPopover({ entry, anchor, freeCount = 0, onClose }) {
  const { t, tx } = useI18n();
  const popRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState(null);
  const title = tx(packTitle(entry.id, entry.name));
  const artId = packArtId(entry.id);

  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!pop || !anchor) return undefined;
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (!anchor.isConnected) return;
      const r = anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight;
      const w = pop.offsetWidth;
      const h = pop.offsetHeight;
      const left = Math.max(12, Math.min(r.right - w, vw - w - 12));
      const below = r.bottom + 12;
      const side = below + h > vh - 12 && r.top - h - 12 > 12 ? "top" : "bottom";
      const top = side === "top" ? r.top - h - 12 : below;
      const arrow = Math.max(22, Math.min(w - 22, r.left + r.width / 2 - left));
      setPlace({ left, top, arrow, side });
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [anchor]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closeRef.current?.(true);
    };
    const onPointer = (event) => {
      const target = event.target;
      if (popRef.current?.contains(target) || anchor?.contains(target)) return;
      closeRef.current?.(false);
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [anchor]);

  // Focus once the popover is placed (it stays hidden until then).
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!place || focusedRef.current) return;
    focusedRef.current = true;
    popRef.current?.focus({ preventScroll: true });
  }, [place]);

  return createPortal(
    <div
      ref={popRef}
      className={`pack-lock-pop gi-paper pk-${entry.id}${place ? " is-placed" : ""}`}
      data-side={place?.side || "bottom"}
      role="dialog"
      aria-label={t("{title}解锁条件", { title })}
      tabIndex={-1}
      style={place ? { "--pop-left": `${place.left}px`, "--pop-top": `${place.top}px`, "--pop-arrow": `${place.arrow}px` } : undefined}
    >
      <span className="plp-arrow" aria-hidden="true" />
      <header className="plp-head">
        <span className="plp-seal" aria-hidden="true">
          <img src={getPackImageUrl(artId, 128)} alt="" width="40" height="58" decoding="async" />
          <BrassPadlockGlyph solid size={22} />
        </span>
        <span className="plp-title">
          <small>{t("解锁条件")}{isStereoPack(entry) && <> · {t("标价")} <CoinText text={`${entry.cost} 金币`} /></>}</small>
          <b>{title}</b>
        </span>
        <button type="button" className="plp-close" aria-label={t("关闭")} onClick={() => onClose(true)}>
          <X size={16} strokeWidth={2.6} />
        </button>
      </header>
      <ol className="plp-conds">
        {entry.conditions.map((condition, idx) => (
          <Fragment key={(condition.kind || "c") + idx}>
            {idx > 0 && (
              <li className="plp-or">
                <span>{entry.matchAll ? t("且") : t("或")}</span>
              </li>
            )}
            <ConditionRow condition={condition} />
          </Fragment>
        ))}
      </ol>
      {(entry.gifted || freeCount > 0) && (
        <div className="plp-gift">
          <span className="plp-gift-thumb" aria-hidden="true">
            <img src={getPackImageUrl(artId, 128)} alt="" width="26" height="38" decoding="async" />
          </span>
          <b>{entry.gifted ? t("解锁立赠 1 包") : t("已有 {count} 张券", { count: freeCount })}</b>
          {entry.gifted && freeCount > 0 && <small>{t("另有券 ×{count}", { count: freeCount })}</small>}
        </div>
      )}
    </div>,
    document.body,
  );
}

/* ---------- Counter ---------- */

export default function PackCounter({
  packs,
  cards = [],
  recordedCardIds = null,
  severed = [],
  book = null,
  now = Date.now(),
  initialPackId = null,
  ladder = null,
  coins,
  busy,
  pendingId,
  buy,
  preview,
  unlockedPacks = null,
  freePacks = null,
  discountRate = 0,
  streakDiscount = null,
  activeTempBuffs = null,
  fullArtRemaining = null,
  fullArtCounts = null,
  fullArtType = "slot",
  onFullArtTypeChange = null,
  stereoArtRemaining = null,
  stereoUnlocked = null,
  stereoEligibleIds = null,
  hasSkullXray = false,
  revealReady = true,
  stageOpen = false,
  railExtra = null,
  coinHint = null,
  guidedBuy = false,
}) {
  const { t, tx } = useI18n();
  const rootRef = useRef(null);
  const lockRefs = useRef(new Map());
  // null = the player hasn't picked yet: default to the rarest pack they can open now.
  const [selectedId, setSelectedId] = useState(initialPackId);
  const [lightRendering] = useState(() => prefersLightRendering());
  const [narrowScreen] = useState(() => typeof window !== "undefined" && window.innerWidth <= 760);
  useEffect(() => {
    if (initialPackId) rootRef.current?.scrollIntoView({ block: "center" });
  }, [initialPackId]);
  const [freshIds, setFreshIds] = useState(() => new Set());
  const [toastId, setToastId] = useState(null);
  const [lockOpenId, setLockOpenId] = useState(null);
  useOffscreenPause(rootRef);

  const safePacks = Array.isArray(packs) ? packs : NO_PACKS;
  const ladderList = Array.isArray(ladder) && ladder.length > 0 ? ladder : null;
  const ladderKey = ladderList
    ? ladderList
        .map((e) => `${e?.id}:${e?.unlocked ? 1 : 0}:${Number(e?.best || 0).toFixed(3)}:${(e?.conditions || []).map((c) => c?.value).join("/")}`)
        .join("|")
    : "";
  const unlockedList = toIdList(unlockedPacks);
  const unlockedKey = unlockedList ? [...unlockedList].sort().join(",") : "";
  // These packs never have free vouchers. Ignore stale/forged
  // entries at the presentation boundary so they cannot make this pack free.
  const safeFreePacks = useMemo(() => {
    if (!freePacks || typeof freePacks !== "object") return freePacks;
    const next = { ...freePacks };
    delete next.stereo_art;
    delete next.trade_ten;
    return next;
  }, [freePacks]);

  // Unlocked = ladder says so OR the book lists it (union never hides a
  // purchasable pack); old sessions without either see the starter packs.
  const openIds = useMemo(() => {
    const open = new Set(STARTER_PACK_IDS);
    if (ladderList) {
      for (const entry of ladderList) if (entry?.unlocked) open.add(String(entry.id));
    }
    if (unlockedList) for (const id of unlockedList) open.add(id);
    return open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladderKey, unlockedKey]);

  const visiblePacks = useMemo(() => {
    const list = safePacks.filter((entry) => !LADDER_ORDER.has(entry.id) || openIds.has(entry.id));
    return orderShopPacks(list);
  }, [safePacks, openIds]);

  // Next 1–2 locked standard packs + up to 1 next locked endgame 10-pull pack
  // once the player has reached Rare packs or made progress toward an endgame milestone.
  const { lockSlots } = useMemo(() => {
    const offered = new Set(safePacks.map((entry) => entry.id));
    const liveById = new Map((ladderList || []).filter(Boolean).map((entry) => [String(entry.id), entry]));
    const lockedStandard = PACK_LADDER.filter((def) => offered.has(def.id) && !openIds.has(def.id));
    const slots = lockedStandard.slice(0, MAX_LOCK_SLOTS).map((def) => lockEntryFor(def, liveById.get(def.id)));
    const lockedEndgame = ENDGAME_TEN_PACKS.filter((def) => offered.has(def.id) && !openIds.has(def.id));
    const hasEndgameProgress = lockedEndgame.some((def) => Number(liveById.get(def.id)?.best) >= 0.15);
    if (lockedEndgame.length > 0 && (openIds.has("rare") || lockedStandard.length === 0 || hasEndgameProgress)) {
      slots.push(lockEntryFor(lockedEndgame[0], liveById.get(lockedEndgame[0].id)));
    }
    return { lockSlots: slots };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safePacks, openIds, ladderKey]);

  const stereoRemainingFromSets = useMemo(() => {
    const eligible = toIdList(stereoEligibleIds);
    const unlocked = new Set(toIdList(stereoUnlocked) || []);
    if (!eligible) return null;
    return eligible.filter((id) => !unlocked.has(id)).length;
  }, [stereoEligibleIds, stereoUnlocked]);
  const fullArtComplete = fullArtRemaining != null && Number.isFinite(Number(fullArtRemaining)) && Number(fullArtRemaining) <= 0;
  const stereoRemaining = stereoArtRemaining != null && Number.isFinite(Number(stereoArtRemaining))
    ? Math.max(0, Math.floor(Number(stereoArtRemaining)))
    : stereoRemainingFromSets;
  const stereoArtComplete = stereoRemaining != null && stereoRemaining <= 0;
  const defaultId = useMemo(() => {
    const canOpen = (entry) => {
      const rate = effectiveRateForPack(entry.id, discountRate, streakDiscount, activeTempBuffs);
      return coins >= effectivePackCost(entry.cost, rate);
    };
    const candidates = visiblePacks.filter(({ id }) => (
      id !== "full_art" || !fullArtComplete
    ) && (
      id !== "stereo_art" || !stereoArtComplete
    ));
    return (defaultShopPack(candidates, safeFreePacks, canOpen) ?? visiblePacks[0])?.id ?? null;
  }, [visiblePacks, safeFreePacks, coins, discountRate, streakDiscount, activeTempBuffs, fullArtComplete, stereoArtComplete]);
  const pack =
    visiblePacks.find(({ id }) => id === selectedId) ||
    visiblePacks.find(({ id }) => id === defaultId) ||
    visiblePacks[0];
  const openLock = lockSlots.find((slot) => slot.id === lockOpenId) || null;
  const dense = visiblePacks.length + lockSlots.length >= DENSE_RAIL_AT;

  const warmPackId = pack?.id || defaultId;

  // On constrained phones, warm only the visible selection. Other wrappers
  // still warm on pointer/focus intent below, avoiding a startup decode burst.
  useEffect(() => {
    visiblePacks.forEach((entry) => {
      if (isStereoPack(entry)) return; // Warm this premium wrapper only on intent.
      if ((lightRendering || narrowScreen) && entry.id !== warmPackId) return;
      void preloadPackArt(packArtId(entry.id), entry.id === warmPackId ? "high" : "low");
    });
  }, [lightRendering, narrowScreen, visiblePacks, warmPackId]);

  // One-time celebration for packs unlocked since the last visit.
  const openKey = [...openIds].sort().join(",");
  useEffect(() => {
    if ((!unlockedList && !ladderList) || !revealReady) return;
    const current = [...openIds];
    const seen = readSeenPacks();
    if (!seen) {
      writeSeenPacks(new Set(current));
      return;
    }
    const fresh = current.filter((id) => !seen.has(id) && safePacks.some((p) => p.id === id));
    if (fresh.length === 0) return;
    writeSeenPacks(new Set([...seen, ...current]));
    setFreshIds((cur) => new Set([...cur, ...fresh]));
    setToastId(fresh.sort((a, b) => ladderIndex(a) - ladderIndex(b))[fresh.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, revealReady, safePacks]);

  useEffect(() => {
    if (!toastId) return undefined;
    const timer = window.setTimeout(() => setToastId(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toastId]);

  // Keep the chosen tile fully visible inside the (phone) scrolling rail
  // without scrolling the page itself.
  const railRef = useRef(null);
  const selectedKey = pack?.id;
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || rail.scrollWidth <= rail.clientWidth + 2) return;
    const tile = rail.querySelector('[aria-pressed="true"]');
    if (!tile) return;
    const left = tile.offsetLeft - rail.offsetLeft;
    const right = left + tile.offsetWidth;
    const pad = 28;
    if (left < rail.scrollLeft + pad) rail.scrollTo({ left: Math.max(0, left - pad), behavior: "smooth" });
    else if (right > rail.scrollLeft + rail.clientWidth - pad) rail.scrollTo({ left: right - rail.clientWidth + pad + 12, behavior: "smooth" });
  }, [selectedKey]);

  // A lock that just opened, or any modal/stage opening, closes its popover.
  useEffect(() => {
    if (lockOpenId && (!openLock || stageOpen)) setLockOpenId(null);
  }, [lockOpenId, openLock, stageOpen]);

  if (!pack) return null;
  const meta = series[pack.id] || { title: pack.name, tag: pack.name, desc: "" };
  const metaTitle = tx(meta.title);
  const metaTag = tx(meta.tag);
  const metaDesc = tx(meta.desc);
  const freeCount = Number(safeFreePacks?.[pack.id] || 0);
  const regularPool = !isFullArtPack(pack) && !isStereoPack(pack)
    ? eligibleCards(cards, pack, { severed, recordedCardIds }) : [];
  const progress = regularPoolProgress(pack, regularPool, recordedCardIds);
  const progressLabel = !progress ? "" : progress.missing
    ? t("缺 {n} 种", { n: progress.missing }) : t("已收齐");
  const discoveryStreak = !freeCount ? visibleDiscoveryStreak(book, pack, regularPool, recordedCardIds) : 0;
  const packDiscountRate = effectiveRateForPack(pack.id, discountRate, streakDiscount, activeTempBuffs);
  const discountedCost = effectivePackCost(pack.cost, packDiscountRate);
  const chargeCost = freeCount > 0 ? 0 : discountedCost;
  const isFresh = freshIds.has(pack.id);
  const fullArt = isFullArtPack(pack);
  const stereo = isStereoPack(pack);
  const endgameTen = isEndgameTenPack(pack.id);
  const chooseType = pack.id === "full_art" && fullArtCounts && Boolean(onFullArtTypeChange);
  const selectedPack = chooseType ? { ...pack, cardType: fullArtType } : pack;
  const fullArtSoldOut = pack.id === "full_art" && fullArtComplete;
  const stereoArtSoldOut = pack.id === "stereo_art" && stereoArtComplete;
  const soldOut = fullArtSoldOut || stereoArtSoldOut;
  const affordable = !soldOut && (freeCount > 0 || coins >= chargeCost);
  const shortfall = !soldOut && freeCount === 0 && coins < chargeCost
    ? Math.max(0, chargeCost - coins)
    : 0;
  const altPct = Number(pack.altChance);
  const burst = book?.activeOverlays?.filter((o) => o.kind === "spring_alt_burst" && (!o.expiresAt || o.expiresAt > now))
    .reduce((mult, o) => mult * (Number(o.value) || 2), 1) ?? book?.altBurstMult ?? 1;
  const currentAlt = computeEffectiveAltChance(altPct, 0, {
    hasAngelBreath: book?.hasAngelBreath,
    altMult: book?.altMult,
    altBurstMult: burst,
  });

  const select = (id) => {
    if (id === pack.id) return;
    playClick();
    setSelectedId(id);
    if (freshIds.has(id)) {
      setFreshIds((cur) => {
        const next = new Set(cur);
        next.delete(id);
        return next;
      });
    }
    if (toastId === id) setToastId(null);
  };

  const purchase = () => {
    if (busy || !affordable) return;
    playClick();
    setSelectedId(pack.id); // keep this pack selected once coins / vouchers change
    buy(selectedPack, chargeCost);
  };

  const toggleLock = (id) => {
    playLockedTap();
    setLockOpenId((cur) => (cur === id ? null : id));
  };

  const closeLock = (refocus) => {
    const anchor = lockRefs.current.get(lockOpenId);
    setLockOpenId(null);
    if (refocus) anchor?.focus({ preventScroll: true });
  };

  const buyLabel =
    pendingId === pack.id
      ? t("正在取包…")
      : soldOut
        ? t("本卡池已收齐")
      : freeCount > 0
        ? freeCount > 1 ? t("取出免费卡包 ×{count}", { count: freeCount }) : t("取出免费卡包")
        : affordable
          ? t("取出卡包")
          : shortfall > 0
            ? t("还差 {n} 金币", { n: shortfall })
            : t("金币不足");

  return (
    <div ref={rootRef} className={`pack-counter pk-${pack.id}${fullArt || stereo ? " is-premium" : ""}${stereo ? " is-stereo" : ""}`} data-series={pack.id}>
      <div ref={railRef} className={"pack-rail" + (dense ? " is-dense" : "")} role="group" aria-label={t("选择卡包")}>
        {visiblePacks.map((entry) => {
          const entryTitle = tx(packTitle(entry.id, entry.name));
          const entryFree = Number(safeFreePacks?.[entry.id] || 0);
          const fresh = freshIds.has(entry.id);
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={entry.id === pack.id}
              aria-label={t("选择{title}", { title: entryTitle }) + (entryFree > 0 ? t("（免费 {count} 包）", { count: entryFree }) : "") + (fresh ? t("（新解锁）") : "")}
              className={`pack-choice pk-${entry.id}${fresh ? " is-fresh" : ""}${entryFree > 0 ? " has-free" : ""}${isFullArtPack(entry) || isStereoPack(entry) ? " is-premium" : ""}`}
              disabled={busy}
              onPointerEnter={() => { void preloadPackArt(packArtId(entry.id), "high"); }}
              onFocus={() => { void preloadPackArt(packArtId(entry.id), "high"); }}
              onClick={() => select(entry.id)}
            >
              <span className="pack-choice-thumb" aria-hidden="true">
                <img src={getPackImageUrl(packArtId(entry.id), 128)} alt="" width="42" height="60" decoding="async" />
              </span>
              <span className="pack-choice-text">
                <b className="pack-choice-long">{entryTitle}</b>
                <b className="pack-choice-short">{railLabels[entry.id] ? t(railLabels[entry.id]) : entryTitle}</b>
                {entryFree > 0 ? (
                  <small className="pack-free-dot">{t("免费 ×{count}", { count: entryFree })}</small>
                ) : (
                  <small>{t("{count} 张 / 包", { count: entry.cardsPerPack })}</small>
                )}
              </span>
              {fresh && <span className="pack-new-sticker" aria-hidden="true">NEW</span>}
            </button>
          );
        })}
        {lockSlots.map((slot) => {
          const slotTitle = tx(packTitle(slot.id, slot.name));
          const open = slot.id === lockOpenId;
          return (
            <button
              key={slot.id}
              ref={(el) => {
                if (el) lockRefs.current.set(slot.id, el);
                else lockRefs.current.delete(slot.id);
              }}
              type="button"
              className={`pack-choice pack-lock pk-${slot.id}${open ? " is-open" : ""}`}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label={t("{title}未解锁，查看解锁条件", { title: slotTitle })}
              onClick={() => toggleLock(slot.id)}
            >
              <span className="pack-lock-art" aria-hidden="true">
                <img src={getPackImageUrl(packArtId(slot.id), 128)} alt="" width="42" height="60" decoding="async" />
                <span className="pack-lock-band" />
                <BrassPadlockGlyph solid size={22} className="pack-lock-glyph" />
              </span>
              <span className="pack-choice-text">
                <b className="pack-choice-long">{slotTitle}</b>
                <b className="pack-choice-short">{railLabels[slot.id] ? t(railLabels[slot.id]) : slotTitle}</b>
                {slot.best !== null ? (
                  <span className="pack-lock-meter" aria-hidden="true">
                    <i style={{ transform: `scaleX(${Math.max(0.04, slot.best).toFixed(3)})` }} />
                  </span>
                ) : (
                  <small>{t("未解锁")}</small>
                )}
              </span>
            </button>
          );
        })}
        {railExtra}
      </div>

      {openLock && (
        <LockPopover
          entry={openLock}
          anchor={lockRefs.current.get(openLock.id) || null}
          freeCount={Number(safeFreePacks?.[openLock.id] || 0)}
          onClose={closeLock}
        />
      )}

      <div className="counter-stage">
        <div className="cs-decor" aria-hidden="true">
          <span className="cs-rays" />
          <span className="cs-floor" />
          <i className="gi-sparkle cs-spark s1" />
          <i className="gi-sparkle cs-spark s2" />
          <i className="gi-sparkle cs-spark s3" />
          <i className="gi-sparkle cs-spark s4" />
          <i className="cs-bubble b1" />
          <i className="cs-bubble b2" />
          <i className="cs-bubble b3" />
        </div>

        {/* Newly unlocked packs are celebrated once by PackUnlockBanner; here
            they only carry the NEW sticker on their rail tile. */}

        <div className="counter-well">
          <span className="cs-mat" aria-hidden="true" />
          <button
            type="button"
            className={"counter-pack" + (isFresh ? " is-fresh" : "") + (hasSkullXray ? " is-skull-xray" : "")}
            disabled={busy || !affordable}
            aria-label={soldOut ? t("{title}已收齐", { title: metaTitle }) : freeCount > 0 ? t("取出免费{title}", { title: metaTitle }) : t("取出{title}，撕开时支付 {cost} 金币", { title: metaTitle, cost: chargeCost })}
            onClick={purchase}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") playHoverTick(); }}
          >
            <PackArt id={pack.id} interactive={!stageOpen} />
          </button>
        </div>

        <section className="pack-offer gi-paper" aria-label={metaTitle}>
          <div className="pack-idline">
            <span className="pack-en">{meta.en || "BOOSTER"}</span>
            <span className="pack-tag-chip">{metaTag}</span>
          </div>
          <h3>{metaTitle}</h3>
          <p className="pack-description">{metaDesc}</p>
          {chooseType && (
            <div className="full-art-type-group" role="radiogroup" aria-label={t("选择全幅卡类别")}>
              {FULL_ART_TYPES.map((type) => {
                const rem = Number(fullArtCounts[type] || 0);
                const active = fullArtType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={"full-art-type-btn" + (active ? " is-active" : "")}
                    disabled={busy || soldOut || !rem}
                    onClick={() => { playClick(); onFullArtTypeChange(type); }}
                  >
                    <span>{tx(fullArtTypeName[type])}</span>
                    <small>{rem > 0 ? t("余 {count}", { count: rem }) : t("已齐")}</small>
                  </button>
                );
              })}
            </div>
          )}
          <div className="pack-facts">
            <span><Layers3 size={14} strokeWidth={2.2} /> {t(pack.id === "relic" ? "基础 {count} 张" : "每包 {count} 张", { count: pack.cardsPerPack })}</span>
            {hasSkullXray && (
              <span className="is-prism" title={t("021 骷髅眼镜正在透视当前卡包灵光")}>
                <Eye size={14} strokeWidth={2.2} /> {t("骷髅眼镜透视中")}
              </span>
            )}
            {pack.id === "stereo_ten" ? (
              <>
                <span className="is-prism"><RainbowPrismGlyph size={14} /> {t("10 张全立体全幅")}</span>
                <span><AffixPrismGlyph size={14} /> {t("保底 S / SS 副词条")}</span>
              </>
            ) : pack.id === "full_art_ten" ? (
              <>
                <span className="is-prism"><Sparkles size={14} strokeWidth={2.2} /> {t("10 张全幅异画")}</span>
                <span><AffixPrismGlyph size={14} /> {t("保底 S / SS 副词条")}</span>
              </>
            ) : pack.id === "rare_ten" ? (
              <>
                <span className="is-prism"><Sparkles size={14} strokeWidth={2.2} /> {t("10 张 A 级以上指定卡")}</span>
                <span><AffixPrismGlyph size={14} /> {t("保底至少 1 张 S / SS")}</span>
              </>
            ) : stereo ? (
              <>
                <span className="is-prism"><RainbowPrismGlyph size={14} /> {t("必出立体全幅")}</span>
                <span><AffixPrismGlyph size={14} /> {stereoRemaining === null ? t("立体全幅不重复") : stereoRemaining === 0 ? t("当前卡池已集齐") : t("不重复 · 还剩 {count} 种", { count: stereoRemaining })}</span>
              </>
            ) : fullArt ? (
              <>
                <span className="is-prism"><Sparkles size={14} strokeWidth={2.2} /> {t("必出未重复全幅异画")}</span>
                {selectedPack.cardType === "slot" && <span><AffixPrismGlyph size={14} /> {t("双词条槽 · A 阶起")}</span>}
              </>
            ) : (
              Number.isFinite(altPct) && (
                <span title={t("仅对可出异画的卡判定，基础 {chance}", { chance: chanceLabel(altPct) })}>
                  <Sparkles size={14} strokeWidth={2.2} /> {t("可出异画的卡 · {chance}", { chance: chanceLabel(currentAlt) })}
                </span>
              )
            )}
            {discoveryStreak > 0 && (
              <span className="is-prism" title={t("仅首张生效，稀有度不变。用券不累积，也不消耗。")}>
                {t("首张新卡加权 · 连续 {n} 包重复", { n: discoveryStreak })}
              </span>
            )}
            {endgameTen && <span className="is-prism">{t("突破解锁 · 十连礼遇")}</span>}
          </div>

          <button
            type="button"
            className={
              "gi-btn gi-btn--lg counter-buy" +
              (freeCount > 0 ? " gi-btn--leaf" : "") +
              (freeCount === 0 && discountedCost < pack.cost ? " is-discounted" : "") +
              (freeCount > 1 ? " is-free-multi" : "") +
              (guidedBuy && affordable ? " gi-guide-glow" : "")
            }
            onClick={purchase}
            disabled={busy || !affordable}
          >
            <span className="counter-buy-label"><CoinText text={buyLabel} /></span>
            <PackPrice cost={pack.cost} discountedCost={discountedCost} freeCount={freeCount} />
          </button>

          {shortfall > 0 && coinHint && (
            <button
              type="button"
              className="counter-coin-hint"
              onClick={() => {
                playClick();
                coinHint.onClick?.();
              }}
            >
              <span>→ {coinHint.label}</span>
            </button>
          )}

          <button
            type="button"
            className="counter-pool"
            aria-label={[t("查看{title}卡池", { title: metaTitle }), progressLabel].filter(Boolean).join(" · ")}
            onClick={() => { playClick(); preview(selectedPack); }}
          >
            <Eye size={15} strokeWidth={2.2} /> {t("卡池与概率")}
            {progressLabel && <b className="counter-pool-count">{progressLabel}</b>}
          </button>
        </section>
      </div>
    </div>
  );
}
