import React from "react";
import WidgetSheet from "./WidgetSheet.tsx";
import { PassbookMeter } from "./WidgetInstrument.tsx";
import { PassbookGlyph } from "../components/IslandGlyphs.jsx";
import { LUCK_TIERS, luckTierIndex } from "./widget-presentation.ts";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface LuckPassbookSheetProps {
  luck: number;
  /** Points kept after 大吉 is cashed in (passbook level). */
  floor: number;
  level: number;
  maxLevel: number;
  onClose: () => void;
}

/**
 * № 013 幸运存折 — read-only bankbook page for 奇运积蓄. Opening it never
 * talks to the server and never saves anything.
 */
export default function LuckPassbookSheet({ luck, floor, level, maxLevel, onClose }: LuckPassbookSheetProps) {
  const { t, tx } = useI18n();
  const v = Math.max(0, Math.min(100, Math.floor(Number(luck) || 0)));
  const tierIdx = luckTierIndex(v);
  const tier = LUCK_TIERS[tierIdx];
  const next = LUCK_TIERS[tierIdx + 1];
  const nextParts = next
    ? t("再存 {need} 点进入「{name}」", { need: "\u0000", name: tx(next.name) }).split("\u0000")
    : null;
  const floorParts = t("开出 S 级、全幅异画或兑现大吉后不会清零，至少从 {floor} 点重新积蓄{suffix}。", {
    floor: "\u0000",
    suffix: maxLevel > 1 && level < maxLevel ? t("；存折升级后留得更多") : "",
  }).split("\u0000");

  return (
    <WidgetSheet
      number="013"
      title={t("幸运存折")}
      accent="sun"
      onClose={onClose}
      className="gi-pbsheet"
      footer={
        <button type="button" className="gi-btn gi-btn--paper gi-wsheet-cta" onClick={onClose}>
          {t("合上存折")}
        </button>
      }
    >
      <article className={"gi-passbook is-tier-" + tierIdx}>
        <header className="gi-passbook-head">
          <PassbookGlyph size={22} />
          <span className="gi-passbook-kicker">{t("奇运积蓄 · 存折")}</span>
          {maxLevel > 1 && <span className="gi-passbook-lv">Lv.{level}</span>}
        </header>

        <div className="gi-passbook-balance">
          <span className="gi-passbook-num">{v}</span>
          <span className="gi-passbook-of">/100</span>
          <span className="gi-passbook-tier">
            <b>{tx(tier.name)}</b>
            <small>{tx(tier.line)}</small>
          </span>
        </div>

        <PassbookMeter luck={v} size="sheet" />

        <p className="gi-passbook-next">
          {next && nextParts ? (
            <>
              {nextParts[0]}
              <b>{next.at - v}</b>
              {nextParts[1]}
            </>
          ) : (
            <>{t("大吉降临 · 下次拆包必现 A 级以上或全幅异画")}</>
          )}
        </p>

        <ol className="gi-passbook-ledger">
          <li>
            <span className="gi-passbook-col">{t("存入")}</span>
            <span>{t("拆包没开出 S 级或全幅异画时，这份好运会存进存折。")}</span>
          </li>
          <li>
            <span className="gi-passbook-col is-sun">{t("兑现")}</span>
            <span>{t("存满 100 即「大吉降临」：下次拆包必现 A 级以上或全幅异画。")}</span>
          </li>
          <li>
            <span className="gi-passbook-col is-leaf">{t("留底")}</span>
            <span>
              {floorParts[0]}
              <b>{floor}</b>
              {floorParts[1]}
            </span>
          </li>
        </ol>
      </article>
    </WidgetSheet>
  );
}
