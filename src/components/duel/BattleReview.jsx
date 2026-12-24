import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { CoinText } from "../CoinText";

function speakerLabel(who, labels = {}) {
  if (who === "you") return labels.you || "你";
  if (who === "npc") return labels.npc || "对手";
  return labels.sys || "战报";
}

export function BattleReview({ lines = [], title = "战斗回顾", subtitle = "按时间顺序查看本场战报。", onClose, labels }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose]);
  const safeLines = Array.isArray(lines) ? lines.filter((line) => line && line.text) : [];
  return (
    <div
      className="ds-history-veil"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <section className="ds-history gi-paper">
        <header className="ds-history-head">
          <div>
            <h2>{title}</h2>
            <small>{subtitle}</small>
          </div>
          <button ref={closeRef} type="button" className="ds-history-close" onClick={onClose}>
            <X size={14} aria-hidden="true" />
            <span>返回战场</span>
          </button>
        </header>
        <div className="ds-history-log" role="log" aria-live="polite">
          {safeLines.length > 0 ? (
            safeLines.map((line, index) => {
              const who = line.who === "you" || line.who === "npc" ? line.who : "sys";
              return (
                <div className={`ds-history-row is-${who}`} key={`${index}-${who}-${line.text}`}>
                  <span className="ds-history-speaker">{line.speaker || speakerLabel(who, labels)}</span>
                  <div className="ds-history-bubble"><CoinText text={line.text} /></div>
                </div>
              );
            })
          ) : (
            <p className="ds-history-empty">本场还没有可回顾的战报。</p>
          )}
        </div>
        <footer className="ds-history-foot">战报会保留本场最近 24 条记录。</footer>
      </section>
    </div>
  );
}
