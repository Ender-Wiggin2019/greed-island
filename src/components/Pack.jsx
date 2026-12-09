import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Eye, Layers3, Sparkles } from "lucide-react";
import { series } from "../game";
import { packArtId } from "../game-rules";
import { PACK_UNLOCK_RULES, effectivePackCost } from "../book-engine";
import useOffscreenPause from "../utils/useOffscreenPause";
import {
  getPackFoilUrl,
  getPackImageUrl,
  getWarmPackUrl,
  preloadPackArt,
} from "../utils/opening-assets";
import useSpringTilt from "../utils/useSpringTilt";
import { ILLUSTRATED_CARD_BACK_URL } from "../card-frames";
import { playClick, playHoverTick } from "../utils/sound";
import "../styles/shop-art.css";
import "../styles/shop.css";

import { Coin } from "./Coin";
export { Coin };

const PACK_PHASE = {
  starter: 0.6,
  "milestone-passbook": 0.9,
  "milestone-dice": 1.6,
  spell: 0.2,
  relic: 2.1,
  adventure: 4.0,
  wilds: 3.1,
  dorias: 1.7,
  rare: 1.2,
};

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
  tearProgress = 0,
  tearDir = 1,
  interactive = true,
}) {
  const { ref, handlers } = useSpringTilt({
    enabled: interactive && !torn && !charging,
    maxTilt: large ? 16 : 14,
    idleWobble: !torn && !charging && tearProgress === 0,
    baseOpacity: large ? 0.52 : 0.36,
    phase: PACK_PHASE[id] ?? 0,
  });

  const artId = packArtId(id);
  const packUrl = getPackImageUrl(artId);
  const imgRef = useRef(null);
  const [print, setPrint] = useState(() => {
    const warm = getWarmPackUrl(artId);
    return warm ? { id: artId, url: warm } : null;
  });

  useEffect(() => {
    const warm = getWarmPackUrl(artId);
    if (warm) {
      setPrint({ id: artId, url: warm });
    } else {
      void preloadPackArt(artId, "high").then((img) => {
        if (img) setPrint((cur) => (cur?.id === artId ? cur : { id: artId, url: packUrl }));
      });
    }
  }, [artId, packUrl]);

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      setPrint({ id: artId, url: img.currentSrc || packUrl });
    }
  }, [artId, packUrl]);

  const mask = print?.id === artId ? print.url : null;
  const tension = Math.max(0, Math.min(1, tearProgress));
  const splitPct = `${(tension * 100).toFixed(1)}%`;

  return (
    <div
      ref={ref}
      {...handlers}
      data-printed={Boolean(mask)}
      className={[
        "pack-stage",
        "shop-art-v3",
        id,
        large ? "large" : "",
        charging ? "is-pack-charging" : "",
        compressing ? "is-pack-compressing" : "",
        torn ? "torn" : "",
        tension > 0.02 && !charging ? "is-tearing" : "",
        tearDir < 0 ? "dir-rtl" : "dir-ltr",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        "--wrapper-mask": mask ? `url("${mask}")` : undefined,
        "--foil-mask": `url("${getPackFoilUrl(artId)}")`,
        "--tear-progress": tension.toFixed(4),
        "--tear-pct": splitPct,
        ...(large ? { "--tear-body-clip": tearEdge(artId).body, "--tear-strip-clip": tearEdge(artId).strip } : null),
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
          {/* Card stack inside the pouch: hidden behind the print, peeks over the
              torn lip while charging and rises out on burst (backs only — no spoilers). */}
          {large && (
            <div className="packet-cards" aria-hidden="true" style={{ "--card-back": `url("${ILLUSTRATED_CARD_BACK_URL}")` }}>
              <i /><i /><i />
            </div>
          )}
          {/* Lower / Main Body of Foil Pack */}
          <div className="packet-body-layer">
            <img
              ref={imgRef}
              className="packet"
              src={packUrl}
              fetchPriority="high"
              onLoad={(event) => setPrint({ id: artId, url: event.currentTarget.currentSrc || packUrl })}
              alt={(series[id]?.title || "卡包") + "包装正面"}
              draggable="false"
              decoding="async"
            />
            <span aria-hidden="true" className="packet-pillow" />
            <span aria-hidden="true" className="packet-holo" />
            <span aria-hidden="true" className="packet-glitter" />
            <span aria-hidden="true" className="packet-foil-sheen" />
            <span aria-hidden="true" className="packet-foil-prism" />
            <span aria-hidden="true" className="packet-foil-glare" />
          </div>

          {/* Top Crimped Rip Strip (peels dynamically as tearProgress 0 -> 1, flies away when torn) */}
          {large && (
            <div className="packet-top-strip" aria-hidden="true">
              <img
                className="packet packet-top-img"
                src={packUrl}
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
                {!torn && !charging && tension < 0.04 && (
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

const railLabels = {
  relic: "主线",
  adventure: "冒险",
  wilds: "生态",
  dorias: "奇运",
  rare: "稀有",
  spell: "咒语",
};

/* Packs that are open from the very first visit (used when the session has no
 * book state yet, so locked packs never leak into the rail). */
const STARTER_PACK_IDS = Object.values(PACK_UNLOCK_RULES)
  .filter((rule) => rule.starterUnlocked)
  .map((rule) => rule.id);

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
        <>
          <em className="pack-cost-strike">{cost}</em>0
        </>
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

export default function PackCounter({
  packs,
  coins,
  busy,
  pendingId,
  buy,
  preview,
  unlockedPacks = null,
  freePacks = null,
  discountRate = 0,
  revealReady = true,
}) {
  const rootRef = useRef(null);
  const [selectedId, setSelectedId] = useState("relic");
  const [freshIds, setFreshIds] = useState(() => new Set());
  const [toastId, setToastId] = useState(null);
  useOffscreenPause(rootRef);

  const unlockedList = Array.isArray(unlockedPacks)
    ? unlockedPacks.map(String)
    : unlockedPacks instanceof Set
      ? Array.from(unlockedPacks, String)
      : null;
  const unlockedKey = unlockedList ? [...unlockedList].sort().join(",") : "";

  // Locked packs are hidden entirely: only unlocked ones (or packs without an
  // unlock rule) reach the rail, and the selection always falls back to one.
  const visiblePacks = useMemo(() => {
    const open = new Set(unlockedList ?? STARTER_PACK_IDS);
    return packs.filter((entry) => !PACK_UNLOCK_RULES[entry.id] || open.has(entry.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packs, unlockedKey]);
  const lockedCount = packs.length - visiblePacks.length;
  const pack = visiblePacks.find(({ id }) => id === selectedId) || visiblePacks[0];

  // Eagerly warm the wrappers the player can actually buy.
  useEffect(() => {
    visiblePacks.forEach((entry, idx) => {
      void preloadPackArt(packArtId(entry.id), idx === 0 ? "high" : "low");
    });
  }, [visiblePacks]);

  // One-time celebration for packs unlocked since the last visit.
  useEffect(() => {
    if (!unlockedList || !revealReady) return;
    const seen = readSeenPacks();
    const current = new Set(unlockedList);
    if (!seen) {
      writeSeenPacks(current);
      return;
    }
    const fresh = unlockedList.filter((id) => !seen.has(id) && packs.some((p) => p.id === id));
    if (fresh.length === 0) return;
    writeSeenPacks(new Set([...seen, ...current]));
    setFreshIds((cur) => new Set([...cur, ...fresh]));
    setToastId(fresh[fresh.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlockedKey, revealReady, packs]);

  useEffect(() => {
    if (!toastId) return undefined;
    const timer = window.setTimeout(() => setToastId(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toastId]);

  if (!pack) return null;
  const meta = series[pack.id] || { title: pack.name, tag: pack.name, desc: "" };
  const freeCount = Number(freePacks?.[pack.id] || 0);
  const discountedCost = effectivePackCost(pack.cost, discountRate);
  const chargeCost = freeCount > 0 ? 0 : discountedCost;
  const affordable = freeCount > 0 || coins >= chargeCost;
  const isFresh = freshIds.has(pack.id);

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
    buy(pack);
  };

  const buyLabel =
    pendingId === pack.id
      ? "正在取包…"
      : freeCount > 0
        ? `免费拆封 ×${freeCount}`
        : affordable
          ? "购买拆封"
          : "金币不足";

  return (
    <div ref={rootRef} className={`pack-counter pk-${pack.id}`} data-series={pack.id}>
      <div className="pack-rail" role="group" aria-label="选择卡包">
        {visiblePacks.map((entry) => {
          const entryMeta = series[entry.id] || { title: entry.name };
          const entryFree = Number(freePacks?.[entry.id] || 0);
          const fresh = freshIds.has(entry.id);
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={entry.id === pack.id}
              aria-label={"选择" + entryMeta.title + (fresh ? "（新解锁）" : "")}
              className={`pack-choice pk-${entry.id}${fresh ? " is-fresh" : ""}`}
              disabled={busy}
              onPointerEnter={() => { void preloadPackArt(packArtId(entry.id), "high"); }}
              onFocus={() => { void preloadPackArt(packArtId(entry.id), "high"); }}
              onClick={() => select(entry.id)}
            >
              <span className="pack-choice-thumb" aria-hidden="true">
                <img src={getPackImageUrl(packArtId(entry.id), 128)} alt="" width="42" height="60" decoding="async" />
              </span>
              <span className="pack-choice-text">
                <b className="pack-choice-long">{entryMeta.title}</b>
                <b className="pack-choice-short">{railLabels[entry.id] || entryMeta.title}</b>
                {entryFree > 0 ? (
                  <small className="pack-free-dot">免费 ×{entryFree}</small>
                ) : (
                  <small>{entry.cardsPerPack} 张 / 包</small>
                )}
              </span>
              {fresh && <span className="pack-new-sticker" aria-hidden="true">NEW</span>}
            </button>
          );
        })}
        {lockedCount > 0 && (
          <div
            className="pack-choice pack-mystery"
            role="note"
            aria-label={`还有 ${lockedCount} 种卡包待解锁，继续冒险解锁更多卡包`}
            title="继续冒险，解锁更多卡包"
          >
            <span className="pack-mystery-art" aria-hidden="true">?</span>
            <span className="pack-choice-text">
              <b className="pack-choice-long">继续冒险，解锁更多</b>
              <b className="pack-choice-short">待解锁</b>
              <small>还有 {lockedCount} 种卡包</small>
            </span>
          </div>
        )}
      </div>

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

        {toastId && freshIds.has(toastId) && (
          <button type="button" className="counter-unlock-toast" onClick={() => select(toastId)}>
            <span className="gi-eyebrow">NEW PACK</span>
            <b>新卡包到货 · {series[toastId]?.title || "神秘卡包"}</b>
          </button>
        )}

        <div className="counter-well">
          <span className="cs-mat" aria-hidden="true" />
          <button
            type="button"
            className={"counter-pack" + (isFresh ? " is-fresh" : "")}
            key={pack.id}
            disabled={busy || !affordable}
            aria-label={`购买并拆封${meta.title}，${chargeCost} 金币`}
            onClick={purchase}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") playHoverTick(); }}
          >
            <PackArt id={pack.id} />
          </button>
        </div>

        <section className="pack-offer gi-paper" aria-label={meta.title}>
          <div className="pack-idline">
            <span className="pack-en">{meta.en || "BOOSTER"}</span>
            <span className="pack-tag-chip">{pack.id === "relic" ? "主线 · 指定口袋" : meta.tag}</span>
          </div>
          <h3>{meta.title}</h3>
          <p className="pack-description">{meta.desc}</p>
          <div className="pack-facts">
            <span><Layers3 size={14} strokeWidth={2.2} /> 每包 {pack.cardsPerPack} 张</span>
            <span><Sparkles size={14} strokeWidth={2.2} /> 异画 {Number((pack.altChance * 100).toFixed(1))}%</span>
          </div>

          <button
            type="button"
            className={"gi-btn gi-btn--lg counter-buy" + (freeCount > 0 ? " gi-btn--leaf" : "")}
            onClick={purchase}
            disabled={busy || !affordable}
          >
            <span className="counter-buy-label">{buyLabel}</span>
            <PackPrice cost={pack.cost} discountedCost={discountedCost} freeCount={freeCount} />
          </button>

          <button
            type="button"
            className="counter-pool"
            aria-label={"查看" + meta.title + "卡池"}
            onClick={() => { playClick(); preview(pack); }}
          >
            <Eye size={15} strokeWidth={2.2} /> 卡池与概率
          </button>
        </section>
      </div>
    </div>
  );
}
