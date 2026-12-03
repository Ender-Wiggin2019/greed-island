import React from "react";
import { Eye, Layers3, ShoppingBag, Sparkles } from "lucide-react";
import { series } from "../game";
import useSpringTilt from "../utils/useSpringTilt";
import { playClick, playHoverTick } from "../utils/sound";
import "../styles/shop-art.css";

export const Coin = ({ size = "md" }) => (
  <span className={"coin coin-" + size} aria-label="金币">
    <img className="coin-art" src="/art/icons/coin.webp" alt="" aria-hidden="true" />
  </span>
);

const PACK_PHASE = { spell: 0.2, relic: 2.1, adventure: 4.0 };
const packSrcSet = (id) =>
  [384, 640, 1024]
    .map((width) => "/art/shop-v2/" + id + "-" + width + ".webp " + width + "w")
    .join(", ");

export function PackArt({
  id,
  large = false,
  torn = false,
  tearProgress = 0,
  tearDir = 1,
  interactive = true,
}) {
  const { ref, handlers } = useSpringTilt({
    enabled: interactive && !torn,
    maxTilt: large ? 16 : 14,
    idleWobble: !torn && tearProgress === 0,
    baseOpacity: large ? 0.52 : 0.36,
    phase: PACK_PHASE[id] ?? 0,
  });

  const tension = Math.max(0, Math.min(1, tearProgress));
  const splitPct = `${(tension * 100).toFixed(1)}%`;

  return (
    <div
      ref={ref}
      {...handlers}
      className={[
        "pack-stage",
        "shop-art-v2",
        id,
        large ? "large" : "",
        torn ? "torn" : "",
        tension > 0.02 ? "is-tearing" : "",
        tearDir < 0 ? "dir-rtl" : "dir-ltr",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        "--tear-progress": tension.toFixed(4),
        "--tear-pct": splitPct,
      }}
    >
      <div className="pack-backdrop-aura" aria-hidden="true" />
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
              className="packet"
              src={"/art/shop-v2/" + id + ".webp"}
              srcSet={packSrcSet(id)}
              sizes={large ? "min(360px, 84vw)" : "(max-width: 760px) 84vw, 30vw"}
              alt={series[id]?.title + "烫金封装"}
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
                src={"/art/shop-v2/" + id + ".webp"}
                srcSet={packSrcSet(id)}
                sizes="min(360px, 84vw)"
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

export default function Pack({ pack, buy, preview, busy, pending, coins }) {
  const s = series[pack.id];
  const affordable = coins >= pack.cost;

  return (
    <article
      className={
        "product shop-art-v2 " + pack.id + (affordable ? "" : " unaffordable")
      }
      onMouseEnter={() => playHoverTick()}
    >
      <div className="product-frame-corner tl" aria-hidden="true" />
      <div className="product-frame-corner tr" aria-hidden="true" />
      <div className="product-frame-corner bl" aria-hidden="true" />
      <div className="product-frame-corner br" aria-hidden="true" />

      <div
        className="product-visual"
        onClick={() => {
          if (!busy && affordable) {
            playClick();
            buy(pack);
          }
        }}
        role="button"
        tabIndex={-1}
        aria-label={"开启" + s.title}
      >
        <PackArt id={pack.id} />
        <span className="pack-tag">
          <i />
          {s.tag}
        </span>
        <span className="pack-count">
          <Layers3 size={13} /> {pack.cardsPerPack} 张
        </span>
        <span className="pack-alt-rate" title="每张卡独立判定全幅异画概率">
          <Sparkles size={11} /> 异画 {Number((pack.altChance * 100).toFixed(1))}%
        </span>
      </div>

      <div className="product-body">
        <div className="series-label">
          <i />
          {s.en}
        </div>
        <h3>{s.title}</h3>
        <p>{s.desc}</p>
        <div className="product-actions">
          <button
            className="buy"
            onClick={() => {
              playClick();
              buy(pack);
            }}
            disabled={busy || !affordable}
          >
            <ShoppingBag size={16} />
            <span>
              {pending ? "正在取包…" : !affordable ? "金币不足" : "购买拆封"}
            </span>
            <span className="button-cost">
              <Coin size="sm" />
              {pack.cost}
            </span>
          </button>
          <button
            className="pool-btn"
            aria-label={"查看" + s.title + "卡池"}
            title="查看卡池与概率"
            onClick={() => {
              playClick();
              preview(pack);
            }}
          >
            <Eye size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}
