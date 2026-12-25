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

  const hasDreamMirror = Boolean(safeProfile.dreamMirror);
  const hasUrgentDuel = hasArenaBattle || duels.length > 0;

  return (
    <section
      className={"nen-entry" + (compact ? " is-compact" : "") + (hasUrgentDuel ? " has-duels" : "")}
      aria-labelledby={titleId}
      aria-busy={arenaBusy || Boolean(acceptingNpcId) || resumingBattle || undefined}
      data-testid="nen-arena-entry"
    >
      {hasArenaBattle ? (
        <div className="nen-entry-resume is-primary" data-testid="nen-arena-resume">
          <div className="nen-entry-resume-copy">
            <strong>{t("正式实战进行中")}</strong>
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
            {resumingBattle ? t("准备中…") : t("继续实战 · {name}", { name: arenaBattle.name })}
          </button>
        </div>
      ) : duels.length > 0 ? (
        <div className="nen-entry-invitations is-primary" data-testid="nen-arena-invitations">
          <div className="nen-entry-invitations-head">
            <div>
              <h3>{t("猎人战书 · 正式实战（{count}）", { count: duels.length })}</h3>
              <p>{t("消耗背包中的咒语卡正面交锋，获胜可夺取对手口袋里的卡牌与金币。")}</p>
            </div>
            <FinaleGlyph name="envelope" size={20} />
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
                <div className={"nen-entry-duel" + (training ? " is-training" : "") + (duel.advantage ? " is-advantage" : "")} key={duel.npcId} role="listitem">
                  <div className="nen-entry-duel-copy">
                    <strong>{t(duel.name || duel.npcId)}</strong>
                    <small>{training ? t("首场咒语实战教学") : duel.advantage ? t("已识破破绽 · 开局先手优势") : t("正式咒语实战 · 夺卡赢赏金")}</small>
                  </div>
                  <button
                    type="button"
                    className="gi-btn gi-btn--sm nen-entry-duel-cta"
                    disabled={disabled}
                    aria-busy={accepting || undefined}
                    onClick={() => void acceptDuel(duel)}
                    data-testid={`nen-arena-accept-${duel.npcId}`}
                  >
                    {accepting ? t("准备中…") : t("立即实战")}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="nen-entry-main">
        <span className="nen-entry-emblem" aria-hidden="true">
          <NenGlyph name="focus" size={compact ? 28 : 34} />
        </span>
        <div className="nen-entry-copy">
          <div className="nen-entry-title">
            <h2 id={titleId}>{t(hasDreamMirror ? "比斯吉教学 & 梦境演练" : "比斯吉念力教学")}</h2>
            <span className="nen-entry-progress-label">{t("基础教学 {count}/3 课", { count: lessonCount })}</span>
          </div>
          <p>
            {hasDreamMirror
              ? t("比斯吉三课免消耗教学，且已凭「S03 幻梦演武镜」开启已结识对手的无损梦境演练。")
              : t("仅比斯吉三课为免消耗教学关卡；其余对手均为实战。购入道具商店「S03 幻梦演武镜」可开启无损模拟演练。")}
          </p>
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
          className={"gi-btn nen-entry-cta " + (hasUrgentDuel ? "gi-btn--night" : "gi-btn--sea")}
          disabled={arenaBusy || Boolean(acceptingNpcId) || resumingBattle || !hasOpenHandler}
          onClick={() => {
            if (!hasOpenHandler) return;
            playClick();
            onOpen();
          }}
          data-testid="nen-arena-open"
        >
          <span>{arenaBusy || acceptingNpcId || resumingBattle ? t("准备中…") : t(hasDreamMirror ? "进入教学与梦境演练" : "进入比斯吉教学课")}</span>
          <NenGlyph name="next" size={15} />
        </button>
      </div>
      {duelError && <p className="nen-entry-error" role="alert">{tx(duelError)}</p>}
    </section>
  );
}
