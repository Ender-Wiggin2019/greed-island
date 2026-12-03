import React from "react";
import { Sparkles, Diamond } from "lucide-react";
import { typeName } from "../game";
import CardImage from "./CardImage";
export default function CardFace({ card, variant = "normal", tilt = false }) {
  const full = variant === "alt";
  function aim(e) {
    if (!tilt || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const el = e.currentTarget,
      box = el.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width,
      y = (e.clientY - box.top) / box.height;
    el.style.setProperty("--rx", (0.5 - y) * 10 + "deg");
    el.style.setProperty("--ry", (x - 0.5) * 12 + "deg");
    el.style.setProperty("--mx", x * 100 + "%");
    el.style.setProperty("--my", y * 100 + "%");
  }
  function reset(e) {
    for (const key of ["--rx", "--ry", "--mx", "--my"])
      e.currentTarget.style.removeProperty(key);
  }
  return (
    <article
      className={"cardface " + (full ? "full " : "normal ") + card.type}
      onPointerMove={aim}
      onPointerLeave={reset}
    >
      <CardImage
        key={card.id + variant}
        className="card-art"
        card={card}
        variant={variant}
      />
      <div className="face-top">
        <b>{card.number}</b>
        <span>
          {card.rank}
          {card.limit == null
            ? card.limitText === "∞"
              ? " · ∞"
              : ""
            : " · " + card.limit}
        </span>
      </div>
      <div className="face-label">
        <small>
          {full ? <Sparkles size={12} /> : <Diamond size={11} />}{" "}
          {full ? "全幅异画" : typeName[card.type]}
        </small>
        <strong>{card.name}</strong>
        <i lang="en">{card.en}</i>
        {!full && <span className="face-effect">{card.description}</span>}
      </div>
      <div className="foil-layer" aria-hidden="true" />
    </article>
  );
}
