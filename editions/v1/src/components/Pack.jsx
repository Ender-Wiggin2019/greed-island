import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { assetUrl } from "../../../../shared/pwa/assets.js";
import { Eye, Layers3, ShoppingBag, Sparkles } from "lucide-react";
import { series } from "../game";
import { packArtId } from "../game-rules";
import {
  getPackImageUrl,
  getWarmPackUrl,
  preloadPackArt,
} from "../utils/opening-assets";
import useSpringTilt from "../utils/useSpringTilt";
import { playClick, playHoverTick } from "../utils/sound";
import "../styles/shop-art.css";

export const Coin = ({ size = "md" }) => (
  <span className={"coin coin-" + size} aria-label="金币">
    <img className="coin-art" src="/art/icons/coin.webp" alt="" aria-hidden="true" />
  </span>
);

const PACK_PHASE = {
  starter: 0.6,
  "milestone-passbook": 0.9,
  "milestone-dice": 1.6,
  spell: 0.2,
  relic: 2.1,
  adventure: 4.0,
  rare: 1.2,
};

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
        "--tear-progress": tension.toFixed(4),
        "--tear-pct": splitPct,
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
      <div className="stage-stars" aria-hidden="true">
        ✧
      </div>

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
              src={packUrl}
              fetchPriority="high"
              onLoad={(event) => setPrint({ id: artId, url: event.currentTarget.currentSrc || packUrl })}
              alt={(series[id]?.title || "卡包") + "烫金封装"}
              draggable="false"
              decoding="async"
            />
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

const railLabels = { relic: "主线", adventure: "冒险", rare: "稀有", spell: "咒语" };

export default function PackCounter({ packs, coins, busy, pendingId, buy, preview }) {
  const [selectedId, setSelectedId] = useState("relic");
  const pack = packs.find(({ id }) => id === selectedId) || packs[0];

  // Eagerly warm all 4 pack wrappers as soon as the counter renders so switching or opening is 0ms!
  useEffect(() => {
    packs.forEach((entry, idx) => {
      void preloadPackArt(entry.id, idx === 0 ? "high" : "low");
    });
  }, [packs]);

  if (!pack) return null;
  const meta = series[pack.id];
  const affordable = coins >= pack.cost;
  const purchase = () => {
    if (busy || !affordable) return;
    playClick();
    buy(pack);
  };

  return (
    <div className="pack-counter" data-series={pack.id}>
      <div className="pack-rail" role="group" aria-label="选择卡包">
        {packs.map((entry) => (
          <button key={entry.id} type="button" aria-pressed={entry.id === pack.id}
            aria-label={"选择" + series[entry.id].title}
            className="pack-choice" disabled={busy}
            onPointerEnter={() => { void preloadPackArt(entry.id, "high"); }}
            onFocus={() => { void preloadPackArt(entry.id, "high"); }}
            onClick={() => { if (entry.id !== pack.id) { playClick(); setSelectedId(entry.id); } }}>
            <img src={assetUrl(`/art/shop-v3/${entry.id}-128.webp`)} alt="" width="42" height="60" />
            <span className="pack-choice-text">
              <b className="pack-choice-long">{series[entry.id].title}</b>
              <b className="pack-choice-short">{railLabels[entry.id]}</b>
              <small>{entry.cardsPerPack} 张</small>
            </span>
          </button>
        ))}
      </div>

      <div className="counter-well">
        <button type="button" className="counter-pack" key={pack.id}
          disabled={busy || !affordable} aria-label={`取出${meta.title}，撕开时支付 ${pack.cost} 金币`}
          onClick={purchase} onPointerEnter={(event) => { if (event.pointerType === "mouse") playHoverTick(); }}>
          <PackArt id={pack.id} />
        </button>
      </div>

      <section className="pack-offer" aria-label={meta.title}>
        <div className="pack-idline">{pack.id === "relic" ? "主线 · 指定口袋" : meta.tag}</div>
        <h3>{meta.title}</h3>
        <p className="pack-description">{meta.desc}</p>
        <div className="pack-facts">
          <span><Layers3 size={15} /> 每包 {pack.cardsPerPack} 张</span>
          <span><Sparkles size={15} /> 异画 {Number((pack.altChance * 100).toFixed(1))}%</span>
        </div>
        <button type="button" className="buy counter-buy" onClick={purchase} disabled={busy || !affordable}>
          <ShoppingBag size={16} />
          <span>{pendingId === pack.id ? "正在取包…" : affordable ? "取出卡包" : "金币不足"}</span>
          <span className="button-cost"><Coin size="sm" />{pack.cost}</span>
        </button>
        <button type="button" className="counter-pool" aria-label={"查看" + meta.title + "卡池"}
          onClick={() => { playClick(); preview(pack); }}><Eye size={15} /> 查看卡池与概率</button>
      </section>
    </div>
  );
}
