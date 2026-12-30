import React from "react";
import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import {
  buildCardGrowthLadder,
  getCardGrowthSpec,
} from "../cards/core/growth-curves.ts";
import { CoinText } from "./CoinText.jsx";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface CardGrowthLadderProps {
  cardId: string;
  currentLevel: number;
  /** True for unhatched Master Eggs (037-045) before hatching */
  unhatchedEgg?: boolean;
  /** Light surface (CardDetail paper) vs Dark surface (CardInspector drawer) */
  theme?: "light" | "dark";
}

/**
 * Shared growth transparency block for CardDetail & Book! CardInspector:
 *  - Shows concise "下一级预览" (next level's exact numerical jump)
 *  - Highlights Lv.Max exclusive unlock when present
 *  - Offers a collapsible <details> full level ladder (Lv.1 .. Lv.Max)
 */
export default function CardGrowthLadder({
  cardId,
  currentLevel,
  unhatchedEgg = false,
  theme = "light",
}: CardGrowthLadderProps) {
  const { t, tx } = useI18n();
  const id = String(cardId || "");
  const spec = getCardGrowthSpec(id);
  if (!spec) return null;

  const ladder = buildCardGrowthLadder(id);
  const currentRow = unhatchedEgg ? null : ladder.find((r) => r.level === currentLevel) ?? ladder[0] ?? null;
  const nextRow = unhatchedEgg ? null : ladder.find((r) => r.level === currentLevel + 1) ?? null;
  const maxed = !unhatchedEgg && currentLevel >= spec.maxLevel;

  return (
    <div className={`gi-gl-box is-${theme}`}>
      {unhatchedEgg ? (
        <div className="gi-gl-next">
          <span className="gi-gl-tag">{t("孵化后成长")}</span>
          <span className="gi-gl-next-text">
            {t("攒满 {need} 点经验即可破壳，觉醒后可升至 Lv.{max}。", { need: spec.hatchExp, max: spec.maxLevel })}
          </span>
        </div>
      ) : nextRow ? (
        <div className="gi-gl-next">
          <span className="gi-gl-tag">{t("下一级 Lv.{lv}", { lv: nextRow.level })}</span>
          <span className="gi-gl-next-text">
            {currentRow && currentRow.valueText !== nextRow.valueText ? (
              <>
                <span>{tx(spec.statLabel)}：</span>
                <span>{tx(currentRow.valueText)}</span>
                <ArrowRight size={12} style={{ display: "inline", verticalAlign: "-1px", marginInline: 4 }} aria-hidden="true" />
                <strong>{tx(nextRow.valueText)}</strong>
              </>
            ) : (
              <CoinText text={tx(nextRow.effectLine)} />
            )}
          </span>
          {nextRow.maxUnlock && (
            <small className="gi-gl-unlock">
              <Sparkles size={11} aria-hidden="true" />
              <span>{t("满级解锁：{note}", { note: tx(nextRow.maxUnlock) })}</span>
            </small>
          )}
        </div>
      ) : maxed && spec.maxLevelUnlock ? (
        <div className="gi-gl-next is-max">
          <span className="gi-gl-tag is-max">
            <Sparkles size={11} aria-hidden="true" /> {t("满级特权")}
          </span>
          <span className="gi-gl-next-text">{tx(spec.maxLevelUnlock)}</span>
        </div>
      ) : null}

      {ladder.length > 1 && (
        <details className="gi-gl-details">
          <summary className="gi-gl-summary">
            <span>{t("查看全等级数值（Lv.1–Lv.{max}）", { max: spec.maxLevel })}</span>
            <ChevronDown size={14} className="gi-gl-chev" aria-hidden="true" />
          </summary>
          <ol className="gi-gl-list">
            {ladder.map((row) => {
              const isCurrent = !unhatchedEgg && row.level === currentLevel;
              const isReached = !unhatchedEgg && row.level <= currentLevel;
              const isTop = row.level >= spec.maxLevel;
              return (
                <li
                  key={row.level}
                  className={
                    "gi-gl-row" +
                    (isCurrent ? " is-current" : "") +
                    (isReached ? " is-reached" : "") +
                    (isTop ? " is-top" : "")
                  }
                >
                  <span className="gi-gl-lv">
                    <b>Lv.{row.level}</b>
                    {row.level === 1 ? (
                      <small>{spec.hatchExp > 0 ? t("破壳") : t("初始")}</small>
                    ) : (
                      <small>{t("累计 {n} 经验", { n: row.totalExp })}</small>
                    )}
                  </span>
                  <span className="gi-gl-val">
                    <CoinText text={tx(row.effectLine)} />
                    {row.maxUnlock && (
                      <em className="gi-gl-row-unlock">
                        {t("满级特权 · {note}", { note: tx(row.maxUnlock) })}
                      </em>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </div>
  );
}
