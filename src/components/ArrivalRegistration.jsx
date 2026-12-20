import React, { useRef, useState } from "react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import { islandNameFromProfile, islandPass, MAX_ISLAND_NAME, PORTRAIT_NAMES } from "../island-pass.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";
import ArrivalRegistrationForm from "./ArrivalRegistrationForm.jsx";

export default function ArrivalRegistration({ onRegister }) {
  const { t, tx } = useI18n();
  const { userProfile, inputSafety } = useCapabilities();
  const identity = usePlatform()?.identity;
  const [portrait, setPortrait] = useState("killua");
  const [name, setName] = useState(PORTRAIT_NAMES.killua);
  const [sending, setSending] = useState(false);
  const [fillingProfile, setFillingProfile] = useState(false);
  const [warning, warn] = useState("");
  const field = useRef(null);

  function pickPortrait(id) {
    setPortrait(id);
    setName(PORTRAIT_NAMES[id]);
    warn("");
  }

  async function fillFromPlatform() {
    setFillingProfile(true);
    playClick();
    try {
      const profile = await identity.requestProfile();
      const pass = islandPass({ name: islandNameFromProfile(profile?.nickname), portrait });
      if (!pass) throw new Error("Missing usable profile name");
      setName(pass.name);
      warn("");
    } catch {
      warn(t("未能获取平台昵称，请直接输入你的名字。"));
    } finally {
      setFillingProfile(false);
    }
  }

  async function issue(event) {
    event.preventDefault();
    if (sending || fillingProfile) return;
    const pass = islandPass({ name, portrait });
    if (!pass) {
      warn(t("请填写 1 至 {max} 个字的玩家名。", { max: MAX_ISLAND_NAME }));
      field.current?.focus();
      return;
    }
    setSending(true);
    playClick();
    try {
      if (inputSafety && identity?.checkInputSafety) {
        const check = await identity.checkInputSafety(pass.name, "nickname");
        if (!check.passed) {
          warn(check.message || t("这个昵称暂不可用，请换一个试试。"));
          setSending(false);
          return;
        }
      }
      await onRegister(pass);
    } catch (error) {
      warn(tx(error.message) || t("登记失败，请重试。"));
      setSending(false);
    }
  }

  return (
    <ArrivalRegistrationForm portrait={portrait} onPortrait={pickPortrait} sending={sending} submitDisabled={fillingProfile} onSubmit={issue}>
      <input id="arrival-player" ref={field} value={name} autoComplete="off" spellCheck={false}
        dir="auto" placeholder={t("输入你的名字")} enterKeyHint="done" aria-describedby="arrival-hint"
        onChange={(event) => { setName(event.target.value); warn(""); }} />
      {userProfile && identity && (
        <button type="button" className="secondary gi-arrival-prefill-btn" disabled={fillingProfile || sending}
          onClick={fillFromPlatform}>
          {fillingProfile ? t("正在获取昵称…") : t("使用平台昵称填入")}
        </button>
      )}
      <p id="arrival-hint" role="status" className={warning ? "is-error" : ""}>
        {warning || t("这个名字会印在通行证上。")}
      </p>
    </ArrivalRegistrationForm>
  );
}
