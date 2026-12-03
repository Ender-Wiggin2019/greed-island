import React, { useState } from "react";
import { Eye, Layers3, ShoppingBag, Sparkles } from "lucide-react";
import { series } from "../game";
import { packArtId } from "../game-rules";
import useSpringTilt from "../utils/useSpringTilt";
import { playClick, playHoverTick } from "../utils/sound";
import "../styles/shop-art.css";

export const Coin = ({ size = "md" }) => (
  <span className={"coin coin-" + size} aria-label="金币">
    <img className="coin-art" src="/art/icons/coin.webp" alt="" aria-hidden="true" />
  </span>
);

const PACK_PHASE = { starter: 0.6, spell: 0.2, relic: 2.1, adventure: 4.0, rare: 1.2 };
const packSrcSet = (artId) =>
  [384, 640, 1024]
    .map((width) => "/art/shop-v3/" + artId + "-" + width + ".webp " + width + "w")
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

  const [print, setPrint] = useState(null);
  const artId = packArtId(id);
  const mask = print?.id === artId ? print.url : null;
  const sizes = large ? "(max-width: 600px) 62vw, 330px" : "(max-width: 600px) 48vw, 246px";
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
        torn ? "torn" : "",
        tension > 0.02 ? "is-tearing" : "",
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
              src={"/art/shop-v3/" + artId + ".webp"}
              srcSet={packSrcSet(artId)}
              sizes={sizes}
              onLoad={(event) => setPrint({ id: artId, url: event.currentTarget.currentSrc })}
              alt={(series[id]?.title || "卡包") + "烫金封装"}
              draggable="false"
              decoding="auto"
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
                src={"/art/shop-v3/" + artId + ".webp"}
                srcSet={packSrcSet(artId)}
                sizes={sizes}
                alt=""
                draggable="false"
                decoding="auto"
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

const railLabels = { relic: "主线", adventure: "冒险", rare: "稀有", spell: "咒语" };

export default function PackCounter({ packs, coins, busy, pendingId, buy, preview }) {
  const [selectedId, setSelectedId] = useState("relic");
  const pack = packs.find(({ id }) => id === selectedId) || packs[0];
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
            onClick={() => { if (entry.id !== pack.id) { playClick(); setSelectedId(entry.id); } }}>
            <img src={`/art/shop-v3/${entry.id}-128.webp`} alt="" width="42" height="60" />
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
          disabled={busy || !affordable} aria-label={`购买并拆封${meta.title}，${pack.cost} 金币`}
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
          <span>{pendingId === pack.id ? "正在取包…" : affordable ? "购买拆封" : "金币不足"}</span>
          <span className="button-cost"><Coin size="sm" />{pack.cost}</span>
        </button>
        <button type="button" className="counter-pool" aria-label={"查看" + meta.title + "卡池"}
          onClick={() => { playClick(); preview(pack); }}><Eye size={15} /> 查看卡池与概率</button>
      </section>
    </div>
  );
}
