/* Compensation activation codes (GIR-XXXX-XXXX-XXXX).
 *
 * Server mode: codes are checked against salted hashes in D1 and are globally
 * single-use (server/recovery-codes.mjs).
 *
 * Browser mode has no server, so the bundle ships a manifest of *slow* hashes
 * (iterated SHA-256 with a manifest salt; ~20ms per check). No plaintext and
 * no last-4 hints ship, so guessing a code means brute-forcing 60 bits of
 * randomness × the iteration cost. Single-use is enforced per device (save
 * ledger + a device ledger outside the save); a code could be reused on a
 * second device, which is acceptable for goodwill compensation and is noted
 * in the admin sheet.
 */

import manifest from "../data/activation-codes.json" with { type: "json" };
import { sha256Bytes, bytesToHex, utf8ToBytes, concatBytes } from "./crypto-seal.js";
import { withScopeLock } from "./engine.js";

const CODE_ALPHABET_RE = /^GIR[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/u;
export const LOCAL_ACTIVATION_SALT = "GI-ACTIVATION-LOCAL-V1";
export const LOCAL_ACTIVATION_ITERATIONS = 20000;
const DEVICE_LEDGER_KEY = "greed-island:activation-ledger:v1";

export const ACTIVATION_TIER_LABELS = Object.freeze({
  150: "初行者补给 · 150 J",
  200: "探索者补给 · 200 J",
  300: "资深猎人补给 · 300 J",
  500: "玛莎多拉宝库 · 500 J",
  1000: "贪婪之岛典藏 · 1000 J",
});

export function activationTierLabel(coins) {
  const n = Math.floor(Number(coins) || 0);
  return ACTIVATION_TIER_LABELS[n] ?? `专属补偿 · ${n} J`;
}

export function normalizeActivationCode(input) {
  if (typeof input !== "string") return null;
  const cleaned = input.trim().toUpperCase().replace(/[\s\-_]+/gu, "");
  return CODE_ALPHABET_RE.test(cleaned) ? cleaned : null;
}

export function maskActivationCode(normalized) {
  return normalized ? `GIR-****-****-${normalized.slice(-4)}` : "GIR-****-****-****";
}

/** Slow local hash: h0 = SHA256(salt|code), h(i+1) = SHA256(h(i)|code). */
export function localActivationHash(normalized, { salt = LOCAL_ACTIVATION_SALT, iterations = LOCAL_ACTIVATION_ITERATIONS } = {}) {
  const codeBytes = utf8ToBytes(normalized);
  let h = sha256Bytes(concatBytes(utf8ToBytes(`${salt}|`), codeBytes));
  for (let i = 1; i < iterations; i += 1) {
    h = sha256Bytes(concatBytes(h, codeBytes));
  }
  return bytesToHex(h);
}

function manifestEntries() {
  return Array.isArray(manifest?.codes) ? manifest.codes : [];
}

/** Returns { hash, coins, tierLabel, codeHint } or null when the code is unknown. */
export function lookupLocalActivationCode(input) {
  const norm = normalizeActivationCode(input);
  if (!norm) return null;
  const entries = manifestEntries();
  if (entries.length === 0) return null;
  const hash = localActivationHash(norm, {
    salt: typeof manifest.salt === "string" ? manifest.salt : LOCAL_ACTIVATION_SALT,
    iterations: Number.isSafeInteger(manifest.iterations) ? manifest.iterations : LOCAL_ACTIVATION_ITERATIONS,
  });
  const hit = entries.find((e) => e && e.h === hash);
  if (!hit) return null;
  const coins = Math.max(1, Math.min(100_000, Math.floor(Number(hit.coins) || 0)));
  return { hash, coins, tierLabel: activationTierLabel(coins), codeHint: maskActivationCode(norm) };
}

function readDeviceActivationLedger() {
  try {
    const raw = globalThis.localStorage?.getItem(DEVICE_LEDGER_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function withDeviceActivationLedger(hash, operation) {
  // Both editions use this lock. Publish the receipt only after the save
  // transaction has persisted the balance and its own redemption record.
  return withScopeLock("activation-codes", async () => {
    const ledger = readDeviceActivationLedger();
    const result = await operation(Boolean(ledger[hash]));
    if (result.redeemed) {
      recordDeviceActivation(ledger, hash, { coins: result.coins, at: Date.now() });
    }
    return result;
  });
}

function recordDeviceActivation(ledger, hash, entry) {
  try {
    ledger[hash] = entry;
    globalThis.localStorage?.setItem(DEVICE_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    /* the save-level ledger still applies */
  }
}
