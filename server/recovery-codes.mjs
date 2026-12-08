/* Invisible admin-issued single-use recovery/compensation code utilities.
 * Shared by Node runtime, Cloudflare Worker (D1), and the admin CLI seeder.
 * Plaintext codes are NEVER stored in the database or client bundle — only
 * salted SHA-256 hashes + last-4 masked hints are persisted. */

export const RECOVERY_TIERS = Object.freeze([150, 200, 300, 500, 1000]);

export const RECOVERY_TIER_LABELS = Object.freeze({
  150: '初行者补给 · 150 J',
  200: '探索者补给 · 200 J',
  300: '资深猎人补给 · 300 J',
  500: '玛莎多拉宝库 · 500 J',
  1000: '贪婪之岛典藏 · 1000 J',
});

// 32-character Crockford-style unambiguous alphabet (excludes 0, O, 1, I)
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const HASH_DOMAIN = 'GI-RECOVERY-V1:';

export function tierLabelForCoins(coins) {
  const n = Math.floor(Number(coins) || 0);
  return RECOVERY_TIER_LABELS[n] ?? `专属补偿 · ${n} J`;
}

export function generateRecoveryCode() {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error('Web Crypto API is required to generate recovery codes');
  }
  const bytes = new Uint8Array(12);
  cryptoObj.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < 12; i += 1) {
    raw += CODE_ALPHABET[bytes[i] & 31];
  }
  return `GIR-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeRecoveryCode(input) {
  if (typeof input !== 'string') return null;
  const cleaned = input.trim().toUpperCase().replace(/[\s\-_]+/gu, '');
  if (!/^GIR[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/u.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function formatRecoveryCode(normalized) {
  if (!normalized || normalized.length !== 15) return String(normalized ?? '');
  return `${normalized.slice(0, 3)}-${normalized.slice(3, 7)}-${normalized.slice(7, 11)}-${normalized.slice(11, 15)}`;
}

export function maskRecoveryCode(code) {
  const norm = normalizeRecoveryCode(code);
  if (!norm) return 'GIR-****-****-****';
  return `GIR-****-****-${norm.slice(-4)}`;
}

export async function hashRecoveryCode(code) {
  const norm = normalizeRecoveryCode(code);
  if (!norm) return null;
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto subtle API is required to hash recovery codes');
  }
  const data = new TextEncoder().encode(`${HASH_DOMAIN}${norm}`);
  const digest = await cryptoObj.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
