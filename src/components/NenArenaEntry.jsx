import React, { useId, useState } from "react";
import { bossMedals as readBossMedals } from "../../experiments/nen-arena/achievements.js";
import { FinaleGlyph, NenGlyph } from "./IslandGlyphs";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import "../styles/nen-entry.css";

const LESSON_IDS = ["basics", "sight", "range"];

export default function NenArenaEntry({
  profile,
  onOpen,
  compact = false,
  arenaDuels = [],
  arenaBusy = false,
  duelGate = null,
  onAcceptDuel = null,
  arenaBattle = null,
  onResumeDuel = null,
}) {
  const { t, tx, lang } = useI18n();
  const titleId = useId();
  const [acceptingNpcId, setAcceptingNpcId] = useState(null);
  const [resumingBattle, setResumingBattle] = useState(false);
  const [duelError, setDuelError] = useState("");
  const safeProfile = profile && typeof profile === "object" ? profile : {};
  const done = Array.isArray(safeProfile.done) ? safeProfile.done : [];
  const lessonCount = LESSON_IDS.filter((id) => done.includes(id)).length;
  const medals = readBossMedals({
    ...safeProfile, done, wins: Array.isArray(safeProfile.wins) ? safeProfile.wins : [],
  }).filter((medal) => medal.earned);
  const duels = arenaDuels.filter((duel) => duel?.npcId);
  const gateAllowed = duelGate?.allowed === true;
  const gateReason = duelGate?.reason ? tx(duelGate.reason) : t("先准备一张可用的对决咒语，才能赴约。");
  const hasOpenHandler = typeof onOpen === "function";
  const hasAcceptHandler = typeof onAcceptDuel === "function";
  const hasResumeHandler = typeof onResumeDuel === "function";
  const hasArenaBattle = Boolean(arenaBattle && typeof arenaBattle === "object" && arenaBattle.name);

  async function acceptDuel(duel) {
    if (arenaBusy || acceptingNpcId || !gateAllowed || !hasAcceptHandler) return;
    playClick();
    setDuelError("");
    setAcceptingNpcId(duel.npcId);
    try {
      await onAcceptDuel(duel.npcId);
    } catch (error) {
      setDuelError(error?.message || t("这封邀请暂时无法接收，请稍后再试。"));
    } finally {
      setAcceptingNpcId(null);
    }
  }

  async function resumeDuel() {
    if (resumingBattle || !hasResumeHandler) return;
    playClick();
    setDuelError("");
    setResumingBattle(true);
    try {
      await onResumeDuel();
    } catch (error) {
      setDuelError(error?.message || t("这场对决暂时无法继续，请稍后再试。"));
    } finally {
      setResumingBattle(false);
    }
  }

  return (
    <section
      className={"nen-entry" + (compact ? " is-compact" : "")}
      aria-labelledby={titleId}
      aria-busy={arenaBusy || Boolean(acceptingNpcId) || resumingBattle || undefined}
      data-testid="nen-arena-entry"
    >
      <div className="nen-entry-main">
        <span className="nen-entry-emblem" aria-hidden="true">
          <NenGlyph name="focus" size={compact ? 28 : 34} />
        </span>
        <div className="nen-entry-copy">
          <div className="nen-entry-title">
            <h2 id={titleId}>{t("念力修行")}</h2>
            <span className="nen-entry-progress-label">{t("基础修行 {count}/3 课", { count: lessonCount })}</span>
          </div>
          <p>{t("三课都能重练。咒语无限，不扣库存，首胜有奖。")}</p>
          <div
            className="nen-entry-progress"
            role="progressbar"
            aria-label={t("基础修行进度")}
            aria-valuemin="0"
            aria-valuemax="3"
            aria-valuenow={lessonCount}
          >
            {LESSON_IDS.map((id) => (
              <span
                key={id}
                className={"nen-entry-progress-step" + (done.includes(id) ? " is-done" : "")}
                title={t(id === "basics" ? "缠、绝、发" : id === "sight" ? "练与凝" : "坚与圆")}
              />
            ))}
          </div>
          {medals.length > 0 && (
            <div className="nen-entry-medals" aria-label={t("已获首领印记")}>
              <FinaleGlyph name="medal" size={17} />
              <span>{medals.map((medal) => t(medal.label)).join(lang === "en" ? ", " : "、")}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          className="gi-btn gi-btn--sea nen-entry-cta"
          disabled={arenaBusy || Boolean(acceptingNpcId) || resumingBattle || !hasOpenHandler}
          onClick={() => {
            if (!hasOpenHandler) return;
            playClick();
            onOpen();
          }}
          data-testid="nen-arena-open"
        >
          <span>{arenaBusy || acceptingNpcId || resumingBattle ? t("准备中…") : t("进入战斗场")}</span>
          <NenGlyph name="next" size={15} />
        </button>
      </div>

      {hasArenaBattle ? (
        <div className="nen-entry-resume" data-testid="nen-arena-resume">
          <div className="nen-entry-resume-copy">
            <strong>{t("对决尚未结束")}</strong>
            <small>{t("{name} 正在等你回到对局。", { name: arenaBattle.name })}</small>
          </div>
          <button
            type="button"
            className="gi-btn gi-btn--sm nen-entry-resume-cta"
            disabled={resumingBattle || !hasResumeHandler}
            aria-busy={resumingBattle || undefined}
            onClick={() => void resumeDuel()}
            data-testid="nen-arena-resume-action"
          >
            {resumingBattle ? t("准备中…") : t("继续对决 · {name}", { name: arenaBattle.name })}
          </button>
        </div>
      ) : duels.length > 0 ? (
        <div className="nen-entry-invitations" data-testid="nen-arena-invitations">
          <div className="nen-entry-invitations-head">
            <div>
              <h3>{t("正式对战邀请")}</h3>
              <p>{t("战书会保留，赴约后使用自己的咒语卡。")}</p>
            </div>
            <FinaleGlyph name="envelope" size={18} />
          </div>
          {!gateAllowed && (
            <p className="nen-entry-gate" role="status">{gateReason}</p>
          )}
          <div className="nen-entry-duel-list" role="list">
            {duels.map((duel) => {
              const training = Boolean(duel.tutorial);
              const accepting = acceptingNpcId === duel.npcId;
              const disabled = arenaBusy || !gateAllowed || !hasAcceptHandler || Boolean(acceptingNpcId);
              return (
                <div className={"nen-entry-duel" + (training ? " is-training" : "")} key={duel.npcId} role="listitem">
                  <div className="nen-entry-duel-copy">
                    <strong>{t(duel.name || duel.npcId)}</strong>
                    <small>{training ? t("咒语教学") : duel.advantage ? t("先手优势") : t("咒语实战")}</small>
                  </div>
                  <button
                    type="button"
                    className="gi-btn gi-btn--night gi-btn--sm nen-entry-duel-cta"
                    disabled={disabled}
                    aria-busy={accepting || undefined}
                    onClick={() => void acceptDuel(duel)}
                    data-testid={`nen-arena-accept-${duel.npcId}`}
                  >
                    {accepting ? t("准备中…") : t("赴约")}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {duelError && <p className="nen-entry-error" role="alert">{tx(duelError)}</p>}
    </section>
  );
}
