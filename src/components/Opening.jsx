import React, { useRef, useState } from "react";
import { ChevronsRight, Sparkles } from "lucide-react";
import Dialog from "./Dialog";
import CardFace from "./CardFace";
import { PackArt } from "./Pack";
import { series } from "../game";
export default function Opening({ opening, byId, onClose }) {
  const id = opening.pack.id;
  const [step, setStep] = useState("sealed"),
    [shown, setShown] = useState([]);
  const start = useRef(null),
    timer = useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const revealAll = () => setShown(opening.cards.map((_, i) => i));
  function tear() {
    if (step !== "sealed" || timer.current) return;
    setStep("tearing");
    timer.current = setTimeout(
      () => setStep("cards"),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650,
    );
  }
  const done = shown.length === opening.cards.length;
  return (
    <Dialog
      title={series[id].title}
      wide={step === "cards"}
      onClose={onClose}
      footer={
        step === "cards" ? (
          <>
            <span className="muted">
              {shown.length} / {opening.cards.length} 已揭示
            </span>
            <button className="gold-btn" onClick={done ? onClose : revealAll}>
              {done ? "收好卡牌" : "全部翻开"}
            </button>
          </>
        ) : (
          <button
            disabled={step !== "sealed"}
            className="gold-btn"
            onClick={tear}
          >
            撕开封口 <ChevronsRight size={16} />
          </button>
        )
      }
    >
      {step !== "cards" ? (
        <div
          className="open-stage"
          onPointerDown={(e) => {
            if (step !== "sealed" || !e.isPrimary) return;
            start.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (start.current == null || !e.isPrimary) return;
            const distance = Math.min(
              1,
              Math.abs(e.clientX - start.current) / 85,
            );
            e.currentTarget.style.setProperty(
              "--tear-progress",
              String(distance),
            );
            if (distance === 1) {
              start.current = null;
              tear();
            }
          }}
          onPointerUp={(e) => {
            if (
              start.current != null &&
              Math.abs(e.clientX - start.current) > 42
            )
              tear();
            start.current = null;
            e.currentTarget.style.removeProperty("--tear-progress");
          }}
          onPointerCancel={(e) => {
            start.current = null;
            e.currentTarget.style.removeProperty("--tear-progress");
          }}
        >
          <PackArt id={id} large torn={step === "tearing"} />
          <p>沿封口横向滑动，拆开卡包</p>
        </div>
      ) : (
        <div className="reveal-grid">
          {opening.cards.map((entry, i) => {
            const card = entry.name
                ? entry
                : byId.get(entry.id) || {
                    ...entry,
                    name: "未收录卡牌",
                    number: entry.id,
                  },
              up = shown.includes(i);
            return (
              <button
                key={i}
                disabled={up}
                className={"reveal " + (up ? "flipped" : "")}
                aria-label={up ? card?.name : "翻开第 " + (i + 1) + " 张卡"}
                onClick={() =>
                  setShown((prev) => (prev.includes(i) ? prev : [...prev, i]))
                }
              >
                {up && card ? (
                  <CardFace card={card} variant={entry.variant} tilt />
                ) : (
                  <div className="card-back">
                    <img src="/compass.svg" alt="" />
                    <b>GREED ISLAND</b>
                    <span>触碰翻开</span>
                  </div>
                )}
                {up && entry.variant === "alt" && (
                  <small className="alt-label">
                    <Sparkles size={14} /> 全幅异画
                  </small>
                )}
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
