import React, { useId } from "react";
import { FinaleGlyph, NenGlyph } from "./IslandGlyphs";
import { unseen } from "../../experiments/nen-arena/catchup.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import "../styles/nen-entry.css";

export default function NenArenaEntry({ profile, onOpen, compact = false }) {
  const { t } = useI18n();
  const titleId = useId();
  const done = profile?.done || [];
  const count = ["basics", "sight", "range"].filter((id) => done.includes(id)).length;
  const invitations = unseen(profile || {}).length;
  const label = invitations ? t("查收邀请") : done.length ? t("继续修行") : t("开始修行");
  const status = done.includes("arena") ? t("三人连擂已夺冠") : t("基础修行 {count}/3 课", { count });

  return (
    <section className={"nen-entry" + (compact ? " is-compact" : "")} aria-labelledby={titleId}>
      <span className="nen-entry-emblem" aria-hidden="true">
        <NenGlyph name="focus" size={compact ? 28 : 34} />
      </span>
      <div className="nen-entry-copy">
        <div className="nen-entry-title">
          <h2 id={titleId}>{t("念力修行")}</h2>
          {invitations > 0 ? (
            <span className="nen-entry-invite" role="status">
              <FinaleGlyph name="envelope" size={16} />
              {invitations === 1 ? t("新信笺") : t("{count} 封新信笺", { count: invitations })}
            </span>
          ) : done.length || !compact ? (
            <small>{status}</small>
          ) : null}
        </div>
        <p>
          {compact ? t("跟比司吉学读招，修行借牌不消耗库存。") : t("修行时可以借牌，旅途遇敌时可选「节奏迎战」。")}
        </p>
      </div>
      <button
        type="button"
        className="gi-btn gi-btn--sea nen-entry-cta"
        onClick={() => {
          playClick();
          onOpen();
        }}
      >
        {label}
        <NenGlyph name="next" size={15} />
      </button>
    </section>
  );
}
