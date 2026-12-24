import React, { useEffect, useRef } from "react";
import { Crosshair, Info, Shield, X } from "lucide-react";
import { AlertComicGlyph, BattleStatusGlyph, IntentGlyph } from "../IslandGlyphs.jsx";

function StatusIcon({ status, size = 14 }) {
  switch (status?.id) {
    case "alert":
      return <AlertComicGlyph level={Math.max(0, Math.min(3, Number(status.count) || 0))} size={size} />;
    case "stunned":
      return <IntentGlyph kind="stunned" size={size} />;
    case "pinned":
      return <Crosshair size={size} aria-hidden="true" />;
    case "charged":
      return <IntentGlyph kind="charge" size={size} />;
    case "aimed":
      return <IntentGlyph kind="peek" size={size} />;
    case "decoy":
      return <Shield size={size} aria-hidden="true" />;
    case "npcWall":
      return <BattleStatusGlyph kind="wall" size={size} />;
    default:
      return <BattleStatusGlyph kind={status?.id || "shield"} size={size} />;
  }
}

export function BattleStatusList({ statuses = [], side = "player", ariaLabel, onSelect, compact = false }) {
  if (!Array.isArray(statuses) || statuses.length === 0) return null;
  const label = ariaLabel || (side === "npc" ? "对手状态" : "我方状态");
  return (
    <ul className={`battle-status-list is-${side}${compact ? " is-compact" : ""}`} aria-label={label}>
      {statuses.map((status) => {
        const count = Number(status.count) || 0;
        const quantity = status.id === "alert" && status.max ? `${count}/${status.max}` : count > 0 && status.unit ? `${count}${status.unit}` : "";
        return (
          <li key={status.id}>
            <button
              type="button"
              className={`battle-status-chip status-${status.id}`}
              title={`${status.label}：${status.detail}`}
              aria-label={`${status.label}${quantity ? `，${quantity}` : ""}。${status.detail}`}
              onClick={() => onSelect?.(status)}
            >
              <StatusIcon status={status} />
              <span>{status.label}</span>
              {quantity && <b>{quantity}</b>}
              <Info size={11} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function BattleStatusDetails({ status, onClose, sideLabel = "战斗状态" }) {
  const closeRef = useRef(null);
  useEffect(() => {
    if (!status) return undefined;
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
  }, [status, onClose]);

  if (!status) return null;
  const count = Number(status.count) || 0;
  const quantity = status.id === "alert" && status.max ? `${count} / ${status.max} ${status.unit}` : count > 0 && status.unit ? `${count} ${status.unit}` : "";
  return (
    <div
      className="battle-status-detail-veil"
      role="dialog"
      aria-modal="true"
      aria-label={`${sideLabel}：${status.label}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <section className="battle-status-detail gi-paper">
        <header>
          <div className="battle-status-detail-title">
            <span className={`battle-status-detail-icon status-${status.id}`}><StatusIcon status={status} size={18} /></span>
            <div>
              <small>{sideLabel}</small>
              <h3>{status.label}</h3>
            </div>
          </div>
          <button ref={closeRef} type="button" className="gi-icon-btn" aria-label="关闭状态说明" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        {quantity && <p className="battle-status-detail-count">当前 {quantity}</p>}
        <p className="battle-status-detail-short">{status.short}</p>
        <p className="battle-status-detail-copy">{status.detail}</p>
        {status.source && <p className="battle-status-detail-source">来源：{status.source}</p>}
      </section>
    </div>
  );
}

export function BattleStateCard({ state, className = "" }) {
  if (!state) return null;
  return (
    <article className={`battle-state-card ${className}`.trim()}>
      <div className="battle-state-card-head">
        <StatusIcon status={state} size={16} />
        <h3>{state.label}</h3>
      </div>
      <p>{state.short}</p>
      <small>{state.detail}</small>
    </article>
  );
}
