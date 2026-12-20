import React, { useRef, useState } from "react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import { islandNameFromProfile, islandPass, PORTRAIT_NAMES, PRESET_ISLAND_NAMES } from "../island-pass.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";
import ArrivalNamePicker from "./ArrivalNamePicker.jsx";
import ArrivalRegistrationForm from "./ArrivalRegistrationForm.jsx";

export default function ArrivalRegistration({ onRegister }) {
  const { t, tx } = useI18n();
  const { userProfile } = useCapabilities();
  const identity = usePlatform()?.identity;
  const [portrait, setPortrait] = useState("killua");
  const [name, setName] = useState(PORTRAIT_NAMES.killua);
  const [profileName, setProfileName] = useState("");
  const [profileUnavailable, setProfileUnavailable] = useState(false);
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

  function pickPortrait(id) {
    setPortrait(id);
    pickName(PORTRAIT_NAMES[id]);
  }

  async function fillFromPlatform() {
    const version = choiceVersion.current;
    setFillingProfile(true);
    warn("");
    playClick();
    try {
      const profile = await identity.requestProfile();
      const pass = islandPass({ name: islandNameFromProfile(profile?.nickname), portrait });
      if (!pass) {
        setProfileUnavailable(true);
        warn(t("当前无法读取 B 站昵称，请选用角色名。"));
        return;
      }
      setProfileName(pass.name);
      if (version === choiceVersion.current) setName(pass.name);
    } catch (error) {
      if (error?.type === "unsupported" || error?.type === "not_logged_in") {
        setProfileUnavailable(true);
        warn(t("当前无法读取 B 站昵称，请选用角色名。"));
      } else if (error?.type === "timeout") {
        warn(t("获取 B 站昵称超时，可以重试或直接选用角色名。"));
      } else if (error?.type === "user_denied") {
        warn(t("昵称授权未完成，可以重试或直接选用角色名。"));
      } else {
        setProfileUnavailable(true);
        warn(t("当前无法读取 B 站昵称，请选用角色名。"));
      }
    } finally {
      setFillingProfile(false);
    }
  }

  async function issue(event) {
    event.preventDefault();
    if (sending || (!PRESET_ISLAND_NAMES.includes(name) && name !== profileName)) return;
    const pass = islandPass({ name, portrait });
    if (!pass) return;
    choiceVersion.current += 1;
    setSending(true);
    playClick();
    try {
      await onRegister(pass);
    } catch (error) {
      warn(tx(error.message) || t("登记失败，请重试。"));
      setSending(false);
    }
  }

  return (
    <ArrivalRegistrationForm portrait={portrait} onPortrait={pickPortrait} sending={sending} onSubmit={issue} toy>
      <ArrivalNamePicker name={name} profileName={profileName} onPick={pickName} trigger={field} />
      {userProfile && typeof identity?.requestProfile === "function" && !profileUnavailable && (
        <button type="button" className="secondary gi-arrival-prefill-btn" disabled={fillingProfile || sending}
          onClick={fillFromPlatform}>
          {fillingProfile ? t("正在获取昵称…") : t("使用 B 站昵称")}
        </button>
      )}
      <p id="arrival-hint" role="status" className={warning ? "is-error" : ""}>
        {warning || (fillingProfile ? t("请在 B 站完成授权，也可以直接用角色名登记。") :
          (profileName && name === profileName ? t("已使用 B 站昵称。") :
            t("这个名字会印在通行证上。")))}
      </p>
    </ArrivalRegistrationForm>
  );
}
