import React from "react";
import { Eye, Layers3, ShoppingBag } from "lucide-react";
import { series } from "../game";
export const Coin = () => (
  <span className="coin" aria-label="金币">
    ✧
  </span>
);
export function PackArt({ id, large = false, torn = false }) {
  function reflect(event) {
    const stage = event.currentTarget;
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    stage.style.setProperty("--reflection-x", 20 + x * 60 + "%");
  }
  return (
    <div
      onPointerMove={reflect}
      className={
        "pack-stage " + id + (large ? " large" : "") + (torn ? " torn" : "")
      }
    >
      <div className="orbit orbit-1" />
      <div className="orbit orbit-2" />
      <div className="orbit orbit-3" />
      <div className="stage-stars" aria-hidden="true">
        ✧
      </div>
      <div className="wrapper-shadow" />
      <div className="packet-sleeve">
        <img
          className="packet"
          src={"/art/shop/" + id + ".webp"}
          alt={series[id].title + "烫金封装"}
          draggable="false"
        />
        <span aria-hidden="true" className="packet-glint" />
        {large && <span aria-hidden="true" className="tear-track" />}
        {torn && (
          <img
            className="packet torn-top"
            src={"/art/shop/" + id + ".webp"}
            alt=""
            draggable="false"
          />
        )}
      </div>
    </div>
  );
}
export default function Pack({ pack, buy, preview, busy, pending, coins }) {
  const s = series[pack.id];
  return (
    <article className={"product " + pack.id}>
      <div className="product-visual">
        <PackArt id={pack.id} />
        <span className="pack-tag">
          <i />
          {s.tag}
        </span>
        <span className="pack-count">
          <Layers3 size={14} /> {pack.cardsPerPack} 张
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
            onClick={() => buy(pack)}
            disabled={busy || coins < pack.cost}
          >
            <ShoppingBag size={16} />
            <span>
              {pending
                ? "购买中…"
                : coins < pack.cost
                  ? "金币不足"
                  : "购买开包"}
            </span>
            <span className="button-cost">
              <Coin />
              {pack.cost}
            </span>
          </button>
          <button
            className="pool-btn"
            aria-label={"查看" + s.title + "卡池"}
            title="查看卡池"
            onClick={() => preview(pack)}
          >
            <Eye size={19} />
          </button>
        </div>
      </div>
    </article>
  );
}
