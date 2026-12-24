import React, { useEffect, useRef, useState } from "react";
import { Rally } from "../../experiments/nen-arena/engine.js";
import { BASE, KEYS, recipe } from "../../experiments/nen-arena/roster.js";
import { SHADOW_STAGES } from "../domain/shadow-training.js";
import { portraits } from "./island-portraits";
import Dialog from "./Dialog";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";

export function ShadowTraining({ onClose }) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const [fight, setFight] = useState(null);
  const [paused, setPaused] = useState(false);
  const [, redraw] = useState(0);
  const clock = useRef(0);
  const meter = useRef(null);
  const tap = useRef(null);
  const stage = SHADOW_STAGES[index];
  const face = portraits[stage.face];
  const playing = fight?.won === null;
  const final = index === SHADOW_STAGES.length - 1;
  const live = playing && !paused;
  const skill = fight?.move?.skill;

  useEffect(() => {
    if (!live) return undefined;
    let frame;
    let previous = performance.now();
    let serial = fight.serial;
    function update(now, key) {
      const elapsed = Math.max(0, now - previous);
      previous = Math.max(now, previous);
      clock.current += elapsed / fight.beatMs;
      if (key) fight.input(key, clock.current);
      else fight.update(clock.current);
      if (meter.current) {
        const fraction = (fight.until - clock.current) / (fight.until - fight.begin);
        meter.current.style.transform = "scaleX(" + Math.max(0, Math.min(1, fraction)) + ")";
      }
      if (serial !== fight.serial) {
        serial = fight.serial;
        redraw((n) => n + 1);
      }
    }
    const tick = (now) => {
      update(now);
      if (fight.won === null) frame = requestAnimationFrame(tick);
    };
    const keydown = (event) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || !KEYS[event.code]) return;
      event.preventDefault();
      update(performance.now(), KEYS[event.code]);
    };
    const hide = () => { if (document.hidden) setPaused(true); };
    tap.current = (key) => update(performance.now(), key);
    document.addEventListener("keydown", keydown);
    document.addEventListener("visibilitychange", hide);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      tap.current = null;
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [fight, live]);

  function start() {
    playClick();
    clock.current = 0;
    setPaused(false);
    setFight(new Rally(stage));
  }

  return <Dialog title={t("彩蛋 · 五人念影特训")} onClose={onClose}>
    <div className="gi-shadow">
      <div className="gi-shadow-lineup">
        {SHADOW_STAGES.map(({ face }, n) => <img key={face} src={portraits[face].src} alt={t(portraits[face].label)}
          aria-current={index === n ? "step" : undefined} />)}
      </div>
      <h3>{index + 1} / 5 · {t(face.label)}</h3>
      {!fight ? <>
        <p>{t("比斯吉的模拟对练。五道念影逐个加速，不扣卡、不发放战利品。落败从第一关重来。")}</p>
        <p>{t("本关需接对 {need} 招，护盾 {limit} 格。", stage)} {t("看到招式，按顺序点下对应的念技。")}</p>
        <dl>{stage.moves.map((m) => <div key={m.skill}><dt>{t(m.label)}</dt><dd>{recipe(m.skill)}</dd></div>)}</dl>
        <button className="gi-btn" onClick={start}>{t("开始对练")}</button>
      </> : playing ? <>
        <p>{t("接招")} {fight.progress}/{stage.need}　{t("护盾")} {stage.limit - fight.guardLoss}　{t("念气")} {fight.reserve}/{fight.capacity}</p>
        <div className="gi-shadow-cue gi-paper" aria-live="polite">
          <strong>{t(paused ? "暂停" : fight.phase === "ready" ? "准备" : fight.phase === "breath" ? "下一招" :
            fight.last ? (fight.last.ok ? "接住了" : fight.last.absorbed ? "念气护身" : "失守") : fight.move.label)}</strong>
          <small>{!paused && fight.last ? t(fight.move.label) + " · " + recipe(skill) :
            !paused && fight.phase === "combo" ? BASE[fight.presses[0].key].name + " → ?" : " "}</small>
          <i ref={meter} />
        </div>
        <div className="gi-shadow-keys">
          {Object.entries(BASE).map(([id, key]) => <button type="button" key={id} className="gi-btn" disabled={paused}
            onClick={() => tap.current?.(id)}>
            {t(key.name)}<small>{key.key}</small>
          </button>)}
        </div>
        <button className="gi-btn gi-btn--night gi-btn--sm" onClick={() => setPaused(!paused)}>{t(paused ? "继续" : "暂停")}</button>
      </> : <>
        <strong>{t(fight.won ? final ? "五人全胜 · 念影大师" : "通过本关" : "护盾耗尽")}</strong>
        <p>{t("接招")} {fight.progress}/{stage.need}　{t("完美")} {fight.perfect}</p>
        <dl>{fight.attempts.filter((a) => !a.ok).map((a, i) => <div key={i}><dt>{t(a.label)}</dt><dd>{recipe(a.skill)}</dd></div>)}</dl>
        <button className="gi-btn" onClick={() => { setIndex(fight.won && !final ? index + 1 : 0); setFight(null); }}>
          {t(fight.won && !final ? "下一关" : "重新挑战")}
        </button>
      </>}
    </div>
  </Dialog>;
}
