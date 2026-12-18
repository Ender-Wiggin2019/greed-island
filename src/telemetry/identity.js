/* Anonymous device identity & recovery-secret anchoring for silent cloud backup.
 * Stored exclusively in dedicated localStorage keys — NEVER touches
 * `greed-island-browser` IndexedDB (DB_VERSION = 2 must remain frozen). */

import { sha256Hex } from "../storage/crypto-seal.js";

const DEVICE_ID_KEY = "gi:t:did";
const RECOVERY_SECRET_KEY = "gi:t:rsec";

let cachedIdentity = null;

function randomHex(byteCount) {
  const bytes = new Uint8Array(byteCount);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // Fallback only in exotic headless environments lacking Web Crypto
    const seed = `${Date.now()}:${performance?.now?.() ?? 0}`;
    const hash = sha256Hex(seed);
    for (let i = 0; i < byteCount; i += 1) {
      bytes[i] = parseInt(hash.slice((i * 2) % 64, ((i * 2) % 64) + 2), 16) || 0;
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function readLs(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeLs(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function getTelemetryIdentity() {
  if (cachedIdentity) return cachedIdentity;

  let deviceId = readLs(DEVICE_ID_KEY);
  if (!deviceId || !/^[A-Za-z0-9._:-]{6,64}$/.test(deviceId)) {
    deviceId = `d_${randomHex(12)}`;
    writeLs(DEVICE_ID_KEY, deviceId);
  }

  let recoverySecret = readLs(RECOVERY_SECRET_KEY);
  if (!recoverySecret || !/^[0-9a-f]{32,128}$/i.test(recoverySecret)) {
    recoverySecret = randomHex(24);
    writeLs(RECOVERY_SECRET_KEY, recoverySecret);
  }

  const recoverySecretHash = sha256Hex(`gi-recovery-v1:${recoverySecret}`);
  const sessionId = `s_${randomHex(8)}`;

  cachedIdentity = {
    deviceId,
    sessionId,
    recoverySecretHash,
  };
  return cachedIdentity;
}

export function detectClientMeta({ storageHealth = "ok" } = {}) {
  let lang = "zh";
  let platform = "desktop";
  let isPwa = false;
  try {
    const htmlLang = String(globalThis.document?.documentElement?.lang || "").toLowerCase();
    if (htmlLang.startsWith("ja")) lang = "ja";
    else if (htmlLang.startsWith("en")) lang = "en";
    else lang = "zh";
  } catch { /* default zh */ }

  try {
    const ua = String(globalThis.navigator?.userAgent || "");
    const maxTouch = Number(globalThis.navigator?.maxTouchPoints || 0);
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1)) {
      platform = "ios";
    } else if (/Android/i.test(ua)) {
      platform = "android";
    } else if (/Mobile/i.test(ua)) {
      platform = "mobile";
    } else {
      platform = "desktop";
    }
  } catch { /* default desktop */ }

  try {
    isPwa = Boolean(
      globalThis.matchMedia?.("(display-mode: standalone)")?.matches ||
      globalThis.navigator?.standalone === true,
    );
  } catch { /* default false */ }

  return { lang, platform, isPwa, storageHealth };
}

export function __resetIdentityForTests() {
  cachedIdentity = null;
}
