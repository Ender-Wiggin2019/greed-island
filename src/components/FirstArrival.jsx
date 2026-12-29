import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import { fixedLanguage } from "../i18n/index.js";
import { playClick } from "../utils/sound";
import HunterLicense, { licenseNumberFor } from "./HunterLicense";
import ArrivalRegistration from "./ArrivalRegistration.jsx";
import { Coins } from "./Coin";
import LanguagePill from "./LanguagePill";
import { SoundToggle } from "./SoundControls";
import { portraits } from "./island-portraits";
import "../styles/first-arrival.css";

function Masadora({ onArrive, error, busy }) {
  const { t, tx } = useI18n();
  const [ready, setReady] = useState(false);
  const reached = useRef(false);
  const art = useRef(null);
  const onReady = useRef(null);
  const arrive = () => {
    if (busy || reached.current) return;
    reached.current = true;
    onArrive().finally(() => { reached.current = false; });
  };
  useEffect(() => { onReady.current = arrive; });
  useEffect(() => {
    if (!ready) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => onReady.current(), reduced ? 2300 : 8100);
    return () => window.clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    // Cached artwork can already be complete before the load listener mounts.
    if (art.current?.complete) setReady(true);
  }, []);
  return (
    <div className={"gi-arrival-city" + (ready ? " is-ready" : "")}>
      <img className="gi-arrival-street" src="/art/intro/masadora.webp" ref={art}
        onLoad={() => setReady(true)} onError={() => setReady(true)}
        alt={t("玛莎多拉的彩纹高塔与街市")} />
      <img className="gi-arrival-cloud is-near" src="/art/intro/cloud.webp" alt="" />
      <img className="gi-arrival-cloud is-far" src="/art/intro/cloud.webp" alt="" />
      <h1><strong>{t("贪婪之岛")}</strong><span>{t("魔法都市 · 玛莎多拉")}</span></h1>
      <button type="button" className="gi-arrival-continue" onClick={arrive}
        disabled={busy}>
        {busy ? t("正在领取首包…") : error ? t("重新领取首包") : t("进入魔法商店")}
      </button>
      {error && <p className="gi-arrival-error" role="alert">{tx(error)}</p>}
    </div>
  );
}

export default function FirstArrival({
  pass, user, departureGift, cardCount, badgeCount, onRegister, onRestore, onLogin, onArrive, busy, error, volatile,
}) {
  const { t } = useI18n();
  const [step, setStep] = useState("welcome");
  const scene = step === "city" ? "city" : pass ? "issued" : step;
  const title = useRef(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [scene]);
  return (
    <main className="gi-arrival" data-scene={scene} ref={title} tabIndex={-1} aria-label={t("初次登岛")}>
      <section className="gi-arrival-frame">
        {scene === "welcome" && <>
          <img className="gi-arrival-room" src="/art/intro/room.webp" alt="" />
          <img className="gi-arrival-host" src="/art/intro/attendant.webp" alt={t("接待员扶着耳机向你问好")} />
          <div className="gi-arrival-panel is-ring"><img src="/art/intro/ring.webp" alt={t("身份戒指亮起")} /></div>
          <div className="gi-arrival-ping" aria-hidden="true">{t("叮！")}</div>
          <div className="gi-arrival-greeting">
            <em>{t("接待员 · 伊妲")}</em><h1>{t("欢迎来到贪婪之岛！")}</h1>
            <p>
              {departureGift ? (
                <>{t("V2 启程礼")} <Coins value={departureGift} /> {t("已到账，V1 存档保留。")}</>
              ) : t("在岛上，只要拆开卡包、把秘宝放进 Book! 攒金币，就能开启奇遇并收集百张传说卡牌。")}
            </p>
          </div>
          <button type="button" className="gi-btn gi-arrival-action" onClick={() => { playClick(); setStep("register"); }}>
            {t("登记身份")}
          </button>
          <div className="gi-arrival-return">
            <button type="button" onClick={onRestore}>{t("读取存档")}</button>
            {onLogin && <button type="button" onClick={onLogin}>{t("账号登录")}</button>}
          </div>
        </>}
        {scene === "register" && <ArrivalRegistration onRegister={onRegister} />}
        {scene === "issued" && <>
          <div className="gi-arrival-panel is-printer"><img src="/art/intro/issue.webp" alt={t("终端签发通行证")} /></div>
          <h1 className="gi-arrival-stamp">{t("你的通行证")}</h1>
          <div className="gi-arrival-pass">
            <HunterLicense faceOnly playerName={pass.name} portraitSrc={portraits[pass.portrait].src}
              playerNumber={"GI-" + licenseNumberFor(user.id)} rank={t("岛上探索者")}
              collection={{ current: 0, total: cardCount }} alt={{ current: 0, total: cardCount }}
              badges={{ current: 0, total: badgeCount }} />
          </div>
          <p className="gi-arrival-farewell">
            <b>{t("{name}，准备好了吗？", { name: pass.name })}</b><br />{t("虽然现在是 0 金币起手，但玛莎多拉已备好你的免费初遇卡包！")}
          </p>
          <button className="gi-btn gi-arrival-action" type="button"
            onClick={() => { playClick(); setStep("city"); }}>{t("前往玛莎多拉")}</button>
          <link rel="preload" as="image" href="/art/intro/masadora.webp" />
        </>}
        {scene === "city" && <Masadora onArrive={onArrive} error={error} busy={busy} />}
        {!fixedLanguage && (scene === "welcome" || scene === "register") && <LanguagePill className="gi-arrival-lang" compact />}
        <SoundToggle />
      </section>
      {volatile && <p className="gi-arrival-storage" role="alert">{t("当前浏览器无法保存进度，请开启本机存储。")}</p>}
    </main>
  );
}
