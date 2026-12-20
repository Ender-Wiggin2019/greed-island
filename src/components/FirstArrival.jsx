import React, { useEffect, useRef, useState } from "react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import { islandNameFromProfile, islandPass, MAX_ISLAND_NAME, PORTRAIT_IDS, PRESET_ISLAND_NAMES } from "../island-pass";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import HunterLicense, { licenseNumberFor } from "./HunterLicense";
import ArrivalNamePicker from "./ArrivalNamePicker.jsx";
import { Coins } from "./Coin";
import LanguagePill from "./LanguagePill";
import { SoundToggle } from "./SoundControls";
import { portraits } from "./island-portraits";
import "../styles/first-arrival.css";

function Registration({ onRegister }) {
  const { t, tx } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const presetOnly = !capabilities.allowFreeText;
  const [portrait, choose] = useState(() => presetOnly
    ? PORTRAIT_IDS[Math.floor(Math.random() * PORTRAIT_IDS.length)]
    : "killua");
  const [name, setName] = useState(presetOnly ? portraits[portrait].label : "");
  const [profileName, setProfileName] = useState("");
  const [sending, setSending] = useState(false);
  const [fillingProfile, setFillingProfile] = useState(false);
  const [warning, warn] = useState("");
  const field = useRef(null);
  const choiceVersion = useRef(0);

  function pickName(value) {
    choiceVersion.current += 1;
    setName(value);
    warn("");
  }

  async function fillFromPlatform() {
    if (!platform?.identity || fillingProfile) return;
    const version = choiceVersion.current;
    setFillingProfile(true);
    warn("");
    playClick();
    try {
      const profile = await platform.identity.requestProfile();
      const chars = islandNameFromProfile(profile?.nickname);
      if (!islandPass({ name: chars, portrait })) {
        throw new Error("Missing usable profile name");
      }
      setProfileName(chars);
      if (version === choiceVersion.current) setName(chars);
    } catch (error) {
      if (!presetOnly) {
        warn(t("未能获取平台昵称，请直接输入你的名字。"));
      } else if (error?.type === "not_logged_in") {
        warn(t("请先登录 B 站，或直接选用角色名。"));
      } else if (error?.type === "timeout") {
        warn(t("获取 B 站昵称超时，可以重试或直接选用角色名。"));
      } else if (error?.type === "user_denied") {
        warn(t("昵称授权未完成，可以重试或直接选用角色名。"));
      } else {
        warn(t("当前无法读取 B 站昵称，可以在 B 站 App 内重试，或直接选用角色名。"));
      }
    } finally {
      setFillingProfile(false);
    }
  }

  async function issue(event) {
    event.preventDefault();
    if (sending || (!presetOnly && fillingProfile)) return;
    if (presetOnly && !PRESET_ISLAND_NAMES.includes(name) && name !== profileName) return;
    const pass = islandPass({ name, portrait });
    if (!pass) {
      warn(t("请填写 1 至 {max} 个字的玩家名。", { max: MAX_ISLAND_NAME }));
      field.current?.focus();
      return;
    }
    choiceVersion.current += 1;
    setSending(true);
    playClick();
    try {
      if (!presetOnly && capabilities.inputSafety && platform?.identity?.checkInputSafety) {
        const check = await platform.identity.checkInputSafety(pass.name, "nickname");
        if (!check.passed) {
          warn(check.message || t("这个昵称暂不可用，请换一个试试。"));
          setSending(false);
          return;
        }
      }
      await onRegister(pass);
    } catch (err) {
      warn(tx(err.message) || t("登记失败，请重试。"));
      setSending(false);
    }
  }
  return (
    <form className="gi-arrival-form" onSubmit={issue}>
      <div className="gi-arrival-panel is-scan">
        <img src="/art/intro/scan.webp" alt={t("接待员点亮感应屏")} />
        <i />
      </div>
      <fieldset disabled={sending} className={presetOnly ? "gi-arrival-toy-fields" : undefined}>
        <legend>{presetOnly ? t("你的证件照") : t("选一张证件照")}</legend>
        {presetOnly ? (
          <div className="gi-arrival-portraits">
            <img className="gi-assigned-portrait" src={portraits[portrait].src} alt={t(portraits[portrait].label)} />
          </div>
        ) : <div className="gi-arrival-portraits">
          {PORTRAIT_IDS.map((id) => (
            <label key={id}>
              <input type="radio" name="portrait" value={id} aria-label={t(portraits[id].label)}
                checked={id === portrait} onChange={() => { playClick(); choose(id); }} />
              <img src={portraits[id].src} alt="" draggable="false" />
              <i />
            </label>
          ))}
        </div>}
        <label id="arrival-name-label" htmlFor="arrival-player">{t("你在岛上叫什么？")}</label>
        {presetOnly ? (
          <ArrivalNamePicker name={name} profileName={profileName} onPick={pickName} trigger={field} />
        ) : <input id="arrival-player" ref={field} value={name} autoComplete="off" spellCheck={false}
          dir="auto" placeholder={t("输入你的名字")} enterKeyHint="done" aria-describedby="arrival-hint"
          onChange={(event) => pickName(event.target.value)} />}
        {capabilities.userProfile && platform?.identity && (
          <button
            type="button"
            className="secondary gi-arrival-prefill-btn"
            disabled={fillingProfile || sending}
            onClick={fillFromPlatform}
          >
            {fillingProfile ? t("正在获取昵称…") : presetOnly ? t("使用 B 站昵称") : t("使用平台昵称填入")}
          </button>
        )}
        <p id="arrival-hint" role="status" className={warning ? "is-error" : ""}>
          {warning || (presetOnly && fillingProfile ? t("请在 B 站完成授权，也可以直接用角色名登记。") :
            (presetOnly && profileName && name === profileName ? t("已使用 B 站昵称。") :
              t("这个名字会印在通行证上。")))}
        </p>
      </fieldset>
      <button type="submit" className="gi-btn gi-arrival-action" disabled={sending || (!presetOnly && fillingProfile)}>
        {sending ? t("正在签发…") : t("确认登记")}
      </button>
    </form>
  );
}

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
            <em>{t("接待员")}</em><h1>{t("欢迎来到贪婪之岛！")}</h1>
            <p>
              {departureGift ? (
                <>{t("V2 启程礼")} <Coins value={departureGift} /> {t("已到账，V1 存档保留。")}</>
              ) : t("第一次来吧？我来帮你登记。")}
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
        {scene === "register" && <Registration onRegister={onRegister} />}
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
            <b>{t("{name}，准备好了吗？", { name: pass.name })}</b><br />{t("下一站，魔法都市玛莎多拉！")}
          </p>
          <button className="gi-btn gi-arrival-action" type="button"
            onClick={() => { playClick(); setStep("city"); }}>{t("前往玛莎多拉")}</button>
          <link rel="preload" as="image" href="/art/intro/masadora.webp" />
        </>}
        {scene === "city" && <Masadora onArrive={onArrive} error={error} busy={busy} />}
        {(scene === "welcome" || scene === "register") && <LanguagePill className="gi-arrival-lang" compact />}
        <SoundToggle />
      </section>
      {volatile && <p className="gi-arrival-storage" role="alert">{t("当前浏览器无法保存进度，请开启本机存储。")}</p>}
    </main>
  );
}
