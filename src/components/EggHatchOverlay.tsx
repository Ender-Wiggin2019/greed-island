import React, { useEffect, useRef } from "react";
import CardImage from "./CardImage.jsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { useI18n } from "../i18n/react.jsx";
import { acquireScrollLock } from "../utils/scroll-lock.js";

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
 * and 007 怀孕之石. Uses native Top-Layer `<dialog>.showModal()` so it never gets trapped
 * inside `<main>` behind `.topbar` or `.tabbar`.
 */
export default function EggHatchOverlay({ event, onClose }: EggHatchOverlayProps) {
  const { t, tx, cardNameById } = useI18n();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!event) return undefined;
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    const release = acquireScrollLock();
    return () => {
      if (el?.open) el.close();
      release();
    };
  }, [event]);

  if (!event) return null;

  const displayCardId = event.hatchedKind === "birth_card" && event.bornCardId ? event.bornCardId : event.cardId;
  const card = getCatalogCard(displayCardId) ?? { id: displayCardId, name: displayCardId };
  const localizedName = cardNameById(card.id, card.name);

  return (
    <dialog
      ref={dialogRef}
      className="gi-hatch-dialog"
      aria-label={t("破壳觉醒演出")}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current?.();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="gi-hatch-stage">
        <div className="gi-hatch-rays" aria-hidden="true" />
        <div className="gi-hatch-card-wrap">
          <CardImage card={card} variant="normal" className="gi-hatch-card-img" />
          <div className="gi-hatch-crack-flash" aria-hidden="true" />
        </div>
        <span className="gi-hatch-kicker">
          {event.hatchedKind === "birth_card" ? t("秘石破光 · 诞下新卡") : t("蛋壳裂开 · 大师觉醒")}
        </span>
        <h3 className="gi-hatch-title">
          {event.hatchedKind === "birth_card"
            ? t("「{name}」", { name: localizedName })
            : event.awakeLabel
              ? tx(event.awakeLabel)
              : localizedName}
        </h3>
        <p className="gi-hatch-desc">
          {event.hatchedKind === "birth_card"
            ? t("新卡已收进图鉴，怀孕之石开始孕育下一张。")
            : event.awakeDetail
              ? tx(event.awakeDetail)
              : t("祝福永久生效，只要它留在 Book! 里。")}
        </p>
        {event.hatchedKind === "master_egg" && event.awakeDetail && (
          <small style={{ color: "var(--on-night-3)", fontSize: 12, marginTop: -6 }}>
            {t("放在 Book! 出战页中持续生效")}
          </small>
        )}
        <button type="button" className="gi-btn" onClick={onClose}>
          {t("收入囊中")}
        </button>
      </div>
    </dialog>
  );
}
