import React, { useCallback, useEffect, useRef, useState } from "react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import { cloudProgressFor } from "../storage/cloud-session.js";
import { applyDevicePrefs, mirrorDevicePrefs } from "../storage/device-prefs.js";
import { captureLocalSnapshot, gameApi } from "../storage/game-api.js";
import { useI18n } from "../i18n/react.jsx";
import { reloadOpeningSpeed } from "../utils/opening-speed.js";
import { renderQuality } from "../utils/render-quality.js";
import { playClick, reloadSoundSettings } from "../utils/sound.js";
import { TitleStage } from "./SoundControls";

// The host's own handshake may take 10 s on a cold start.
const HOST_WAIT_MS = 14_000;
const SLOW_MS = 7_000;

function applySettings(text) {
  if (!applyDevicePrefs(text)) return;
  reloadSoundSettings();
  reloadOpeningSpeed();
  renderQuality.reload();
}

/**
 * On a host that keeps saves in its cloud, an empty device does not mean a new
 * player: iOS clears a Toy's storage whenever the App is closed. Look for the
 * player's card before the arrival story starts, and put it back.
 *
 * A device that still has its save opens at once and compares in the background.
 */
export default function CloudGate({ children }) {
  const { t } = useI18n();
  const platform = usePlatform();
  const { cloudSync, pending } = useCapabilities();
  const sync = platform?.saveSync;
  const [phase, setPhase] = useState(sync ? "local" : "open"); // local | cloud | failed | open
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const waited = useRef(false);

  useEffect(() => {
    if (phase !== "local") return undefined;
    let current = true;
    captureLocalSnapshot().then(
      (save) => current && setPhase(save && !save.unstarted ? "open" : "cloud"),
      () => current && setPhase("open"), // the game explains unreadable storage
    );
    return () => { current = false; };
  }, [phase]);

  const restore = useCallback(async () => {
    const progress = cloudProgressFor(platform);
    // The blank card gives the restore something to replace, and to undo to.
    await gameApi("local/resume", { method: "POST" });
    if (progress.needsStart()) await progress.run("startup");
    applySettings(await sync.readPreferences().catch(() => null));
  }, [platform, sync]);

  useEffect(() => {
    if (phase !== "cloud") return undefined;
    waited.current = true;
    if (!cloudSync && !pending) {
      setPhase("open");
      return undefined;
    }
    let current = true;
    const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
    const hostTimer = cloudSync ? undefined : setTimeout(() => setPhase("failed"), HOST_WAIT_MS);
    if (cloudSync) {
      restore().then(
        () => current && setPhase("open"),
        // Without an account there is no cloud save to look for.
        () => current && setPhase(sync.getStatus().state === "unauthenticated" ? "open" : "failed"),
      );
    }
    return () => {
      current = false;
      clearTimeout(slowTimer);
      clearTimeout(hostTimer);
    };
  }, [attempt, cloudSync, pending, phase, restore, sync]);

  useEffect(() => {
    if (phase !== "open" || !cloudSync || !sync?.writePreferences) return undefined;
    return mirrorDevicePrefs(sync, { onHide: platform.lifecycle.onHide, onRead: applySettings });
  }, [cloudSync, phase, platform, sync]);

  if (phase === "open") return children(waited.current);
  const failed = phase === "failed";
  return (
    <TitleStage labelledBy="cloud-gate">
      <h2 id="cloud-gate">{failed ? t("暂时连不上云存档") : t("正在找回你的记忆卡…")}</h2>
      {(failed || slow) && (
        <div className="gi-sound-actions">
          <button type="button" className="gi-btn gi-btn--lg gi-btn--paper"
            onClick={() => { playClick(); setPhase("open"); }}>
            {t("先登岛")}
          </button>
          <button type="button" className="gi-btn gi-btn--lg" disabled={!failed}
            onClick={() => {
              playClick();
              setSlow(false);
              if (!cloudSync) void platform.init();
              setAttempt((n) => n + 1);
              setPhase("cloud");
            }}>
            {t("再试一次")}
          </button>
        </div>
      )}
      <p role="status">
        {failed ? t("先登岛会从头开始。云端进度不会被覆盖，连上后由你选择保留哪一份。")
          : slow ? t("B 站响应有些慢，再等一下就好。") : t("进度保存在你的 B 站账号里")}
      </p>
    </TitleStage>
  );
}
