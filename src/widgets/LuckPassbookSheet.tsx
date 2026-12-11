import React from "react";
import WidgetSheet from "./WidgetSheet.tsx";
import { PassbookMeter } from "./WidgetInstrument.tsx";
import { PassbookGlyph } from "../components/IslandGlyphs.jsx";
import { LUCK_TIERS, luckTierIndex } from "./widget-presentation.ts";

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
  const v = Math.max(0, Math.min(100, Math.floor(Number(luck) || 0)));
  const tierIdx = luckTierIndex(v);
  const tier = LUCK_TIERS[tierIdx];
  const next = LUCK_TIERS[tierIdx + 1];

  return (
    <WidgetSheet
      number="013"
      title="幸运存折"
      accent="sun"
      onClose={onClose}
      className="gi-pbsheet"
      footer={
        <button type="button" className="gi-btn gi-btn--paper gi-wsheet-cta" onClick={onClose}>
          合上存折
        </button>
      }
    >
      <article className={"gi-passbook is-tier-" + tierIdx}>
        <header className="gi-passbook-head">
          <PassbookGlyph size={22} />
          <span className="gi-passbook-kicker">奇运积蓄 · 存折</span>
          {maxLevel > 1 && <span className="gi-passbook-lv">Lv.{level}</span>}
        </header>

        <div className="gi-passbook-balance">
          <span className="gi-passbook-num">{v}</span>
          <span className="gi-passbook-of">/100</span>
          <span className="gi-passbook-tier">
            <b>{tier.name}</b>
            <small>{tier.line}</small>
          </span>
        </div>

        <PassbookMeter luck={v} size="sheet" />

        <p className="gi-passbook-next">
          {next ? (
            <>
              再存 <b>{next.at - v}</b> 点进入「{next.name}」
            </>
          ) : (
            <>大吉降临 · 下次拆包必现 A 级以上或全幅异画</>
          )}
        </p>

        <ol className="gi-passbook-ledger">
          <li>
            <span className="gi-passbook-col">存入</span>
            <span>拆包没开出 S 级或全幅异画时，这份好运会存进存折。</span>
          </li>
          <li>
            <span className="gi-passbook-col is-sun">兑现</span>
            <span>存满 100 即「大吉降临」：下次拆包必现 A 级以上或全幅异画。</span>
          </li>
          <li>
            <span className="gi-passbook-col is-leaf">留底</span>
            <span>
              开出 S 级、全幅异画或兑现大吉后不会清零，至少从 <b>{floor}</b> 点重新积蓄{maxLevel > 1 && level < maxLevel ? "；存折升级后留得更多" : ""}。
            </span>
          </li>
        </ol>
      </article>
    </WidgetSheet>
  );
}
