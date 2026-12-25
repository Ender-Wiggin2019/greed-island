import React, { useState } from "react";
import { ANTOKIBA_BOUNTY_BATTLE_SPECS } from "../domain/arena-encounters.js";
import { useI18n } from "../i18n/react.jsx";
import { thumbURL } from "../game";
import { playClick } from "../utils/sound";
import { TrophyCupGlyph } from "./IslandGlyphs";

export function BountyBoard({ ready, busy, battle, gate, activeBounties, dreamMirror = false, onAccept, onResume, onPractice }) {
  const { t, tx } = useI18n();
  const [sending, setSending] = useState(null);
  const [error, setError] = useState("");
  const blocked = Boolean(sending || busy);

  async function take(npcId, bountyId) {
    if (blocked) return;
    playClick();
    setSending(npcId);
    setError("");
    try {
      await onAccept(npcId, bountyId);
    } catch (e) {
      setError(e?.message || "暂时无法接下这份悬赏。");
    } finally {
      setSending(null);
    }
  }

  return <section className="gi-bounties" aria-label={t("悬赏都市告示板")}>
    <h3><TrophyCupGlyph size={22} />{t("悬赏都市告示板")}</h3>
    {!ready ? <p>{t("完成比斯吉的试炼后可接战书。")}</p> : battle ?
      <button className="gi-btn gi-btn--sm" disabled={!onResume || blocked} onClick={onResume}>
        {t("继续对决 · {name}", { name: battle.name })}
      </button> : <>
      <p>{t("节奏对决中，连胜三段或夺光对手的卡就能完成悬赏。实战消耗自己的咒语卡。")}</p>
      {Object.values(ANTOKIBA_BOUNTY_BATTLE_SPECS).map((spec) => {
        const invite = activeBounties.includes(spec.id);
        return <div className="gi-bounty" key={spec.id}>
          <img src={thumbURL(spec.reward.cardId, "normal")} alt={t(spec.reward.label)} />
          <div><strong>{t(spec.title)}</strong><span>{t(spec.opponentName)}</span>
            <small>{t(invite ? "首胜" : "已领取")} · {spec.reward.cardId} {t(spec.reward.label)}</small></div>
          {invite ? <button type="button" className="gi-btn gi-btn--sm" disabled={blocked || !onAccept || !gate?.allowed}
            onClick={() => void take(spec.npcId, spec.id)}>{t(sending === spec.npcId ? "准备中" : "赴约")}</button> :
            <button type="button" className="gi-btn gi-btn--sm gi-btn--sea" disabled={blocked || !onPractice || !dreamMirror}
              title={dreamMirror ? t("在梦境中无损演练") : t("需先在上方道具商店购入 S03 幻梦演武镜")}
              onClick={() => onPractice(spec.encounterId)}>{t(dreamMirror ? "梦境演练" : "需幻梦镜")}</button>}
        </div>;
      })}
      {!gate?.allowed && gate?.reason && <p>{tx(gate.reason)}</p>}
    </>}
    {error && <p role="alert">{tx(error)}</p>}
  </section>;
}
