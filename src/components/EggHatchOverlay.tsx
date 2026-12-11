import React, { useEffect } from "react";
import CardImage from "./CardImage.jsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";

export interface EggHatchEvent {
  cardId: string;
  hatchedKind: "master_egg" | "birth_card";
  awakeLabel?: string;
  awakeDetail?: string;
  bornCardId?: string;
}

export interface EggHatchOverlayProps {
  event: EggHatchEvent | null;
  onClose: () => void;
}

/**
 * Unified incubation crack & golden reveal animation shared by all 9 Master Eggs (037–045)
 * and 007 怀孕之石. Supports click-outside & Escape close (never traps the user).
 */
export default function EggHatchOverlay({ event, onClose }: EggHatchOverlayProps) {
  useEffect(() => {
    if (!event) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [event, onClose]);

  if (!event) return null;

  const displayCardId = event.hatchedKind === "birth_card" && event.bornCardId ? event.bornCardId : event.cardId;
  const card = getCatalogCard(displayCardId) ?? { id: displayCardId, name: displayCardId };

  return (
    <div
      className="gi-hatch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="破壳觉醒演出"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gi-hatch-stage">
        <div className="gi-hatch-rays" aria-hidden="true" />
        <div className="gi-hatch-card-wrap">
          <CardImage card={card} variant="normal" className="gi-hatch-card-img" />
          <div className="gi-hatch-crack-flash" aria-hidden="true" />
        </div>
        <span className="gi-hatch-kicker">
          {event.hatchedKind === "birth_card" ? "秘石破光 · 诞下新卡" : "蛋壳裂开 · 大师觉醒"}
        </span>
        <h3 className="gi-hatch-title">
          {event.hatchedKind === "birth_card" ? `「${card.name}」` : event.awakeLabel || card.name}
        </h3>
        <p className="gi-hatch-desc">
          {event.hatchedKind === "birth_card"
            ? "怀孕之石已完成本轮孕育并收入图鉴，现已自动开启新一轮蓄力！"
            : event.awakeDetail || "永久觉醒大师祝福，放入 Book! 即可生效。"}
        </p>
        <button type="button" className="gi-btn" onClick={onClose}>
          收入囊中
        </button>
      </div>
    </div>
  );
}
