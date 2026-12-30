/* Tamper-resistant Greed Island Hunter Memory Codes:
 * - GI1-... (legacy compact code): coins, luck, starter/pocket/dice status,
 *   optional hunter name/pass, 166-card Normal/Full-Art counts, and stereo dex.
 * - GI2-... (Book! full-progress code): complete gameplay progress (cards,
 *   permanent dex, stereo dex, card levels/EXP, v5/v6 sub-affixes, Book! deck
 *   & presets, widgets, consumables, overlays, story chapters, Island Map,
 *   designated trials, trade shop, unlocked packs, free vouchers, GM cards,
 *   stats, milestones) encoded with:
 *     - subVersion 7 (default): frozen v7 schema extending v6 with v4
 *       experience-unit ceilings and 017's seven-tier ladder;
 *     - subVersion 3: frozen v3 schema extending v2 with native
 *       Nen Arena / Rhythm Duel tables + rANS entropy coding + automatic
 *       lossless residual overflow patch;
 *     - subVersion 2 (legacy decode-compatible): frozen v2 schema +
 *       hypergeometric bitmaps + 32-bit rANS + lossless residual patch;
 *     - subVersion 1 (legacy decode-compatible): binary card tables + JSON tail
 *       + synchronous LZ77;
 *   sealed with SHA-256 CTR cipher + 128-bit HMAC-SHA256 authentication tag. */

import { PORTRAIT_IDS, islandPass } from "../island-pass.js";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { clampLuck, MAX_LUCK, RISK_DICE_CHARGE, TORAEMON_POCKET } from "../game-rules.js";
import { CompactCodecError, lzCompress, lzDecompress } from "./compact-lz.js";
import { RansCodecError } from "./compact-rans.js";
import { decodeProgressV2Payload, encodeProgressV2Payload } from "./memory-code-codec.js";
import { CODEC_SCHEMA_V2, CODEC_SCHEMA_V3, CODEC_SCHEMA_V4, CODEC_SCHEMA_V5, CODEC_SCHEMA_V6, CODEC_SCHEMA_V7 } from "./memory-code-schema.js";
import { sanitizeExtensions } from "@gi/runtime-contract/extensions";
import {
  bytesToUtf8,
  concatBytes,
  constantTimeBytesEqual,
  deriveSealKey,
  hmacSha256Bytes,
  randomBytes,
  sha256Bytes,
  sha256CtrXor,
  utf8ToBytes,
  xorStreamMask,
} from "./crypto-seal.js";

/* Standard Base64 (A-Z, a-z, 0-9, +, /, unpadded) so '-' is exclusively reserved
 * as a clean visual group separator and never collides with payload characters. */
const MEM_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const MEM_B64_MAP = new Int16Array(128).fill(-1);
for (let i = 0; i < MEM_B64.length; i += 1) MEM_B64_MAP[MEM_B64.charCodeAt(i)] = i;

function bytesToMemB64(data) {
  let out = "";
  let i = 0;
  for (; i + 2 < data.length; i += 3) {
    const n = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    out +=
      MEM_B64[(n >>> 18) & 63] +
      MEM_B64[(n >>> 12) & 63] +
      MEM_B64[(n >>> 6) & 63] +
      MEM_B64[n & 63];
  }
  const rem = data.length - i;
  if (rem === 1) {
    const n = data[i];
    out += MEM_B64[(n >>> 2) & 63] + MEM_B64[(n << 4) & 63];
  } else if (rem === 2) {
    const n = (data[i] << 8) | data[i + 1];
    out += MEM_B64[(n >>> 10) & 63] + MEM_B64[(n >>> 4) & 63] + MEM_B64[(n << 2) & 63];
  }
  return out;
}

function memB64ToBytes(str) {
  const clean = String(str ?? "").replace(/=+$/u, "");
  if (!clean) return new Uint8Array(0);
  if (clean.length % 4 === 1) throw new Error("Invalid length");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let outIdx = 0;
  let i = 0;
  const val = (idx) => {
    const code = clean.charCodeAt(idx);
    if (code >= 128 || MEM_B64_MAP[code] < 0) throw new Error("Invalid char");
    return MEM_B64_MAP[code];
  };
  for (; i + 3 < clean.length; i += 4) {
    const n = (val(i) << 18) | (val(i + 1) << 12) | (val(i + 2) << 6) | val(i + 3);
    out[outIdx++] = (n >>> 16) & 255;
    out[outIdx++] = (n >>> 8) & 255;
    out[outIdx++] = n & 255;
  }
  const rem = clean.length - i;
  if (rem === 2) {
    const n = (val(i) << 6) | val(i + 1);
    out[outIdx++] = (n >>> 4) & 255;
  } else if (rem === 3) {
    const n = (val(i) << 12) | (val(i + 1) << 6) | val(i + 2);
    out[outIdx++] = (n >>> 10) & 255;
    out[outIdx++] = (n >>> 2) & 255;
  }
  return out;
}

export const MEMORY_CODE_PREFIX = "GI1";
export const MEMORY_CODE_V2_PREFIX = "GI2";
export const MEMORY_CODE_VERSION = 1;
// v2 (inside GI1) adds a compact permanent stereo-art catalogue list. Keep v1
// readable so existing cards remain importable; plain exports stay v1 byte-compatible.
const MEMORY_CODE_STEREO_VERSION = 2;
const GI2_SUBVERSION_LEGACY = 1;
const GI2_SUBVERSION_RANS_V2 = 2;
const GI2_SUBVERSION_RANS_V3 = 3;
const GI2_SUBVERSION_RANS_V4 = 4;
const GI2_SUBVERSION_RANS_V5 = 5;
const GI2_SUBVERSION_RANS_V6 = 6;
const GI2_SUBVERSION_RANS_V7 = 7;
const GI2_SUBVERSION = GI2_SUBVERSION_RANS_V7;
const GI2_SALT_LENGTH = 4;
const GI2_MAC_LENGTH = 16; // 128-bit keyed HMAC-SHA256 tag
const GI2_MAX_DECOMPRESSED_BYTES = 512_000;
const GI2_MAX_BOOK_JSON_BYTES = 400_000;
const GI2_MAX_PAID_PACKS = 1_000_000;
const GI2_MAX_EXP = 1_000_000;
const GI2_MAX_TIMESTAMP = Number.MAX_SAFE_INTEGER;
const MAC_LENGTH = 8; // 64-bit keyed HMAC-SHA256 tag for GI1
const SALT_LENGTH = 2; // 16-bit per-export salt for GI1
const MAX_COINS = 10_000_000;
const MAX_COPIES_PER_VARIANT = 9999;
const MAX_USERNAME_BYTES = 32;

const V5_SUB_AFFIX_IDS = Object.freeze([
  "expand",
  "amplify",
  "haste",
  "capacity",
  "insight",
  "wander",
  "fortune",
]);
const V5_SUB_AFFIX_INDEX = new Map(V5_SUB_AFFIX_IDS.map((id, index) => [id, index]));
const V5_SUB_AFFIX_RANKS = Object.freeze(["A", "S", "SS"]);
const V5_SUB_AFFIX_RANK_INDEX = new Map(V5_SUB_AFFIX_RANKS.map((rank, index) => [rank, index]));

const COLLECTIBLE_IDS = Object.freeze(
  bundledCards.filter((card) => card && card.type !== "gm").map((card) => String(card.id)),
);
const INDEX_BY_CARD_ID = new Map(COLLECTIBLE_IDS.map((id, index) => [id, index]));
const BITMAP_BYTES = Math.ceil((COLLECTIBLE_IDS.length * 2) / 8); // 42 bytes for 166 cards

function safeJsonParse(text) {
  return JSON.parse(text, (key, value) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
    return value;
  });
}

export class MemoryCodeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MemoryCodeError";
    this.code = code;
  }
}

function writeVarint(out, value) {
  let n = Math.max(0, Math.floor(Number(value) || 0));
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n & 0x7f);
}

function readVarint(bytes, state, maxBytes = 5) {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < maxBytes; i += 1) {
    if (state.offset >= bytes.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码不完整，请确认已完整复制。");
    }
    const byte = bytes[state.offset++];
    result += (byte & 0x7f) * Math.pow(2, shift);
    if ((byte & 0x80) === 0) return result;
    shift += 7;
  }
  throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
}

function writeVarint53(out, value) {
  const safe = Number.isFinite(Number(value)) ? Math.max(0, Math.min(GI2_MAX_TIMESTAMP, Math.floor(Number(value)))) : 0;
  writeVarint(out, safe);
}

function readVarint53(bytes, state) {
  const val = readVarint(bytes, state, 8);
  if (!Number.isSafeInteger(val) || val < 0) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
  }
  return val;
}

function writeCardIndexList(out, ids) {
  writeVarint(out, ids.length);
  for (const id of ids) writeVarint(out, INDEX_BY_CARD_ID.get(id));
}

function readCardIndexList(bytes, state, errorLabel = "记忆码卡牌索引异常，已拒绝载入。") {
  const count = readVarint(bytes, state);
  if (count > COLLECTIBLE_IDS.length) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码藏卡数量超出图鉴上限。");
  }
  const out = [];
  let lastIdx = -1;
  for (let i = 0; i < count; i += 1) {
    const idx = readVarint(bytes, state);
    if (idx >= COLLECTIBLE_IDS.length || idx <= lastIdx) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", errorLabel);
    }
    lastIdx = idx;
    out.push(COLLECTIBLE_IDS[idx]);
  }
  return out;
}

function writeCopyPair(out, normal, alt) {
  const n = Math.max(0, Math.min(MAX_COPIES_PER_VARIANT, Math.floor(normal)));
  const a = Math.max(0, Math.min(MAX_COPIES_PER_VARIANT, Math.floor(alt)));
  const nNib = n >= 15 ? 15 : n;
  const aNib = a >= 15 ? 15 : a;
  out.push((nNib << 4) | aNib);
  if (nNib === 15) writeVarint(out, n - 15);
  if (aNib === 15) writeVarint(out, a - 15);
}

function readCopyPair(bytes, state) {
  if (state.offset >= bytes.length) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码卡牌数据不完整。");
  }
  const packed = bytes[state.offset++];
  let normal = (packed >>> 4) & 0x0f;
  let alt = packed & 0x0f;
  if (normal === 15) normal = 15 + readVarint(bytes, state);
  if (alt === 15) alt = 15 + readVarint(bytes, state);
  if (normal > MAX_COPIES_PER_VARIANT || alt > MAX_COPIES_PER_VARIANT) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码中包含异常卡牌张数，已拒绝载入。");
  }
  return { normal, alt };
}

/** Normalize a collection object (`{ "022|normal": 2 }`) OR API collection array into canonical map */
export function normalizeCollectionCounts(collection) {
  const map = new Map(); // cardId -> { normal, alt }
  const add = (id, variant, copies) => {
    const key = String(id ?? "");
    if (!INDEX_BY_CARD_ID.has(key)) return;
    const count = Math.max(0, Math.min(MAX_COPIES_PER_VARIANT, Math.floor(Number(copies) || 0)));
    if (count <= 0) return;
    const entry = map.get(key) ?? { normal: 0, alt: 0 };
    if (variant === "alt") entry.alt = Math.min(MAX_COPIES_PER_VARIANT, entry.alt + count);
    else entry.normal = Math.min(MAX_COPIES_PER_VARIANT, entry.normal + count);
    map.set(key, entry);
  };

  if (Array.isArray(collection)) {
    for (const item of collection) {
      if (!item) continue;
      const cid = item.cardId ?? item.card?.id ?? item.id;
      const variant = item.variant === "alt" ? "alt" : "normal";
      add(cid, variant, item.copies ?? 1);
    }
  } else if (collection && typeof collection === "object") {
    for (const [k, copies] of Object.entries(collection)) {
      const [cid, variant] = k.split("|");
      add(cid, variant === "alt" ? "alt" : "normal", copies);
    }
  }
  return map;
}

export function countsMapToCollectionRecord(map) {
  const record = {};
  for (const [cid, { normal, alt }] of map.entries()) {
    if (normal > 0) record[`${cid}|normal`] = normal;
    if (alt > 0) record[`${cid}|alt`] = alt;
  }
  return record;
}

export function summarizeProgress({
  username = null,
  coins = 0,
  luck = 0,
  starterClaimed = false,
  collection = {},
  bookState = null,
  pocketCharges = 0,
  diceCharges = RISK_DICE_CHARGE.maxCharges,
  fullProgress = undefined,
} = {}) {
  const counts = normalizeCollectionCounts(collection);
  const discovered = new Set();
  const discoveredAlts = new Set();
  let totalCopies = 0;
  for (const [cid, { normal, alt }] of counts.entries()) {
    if (normal > 0 || alt > 0) discovered.add(cid);
    if (alt > 0) discoveredAlts.add(cid);
    totalCopies += normal + alt;
  }
  if (bookState && typeof bookState === "object") {
    for (const rawId of Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked : []) {
      const id = String(rawId);
      if (INDEX_BY_CARD_ID.has(id)) discovered.add(id);
    }
    for (const rawId of Array.isArray(bookState.catalogAltUnlocked) ? bookState.catalogAltUnlocked : []) {
      const id = String(rawId);
      if (INDEX_BY_CARD_ID.has(id)) discoveredAlts.add(id);
    }
  }
  const hasBook = Boolean(bookState && typeof bookState === "object" && bookState.bookVersion != null);
  const stereoCards = hasBook && Array.isArray(bookState.catalogStereoUnlocked)
    ? new Set(bookState.catalogStereoUnlocked.map(String).filter((id) => INDEX_BY_CARD_ID.has(id))).size
    : 0;
  const deckCount = hasBook && Array.isArray(bookState.deck) ? bookState.deck.length : 0;
  const unlockedPacksCount = hasBook && Array.isArray(bookState.unlockedPacks) ? bookState.unlockedPacks.length : 0;
  const storyChapters = hasBook && Array.isArray(bookState.eventGauge?.completedMainStoryIds)
    ? bookState.eventGauge.completedMainStoryIds.length
    : 0;
  const gmUnlockedCount = hasBook && Array.isArray(bookState.gmUnlocked) ? bookState.gmUnlocked.length : 0;
  return {
    username: typeof username === "string" && username.trim() ? username.trim() : null,
    coins: Math.max(0, Math.floor(Number(coins) || 0)),
    luck: clampLuck(luck),
    starterClaimed: Boolean(starterClaimed),
    uniqueCards: discovered.size,
    altCards: discoveredAlts.size,
    totalCopies,
    collectibleCount: COLLECTIBLE_IDS.length,
    pocketCharges: Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, Math.floor(Number(pocketCharges) || 0))),
    diceCharges: Math.max(0, Math.min(RISK_DICE_CHARGE.ownedMaxCharges, Math.floor(Number(diceCharges) || 0))),
    ...(fullProgress !== undefined ? { fullProgress: Boolean(fullProgress) } : {}),
    ...(hasBook
      ? {
          stereoCards,
          deckCount,
          unlockedPacksCount,
          storyChapters,
          gmUnlockedCount,
        }
      : {}),
  };
}

function buildCardsPayload(countsMap, mode) {
  const out = [];
  if (mode === 0) {
    // Sparse mode: ownedCount + [index, copyPair]...
    const entries = [];
    for (let idx = 0; idx < COLLECTIBLE_IDS.length; idx += 1) {
      const counts = countsMap.get(COLLECTIBLE_IDS[idx]);
      if (counts && (counts.normal > 0 || counts.alt > 0)) {
        entries.push([idx, counts.normal, counts.alt]);
      }
    }
    out.push(entries.length);
    for (const [idx, normal, alt] of entries) {
      out.push(idx);
      writeCopyPair(out, normal, alt);
    }
    return new Uint8Array(out);
  }

  // Dense 2-bit bitmap mode: 42 bytes fixed + compact copy pairs only for multi/dual-variant cards
  const bitmap = new Uint8Array(BITMAP_BYTES);
  const extras = [];
  for (let idx = 0; idx < COLLECTIBLE_IDS.length; idx += 1) {
    const counts = countsMap.get(COLLECTIBLE_IDS[idx]);
    if (!counts || (counts.normal === 0 && counts.alt === 0)) continue;
    let code = 3;
    if (counts.normal === 1 && counts.alt === 0) code = 1;
    else if (counts.normal === 0 && counts.alt === 1) code = 2;
    else extras.push([counts.normal, counts.alt]);

    const bitPos = idx * 2;
    const byteIdx = bitPos >>> 3;
    const shift = 6 - (bitPos & 7);
    bitmap[byteIdx] |= (code & 0x03) << shift;
  }
  for (const b of bitmap) out.push(b);
  for (const [normal, alt] of extras) writeCopyPair(out, normal, alt);
  return new Uint8Array(out);
}

function readCardsPayload(plain, state, mode) {
  const countsMap = new Map();
  if (mode === 0) {
    if (state.offset >= plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码藏卡索引缺失。");
    }
    const ownedCount = plain[state.offset++];
    if (ownedCount > COLLECTIBLE_IDS.length) {
      throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码藏卡数量超出图鉴上限。");
    }
    let lastIdx = -1;
    for (let i = 0; i < ownedCount; i += 1) {
      if (state.offset >= plain.length) {
        throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码藏卡条目不完整。");
      }
      const idx = plain[state.offset++];
      if (idx >= COLLECTIBLE_IDS.length || idx <= lastIdx) {
        throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码卡牌索引异常，已拒绝载入。");
      }
      lastIdx = idx;
      const { normal, alt } = readCopyPair(plain, state);
      if (normal === 0 && alt === 0) {
        throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码存在空卡牌条目。");
      }
      countsMap.set(COLLECTIBLE_IDS[idx], { normal, alt });
    }
  } else if (mode === 1) {
    if (state.offset + BITMAP_BYTES > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码图鉴位图不完整。");
    }
    const bitmap = plain.slice(state.offset, state.offset + BITMAP_BYTES);
    state.offset += BITMAP_BYTES;
    const extendedIndices = [];
    for (let idx = 0; idx < COLLECTIBLE_IDS.length; idx += 1) {
      const bitPos = idx * 2;
      const byteIdx = bitPos >>> 3;
      const shift = 6 - (bitPos & 7);
      const code = (bitmap[byteIdx] >>> shift) & 0x03;
      if (code === 1) countsMap.set(COLLECTIBLE_IDS[idx], { normal: 1, alt: 0 });
      else if (code === 2) countsMap.set(COLLECTIBLE_IDS[idx], { normal: 0, alt: 1 });
      else if (code === 3) extendedIndices.push(idx);
    }
    for (const idx of extendedIndices) {
      const { normal, alt } = readCopyPair(plain, state);
      if (normal === 0 && alt === 0) {
        throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码存在无效扩展条目。");
      }
      countsMap.set(COLLECTIBLE_IDS[idx], { normal, alt });
    }
  } else {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态位异常，已拒绝载入。");
  }
  return countsMap;
}

function formatMemoryCodeGroups(prefix, rawBase64) {
  const groups = [];
  for (let i = 0; i < rawBase64.length; i += 4) {
    groups.push(rawBase64.slice(i, i + 4));
  }
  return `${prefix}-${groups.join("-")}`;
}

function gi2SealKeys(salt) {
  return {
    encKey: deriveSealKey("enc:GI2-MEMORY-CODE"),
    macKey: deriveSealKey("mac:GI2-MEMORY-CODE"),
    nonce: sha256Bytes(concatBytes(utf8ToBytes("GI2-NONCE|"), salt)).slice(0, 16),
  };
}

function sortedUniqueKnownIds(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(String).filter((id) => INDEX_BY_CARD_ID.has(id)))].sort(
    (a, b) => INDEX_BY_CARD_ID.get(a) - INDEX_BY_CARD_ID.get(b),
  );
}

function packV5AffixEntry(entry) {
  if (!entry || typeof entry !== "object") return { packed: null, overflow: false };
  const unlocked = Array.isArray(entry.unlocked) ? entry.unlocked : [];
  if (unlocked.length === 0) return { packed: null, overflow: false };
  const equippedOrder = Array.isArray(entry.equipped) ? entry.equipped.map(String) : [];
  const byId = new Map();
  for (const item of unlocked) {
    if (!item || typeof item !== "object") return { packed: null, overflow: true };
    const id = String(item.id || "");
    const rank = String(item.rank || "").toUpperCase();
    if (!V5_SUB_AFFIX_INDEX.has(id) || !V5_SUB_AFFIX_RANK_INDEX.has(rank)) {
      return { packed: null, overflow: true };
    }
    byId.set(id, { id, rank });
  }
  // Pack equipped affixes first in exact equipped order, then unequipped affixes.
  const ordered = [];
  const seen = new Set();
  for (const eqId of equippedOrder) {
    const found = byId.get(eqId);
    if (found && !seen.has(eqId)) {
      ordered.push({ ...found, equipped: true });
      seen.add(eqId);
    }
  }
  for (const item of unlocked) {
    const id = String(item.id || "");
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      ordered.push({ ...found, equipped: false });
      seen.add(id);
    }
  }
  if (ordered.length === 0 || ordered.length > 16) return { packed: null, overflow: ordered.length > 16 };
  const bytes = ordered.map(
    (a) =>
      (V5_SUB_AFFIX_INDEX.get(a.id) << 3) |
      (V5_SUB_AFFIX_RANK_INDEX.get(a.rank) << 1) |
      (a.equipped ? 1 : 0),
  );
  return { packed: bytes, overflow: false };
}

/**
 * Encode a complete Book! (v2) full-progress Hunter Memory Code (`GI2-...`).
 * Preserves 100% of gameplay state (cards, copies, permanent/alt/stereo dex,
 * card EXP/levels, v5/v6 sub-affixes, Book! deck & 3 presets, widgets,
 * consumables, overlays, story chapters, Island Map, unlocked packs, free
 * vouchers, GM cards, stats, milestones, economy, pass) while omitting bulky
 * per-pack opening logs.
 */
export function encodeFullMemoryCode(
  {
    coins = 0,
    luck = 0,
    starterClaimed = false,
    starterWelcomeGranted = undefined,
    pocketCharges = 0,
    diceCharges = RISK_DICE_CHARGE.maxCharges,
    coinAccrualAt = 0,
    diceAccrualAt = null,
    paidPacksCount = 0,
    claimedMilestones = [],
    username = null,
    pass = null,
    collection = {},
    catalogStereoUnlocked = [],
    bookState = null,
    legacyJoin = null,
    extensions = null,
  } = {},
  { salt = null, subVersion = GI2_SUBVERSION, onDiagnostics = null } = {},
) {
  const targetSubVersion = Number(subVersion);
  const maxCoinsLimit = targetSubVersion >= GI2_SUBVERSION_RANS_V6 ? (CODEC_SCHEMA_V7.maxCoins ?? 1_000_000_000) : MAX_COINS;
  const safeCoins = Math.max(0, Math.min(maxCoinsLimit, Math.floor(Number(coins) || 0)));
  const safeLuck = clampLuck(luck);
  const claimed = Boolean(starterClaimed);
  const welcomeGranted = starterWelcomeGranted === undefined ? claimed : Boolean(starterWelcomeGranted);
  const safePocket = Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, Math.floor(Number(pocketCharges) || 0)));
  const safeDice = Math.max(0, Math.min(RISK_DICE_CHARGE.ownedMaxCharges, Math.floor(Number(diceCharges) || 0)));
  const safePaidPacks = Math.max(0, Math.min(GI2_MAX_PAID_PACKS, Math.floor(Number(paidPacksCount) || 0)));
  const safeCoinAccrual = Number.isFinite(Number(coinAccrualAt)) && Number(coinAccrualAt) > 0
    ? Math.floor(Number(coinAccrualAt))
    : 0;
  const hasDiceAccrual = diceAccrualAt != null && Number.isFinite(Number(diceAccrualAt)) && Number(diceAccrualAt) > 0;
  const safeDiceAccrual = hasDiceAccrual ? Math.floor(Number(diceAccrualAt)) : 0;

  const hasBookState = Boolean(bookState && typeof bookState === "object" && !Array.isArray(bookState));
  const resolvedPass = islandPass(pass ?? bookState?.islandPass);
  const portraitIndex = resolvedPass ? PORTRAIT_IDS.indexOf(resolvedPass.portrait) + 1 : 0;
  // When bookState is present, islandPass lives verbatim inside bookState so a
  // guest keeps username === null. Without bookState, encode pass.name in username.
  const storedName = hasBookState ? username : (resolvedPass?.name ?? username);
  let nameBytes = new Uint8Array(0);
  if (typeof storedName === "string" && storedName.trim()) {
    const encoded = utf8ToBytes(storedName.trim());
    if (encoded.length <= MAX_USERNAME_BYTES) {
      nameBytes = encoded;
    }
  }
  const hasUsername = nameBytes.length > 0;
  const countsMap = normalizeCollectionCounts(collection);
  const milestones = [...new Set((Array.isArray(claimedMilestones) ? claimedMilestones : []).map((m) => String(m || "").trim()).filter(Boolean))]
    .slice(0, 16);

  let envelope;
  if (
    targetSubVersion === GI2_SUBVERSION_RANS_V2 ||
    targetSubVersion === GI2_SUBVERSION_RANS_V3 ||
    targetSubVersion === GI2_SUBVERSION_RANS_V4 ||
    targetSubVersion === GI2_SUBVERSION_RANS_V5 ||
    targetSubVersion === GI2_SUBVERSION_RANS_V6 ||
    targetSubVersion === GI2_SUBVERSION_RANS_V7
  ) {
    const schema =
      targetSubVersion === GI2_SUBVERSION_RANS_V7
        ? CODEC_SCHEMA_V7
        : targetSubVersion === GI2_SUBVERSION_RANS_V6
        ? CODEC_SCHEMA_V6
        : targetSubVersion === GI2_SUBVERSION_RANS_V5
          ? CODEC_SCHEMA_V5
          : targetSubVersion === GI2_SUBVERSION_RANS_V4
            ? CODEC_SCHEMA_V4
            : targetSubVersion === GI2_SUBVERSION_RANS_V3
              ? CODEC_SCHEMA_V3
              : CODEC_SCHEMA_V2;
    const { ransBytes, overflowBytes, hasOverflow, diagnostics } = encodeProgressV2Payload(
      {
        coins: safeCoins,
        luck: safeLuck,
        starterClaimed: claimed,
        starterWelcomeGranted: welcomeGranted,
        pocketCharges: safePocket,
        diceCharges: safeDice,
        coinAccrualAt: safeCoinAccrual,
        diceAccrualAt: hasDiceAccrual ? safeDiceAccrual : null,
        paidPacksCount: safePaidPacks,
        claimedMilestones: milestones,
        username: hasUsername ? storedName.trim() : null,
        portraitIndex,
        countsMap,
        catalogStereoUnlocked,
        bookState: hasBookState ? bookState : null,
        legacyJoin: legacyJoin && typeof legacyJoin === "object" && !Array.isArray(legacyJoin) ? legacyJoin : null,
        extensions: sanitizeExtensions(extensions),
      },
      schema,
    );
    if (typeof onDiagnostics === "function") onDiagnostics(diagnostics);
    if (!hasOverflow) {
      envelope = new Uint8Array(1 + ransBytes.length);
      envelope[0] = ((targetSubVersion & 0x07) << 1) | 0;
      envelope.set(ransBytes, 1);
    } else {
      const lenPrefix = [];
      writeVarint(lenPrefix, ransBytes.length);
      envelope = new Uint8Array(1 + lenPrefix.length + ransBytes.length + overflowBytes.length);
      envelope[0] = ((targetSubVersion & 0x07) << 1) | 1;
      envelope.set(lenPrefix, 1);
      envelope.set(ransBytes, 1 + lenPrefix.length);
      envelope.set(overflowBytes, 1 + lenPrefix.length + ransBytes.length);
    }
  } else {
    const sparsePayload = buildCardsPayload(countsMap, 0);
    const densePayload = buildCardsPayload(countsMap, 1);
    const cardsMode = densePayload.length < sparsePayload.length ? 1 : 0;
    const cardsPayload = cardsMode === 1 ? densePayload : sparsePayload;

    // Permanent dex deltas not already implied by physical collection ownership
    const extraCatalogUnlocked = sortedUniqueKnownIds(bookState?.catalogUnlocked).filter((id) => {
      const entry = countsMap.get(id);
      return !entry || (entry.normal === 0 && entry.alt === 0);
    });
    const extraCatalogAltUnlocked = sortedUniqueKnownIds(bookState?.catalogAltUnlocked).filter((id) => {
      const entry = countsMap.get(id);
      return !entry || entry.alt === 0;
    });
    const stereoIds = sortedUniqueKnownIds(
      Array.isArray(bookState?.catalogStereoUnlocked) ? bookState.catalogStereoUnlocked : catalogStereoUnlocked,
    );

    // Binary-packed per-card EXP and v5/v6 sub-affixes; any non-standard entries
    // fall through into bookStateTail so nothing is ever lost.
    const cardExpEntries = [];
    const overflowCardExp = {};
    if (hasBookState && bookState.cardExp && typeof bookState.cardExp === "object") {
      const sortedExp = [];
      for (const [cid, rawVal] of Object.entries(bookState.cardExp)) {
        const val = Math.floor(Number(rawVal) || 0);
        if (val <= 0) continue;
        const idx = INDEX_BY_CARD_ID.get(String(cid));
        if (idx !== undefined && val <= GI2_MAX_EXP) {
          sortedExp.push([idx, val]);
        } else {
          overflowCardExp[String(cid)] = val;
        }
      }
      sortedExp.sort((a, b) => a[0] - b[0]);
      for (const item of sortedExp) cardExpEntries.push(item);
    }

    const v5AffixEntries = [];
    const overflowV5Affixes = {};
    if (hasBookState && bookState.v5Affixes && typeof bookState.v5Affixes === "object") {
      const sortedAffixes = [];
      for (const [cid, entry] of Object.entries(bookState.v5Affixes)) {
        const idx = INDEX_BY_CARD_ID.get(String(cid));
        if (idx === undefined) {
          if (entry && typeof entry === "object") overflowV5Affixes[String(cid)] = entry;
          continue;
        }
        const { packed, overflow } = packV5AffixEntry(entry);
        if (overflow) {
          overflowV5Affixes[String(cid)] = entry;
        } else if (packed && packed.length > 0) {
          sortedAffixes.push([idx, packed]);
        }
      }
      sortedAffixes.sort((a, b) => a[0] - b[0]);
      for (const item of sortedAffixes) v5AffixEntries.push(item);
    }

    const hasLegacyJoin = Boolean(legacyJoin && typeof legacyJoin === "object" && !Array.isArray(legacyJoin));
    const legacyJoinBytes = hasLegacyJoin ? utf8ToBytes(JSON.stringify(legacyJoin)) : new Uint8Array(0);

    let bookTailBytes = new Uint8Array(0);
    if (hasBookState) {
      const tail = {};
      for (const [k, v] of Object.entries(bookState)) {
        if (
          k === "cardAffixes" ||
          k === "cardExp" ||
          k === "v5Affixes" ||
          k === "catalogUnlocked" ||
          k === "catalogAltUnlocked" ||
          k === "catalogStereoUnlocked" ||
          k === "betaMigration"
        ) {
          continue;
        }
        if (v === undefined) continue;
        tail[k] = v;
      }
      if (Object.keys(overflowCardExp).length > 0) tail.cardExp = overflowCardExp;
      if (Object.keys(overflowV5Affixes).length > 0) tail.v5Affixes = overflowV5Affixes;
      const unknownCatalog = (Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked : [])
        .map(String)
        .filter((id) => !INDEX_BY_CARD_ID.has(id));
      if (unknownCatalog.length > 0) tail.catalogUnlocked = [...new Set(unknownCatalog)];
      const unknownAltCatalog = (Array.isArray(bookState.catalogAltUnlocked) ? bookState.catalogAltUnlocked : [])
        .map(String)
        .filter((id) => !INDEX_BY_CARD_ID.has(id));
      if (unknownAltCatalog.length > 0) tail.catalogAltUnlocked = [...new Set(unknownAltCatalog)];
      bookTailBytes = utf8ToBytes(JSON.stringify(tail));
    }

    const body = [];
    const flags =
      (claimed ? 1 : 0) |
      ((welcomeGranted ? 1 : 0) << 1) |
      ((hasUsername ? 1 : 0) << 2) |
      ((hasDiceAccrual ? 1 : 0) << 3) |
      ((hasBookState ? 1 : 0) << 4) |
      ((hasLegacyJoin ? 1 : 0) << 5);
    body.push(flags);
    body.push(safeLuck & 0x7f);
    body.push(((safePocket & 0x03) << 6) | ((safeDice & 0x07) << 3) | (portraitIndex & 0x07));
    writeVarint(body, safeCoins);
    writeVarint(body, safePaidPacks);
    writeVarint53(body, safeCoinAccrual);
    if (hasDiceAccrual) writeVarint53(body, safeDiceAccrual);
    if (hasUsername) {
      body.push(nameBytes.length);
      for (const b of nameBytes) body.push(b);
    }

    body.push(cardsMode);
    for (const b of cardsPayload) body.push(b);

    writeCardIndexList(body, extraCatalogUnlocked);
    writeCardIndexList(body, extraCatalogAltUnlocked);
    writeCardIndexList(body, stereoIds);

    writeVarint(body, cardExpEntries.length);
    for (const [idx, exp] of cardExpEntries) {
      body.push(idx);
      writeVarint(body, exp);
    }

    writeVarint(body, v5AffixEntries.length);
    for (const [idx, packed] of v5AffixEntries) {
      body.push(idx);
      body.push(packed.length);
      for (const b of packed) body.push(b);
    }

    body.push(milestones.length);
    for (const m of milestones) {
      const mb = utf8ToBytes(m).slice(0, 64);
      body.push(mb.length);
      for (const b of mb) body.push(b);
    }

    if (hasLegacyJoin) {
      writeVarint(body, legacyJoinBytes.length);
      for (const b of legacyJoinBytes) body.push(b);
    }

    if (hasBookState) {
      writeVarint(body, bookTailBytes.length);
      for (const b of bookTailBytes) body.push(b);
    }

    const plainPayload = new Uint8Array(body);
    const compressed = lzCompress(plainPayload);
    const useCompression = compressed.length < plainPayload.length;
    const innerBytes = useCompression ? compressed : plainPayload;
    envelope = new Uint8Array(1 + innerBytes.length);
    envelope[0] = ((GI2_SUBVERSION_LEGACY & 0x07) << 1) | (useCompression ? 1 : 0);
    envelope.set(innerBytes, 1);
  }

  const usedSalt = salt instanceof Uint8Array && salt.length === GI2_SALT_LENGTH ? salt : randomBytes(GI2_SALT_LENGTH);
  const { encKey, macKey, nonce } = gi2SealKeys(usedSalt);
  const sealedBody = sha256CtrXor(envelope, encKey, nonce);
  const tag = hmacSha256Bytes(macKey, concatBytes(utf8ToBytes("GI2|"), usedSalt, sealedBody)).slice(0, GI2_MAC_LENGTH);

  const frame = concatBytes(usedSalt, sealedBody, tag);
  return `${MEMORY_CODE_V2_PREFIX}-${bytesToMemB64(frame)}`;
}

function decodeMemoryCodeV2Rans(envelope, hasOverflow, subVersion = GI2_SUBVERSION_RANS_V2) {
  let ransBytes;
  let overflowBytes = null;
  if (!hasOverflow) {
    ransBytes = envelope.slice(1);
  } else {
    const st = { offset: 1 };
    const ransLen = readVarint(envelope, st);
    if (ransLen < 4 || st.offset + ransLen > envelope.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码压缩数据不完整。");
    }
    ransBytes = envelope.slice(st.offset, st.offset + ransLen);
    overflowBytes = envelope.slice(st.offset + ransLen);
    if (overflowBytes.length === 0) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码扩展数据缺失。");
    }
  }
  const schema =
    subVersion === GI2_SUBVERSION_RANS_V7
      ? CODEC_SCHEMA_V7
      : subVersion === GI2_SUBVERSION_RANS_V6
      ? CODEC_SCHEMA_V6
      : subVersion === GI2_SUBVERSION_RANS_V5
        ? CODEC_SCHEMA_V5
        : subVersion === GI2_SUBVERSION_RANS_V4
          ? CODEC_SCHEMA_V4
          : subVersion === GI2_SUBVERSION_RANS_V3
            ? CODEC_SCHEMA_V3
            : CODEC_SCHEMA_V2;
  let decoded;
  try {
    decoded = decodeProgressV2Payload(ransBytes, overflowBytes, schema);
  } catch (err) {
    if (err instanceof RansCodecError) {
      if (err.code === "RANS_OUT_OF_BOUNDS") {
        throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码数值超出有效范围，已拒绝载入。");
      }
      if (err.code === "RANS_TRUNCATED") {
        throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码不完整，请确认已完整复制。");
      }
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码压缩数据受损，无法解析。");
    }
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
  }

  const collection = countsMapToCollectionRecord(decoded.countsMap);
  const portrait = PORTRAIT_IDS[decoded.portraitIndex - 1] ?? null;
  const pass = decoded.hasBookState
    ? islandPass(decoded.bookState?.islandPass)
    : islandPass({ name: decoded.username, portrait });
  const progress = {
    version: 2,
    format: "gi2",
    subVersion,
    edition: 2,
    fullProgress: decoded.hasBookState,
    mode: `rans-v${subVersion}`,
    coins: decoded.coins,
    luck: decoded.luck,
    starterClaimed: decoded.starterClaimed,
    starterWelcomeGranted: decoded.starterWelcomeGranted,
    pocketCharges: decoded.pocketCharges,
    diceCharges: decoded.diceCharges,
    coinAccrualAt: decoded.coinAccrualAt,
    diceAccrualAt: decoded.diceAccrualAt,
    paidPacksCount: decoded.paidPacksCount,
    claimedMilestones: decoded.claimedMilestones,
    username: decoded.username,
    ...(pass ? { islandPass: pass } : {}),
    collection,
    ...(decoded.catalogStereoUnlocked.length > 0 ? { catalogStereoUnlocked: decoded.catalogStereoUnlocked } : {}),
    ...(decoded.bookState ? { bookState: decoded.bookState } : {}),
    ...(decoded.legacyJoin ? { legacyJoin: decoded.legacyJoin } : {}),
    ...(decoded.extensions ? { extensions: decoded.extensions } : {}),
  };
  return {
    kind: "memory-code",
    format: "gi2",
    progress,
    summary: summarizeProgress({
      ...progress,
      username: pass?.name ?? decoded.username,
      bookState: decoded.bookState,
      fullProgress: decoded.hasBookState,
    }),
  };
}

function decodeMemoryCodeV2(b64Part) {
  let frame;
  try {
    frame = memB64ToBytes(b64Part);
  } catch {
    throw new MemoryCodeError("MEMORY_CODE_CHARS", "记忆码包含非法字符，请检查是否完整复制。");
  }
  if (frame.length < GI2_SALT_LENGTH + 5 + GI2_MAC_LENGTH) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码长度不足，可能未完整复制。");
  }

  const salt = frame.slice(0, GI2_SALT_LENGTH);
  const sealedBody = frame.slice(GI2_SALT_LENGTH, frame.length - GI2_MAC_LENGTH);
  const providedTag = frame.slice(frame.length - GI2_MAC_LENGTH);
  const { encKey, macKey, nonce } = gi2SealKeys(salt);
  const expectedTag = hmacSha256Bytes(macKey, concatBytes(utf8ToBytes("GI2|"), salt, sealedBody)).slice(0, GI2_MAC_LENGTH);
  if (!constantTimeBytesEqual(providedTag, expectedTag)) {
    throw new MemoryCodeError(
      "MEMORY_CODE_TAMPERED",
      "记忆码封缄校验未通过：内容已被改动或复制残缺，已拒绝载入。",
    );
  }

  const envelope = sha256CtrXor(sealedBody, encKey, nonce);
  const envFlags = envelope[0];
  const subVersion = (envFlags >>> 1) & 0x07;
  if ((envFlags & 0xf0) !== 0) {
    throw new MemoryCodeError("MEMORY_CODE_VERSION", `不支持的记忆码版本（v${subVersion}）。`);
  }
  if (
    subVersion === GI2_SUBVERSION_RANS_V2 ||
    subVersion === GI2_SUBVERSION_RANS_V3 ||
    subVersion === GI2_SUBVERSION_RANS_V4 ||
    subVersion === GI2_SUBVERSION_RANS_V5 ||
    subVersion === GI2_SUBVERSION_RANS_V6 ||
    subVersion === GI2_SUBVERSION_RANS_V7
  ) {
    return decodeMemoryCodeV2Rans(envelope, Boolean(envFlags & 0x01), subVersion);
  }
  if (subVersion !== GI2_SUBVERSION_LEGACY) {
    throw new MemoryCodeError("MEMORY_CODE_VERSION", `不支持的记忆码版本（v${subVersion}）。`);
  }
  const compressed = Boolean(envFlags & 0x01);
  let plain;
  try {
    plain = compressed
      ? lzDecompress(envelope.slice(1), { maxBytes: GI2_MAX_DECOMPRESSED_BYTES })
      : envelope.slice(1);
  } catch (err) {
    if (err instanceof CompactCodecError) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码压缩数据受损，无法解析。");
    }
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
  }

  const state = { offset: 0 };
  if (plain.length < 4) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码状态数据不完整。");
  }
  const flags = plain[state.offset++];
  if ((flags & 0xc0) !== 0) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态位异常，已拒绝载入。");
  }
  const starterClaimed = Boolean(flags & 0x01);
  const starterWelcomeGranted = Boolean(flags & 0x02);
  const hasUsername = Boolean(flags & 0x04);
  const hasDiceAccrual = Boolean(flags & 0x08);
  const hasBookState = Boolean(flags & 0x10);
  const hasLegacyJoin = Boolean(flags & 0x20);

  const luck = plain[state.offset++];
  if (luck > MAX_LUCK) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态位异常，已拒绝载入。");
  }
  const chargesByte = plain[state.offset++];
  const pocketCharges = (chargesByte >>> 6) & 0x03;
  const diceCharges = (chargesByte >>> 3) & 0x07;
  const portraitIndex = chargesByte & 0x07;
  if (pocketCharges > TORAEMON_POCKET.maxCharges || diceCharges > RISK_DICE_CHARGE.ownedMaxCharges) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码蓄力槽位异常，已拒绝载入。");
  }

  const coins = readVarint(plain, state);
  if (coins > MAX_COINS) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码金币数超出有效范围，已拒绝载入。");
  }
  const paidPacksCount = readVarint(plain, state);
  if (paidPacksCount > GI2_MAX_PAID_PACKS) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码状态位异常，已拒绝载入。");
  }
  const coinAccrualAtRaw = readVarint53(plain, state);
  const coinAccrualAt = coinAccrualAtRaw > 0 ? coinAccrualAtRaw : null;
  const diceAccrualAt = hasDiceAccrual ? readVarint53(plain, state) : null;

  let username = null;
  if (hasUsername) {
    if (state.offset >= plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码猎人名数据不完整。");
    }
    const nameLen = plain[state.offset++];
    if (nameLen > MAX_USERNAME_BYTES || state.offset + nameLen > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码猎人名长度异常。");
    }
    username = bytesToUtf8(plain.slice(state.offset, state.offset + nameLen));
    state.offset += nameLen;
  }

  if (state.offset >= plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码藏卡索引缺失。");
  }
  const cardsMode = plain[state.offset++];
  const countsMap = readCardsPayload(plain, state, cardsMode);
  const collection = countsMapToCollectionRecord(countsMap);

  const extraCatalogUnlocked = readCardIndexList(plain, state);
  const extraCatalogAltUnlocked = readCardIndexList(plain, state);
  const catalogStereoUnlocked = readCardIndexList(plain, state, "记忆码立体全幅索引异常，已拒绝载入。");

  const expCount = readVarint(plain, state);
  if (expCount > COLLECTIBLE_IDS.length) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码藏卡数量超出图鉴上限。");
  }
  const cardExp = {};
  let lastExpIdx = -1;
  for (let i = 0; i < expCount; i += 1) {
    if (state.offset >= plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码卡牌数据不完整。");
    }
    const idx = plain[state.offset++];
    if (idx >= COLLECTIBLE_IDS.length || idx <= lastExpIdx) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码卡牌索引异常，已拒绝载入。");
    }
    lastExpIdx = idx;
    const exp = readVarint(plain, state);
    if (exp <= 0 || exp > GI2_MAX_EXP) {
      throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码数值异常，无法解析。");
    }
    cardExp[COLLECTIBLE_IDS[idx]] = exp;
  }

  const affixCardCount = readVarint(plain, state);
  if (affixCardCount > COLLECTIBLE_IDS.length) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码藏卡数量超出图鉴上限。");
  }
  const v5Affixes = {};
  let lastAffixIdx = -1;
  for (let i = 0; i < affixCardCount; i += 1) {
    if (state.offset + 2 > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码卡牌数据不完整。");
    }
    const idx = plain[state.offset++];
    if (idx >= COLLECTIBLE_IDS.length || idx <= lastAffixIdx) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码卡牌索引异常，已拒绝载入。");
    }
    lastAffixIdx = idx;
    const count = plain[state.offset++];
    if (count === 0 || count > 16 || state.offset + count > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码卡牌数据不完整。");
    }
    const unlocked = [];
    const equipped = [];
    for (let j = 0; j < count; j += 1) {
      const b = plain[state.offset++];
      const ai = (b >>> 3) & 0x07;
      const ri = (b >>> 1) & 0x03;
      const isEq = Boolean(b & 0x01);
      if (ai >= V5_SUB_AFFIX_IDS.length || ri >= V5_SUB_AFFIX_RANKS.length) {
        throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
      }
      const id = V5_SUB_AFFIX_IDS[ai];
      const rank = V5_SUB_AFFIX_RANKS[ri];
      unlocked.push({ id, rank });
      if (isEq) equipped.push(id);
    }
    v5Affixes[COLLECTIBLE_IDS[idx]] = { unlocked, equipped };
  }

  if (state.offset >= plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码状态数据不完整。");
  }
  const milestoneCount = plain[state.offset++];
  if (milestoneCount > 16) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态位异常，已拒绝载入。");
  }
  const claimedMilestones = [];
  for (let i = 0; i < milestoneCount; i += 1) {
    if (state.offset >= plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码状态数据不完整。");
    }
    const len = plain[state.offset++];
    if (len === 0 || len > 64 || state.offset + len > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态数据不完整。");
    }
    claimedMilestones.push(bytesToUtf8(plain.slice(state.offset, state.offset + len)));
    state.offset += len;
  }

  let legacyJoin = null;
  if (hasLegacyJoin) {
    const len = readVarint(plain, state);
    if (len === 0 || len > 4096 || state.offset + len > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态数据不完整。");
    }
    try {
      const parsed = safeJsonParse(bytesToUtf8(plain.slice(state.offset, state.offset + len)));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not object");
      }
      legacyJoin = parsed;
    } catch {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
    }
    state.offset += len;
  }

  let bookState = null;
  if (hasBookState) {
    const len = readVarint(plain, state);
    if (len === 0 || len > GI2_MAX_BOOK_JSON_BYTES || state.offset + len > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态数据不完整。");
    }
    let tail;
    try {
      tail = safeJsonParse(bytesToUtf8(plain.slice(state.offset, state.offset + len)));
      if (!tail || typeof tail !== "object" || Array.isArray(tail)) {
        throw new Error("not object");
      }
    } catch {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码数值异常，无法解析。");
    }
    state.offset += len;

    const physicalOwned = [];
    const physicalAlts = [];
    for (const [cid, { normal, alt }] of countsMap.entries()) {
      if (normal > 0 || alt > 0) physicalOwned.push(cid);
      if (alt > 0) physicalAlts.push(cid);
    }
    const catalogUnlocked = [...new Set([
      ...physicalOwned,
      ...extraCatalogUnlocked,
      ...catalogStereoUnlocked,
      ...(Array.isArray(tail.catalogUnlocked) ? tail.catalogUnlocked.map(String) : []),
    ])];
    const catalogAltUnlocked = [...new Set([
      ...physicalAlts,
      ...extraCatalogAltUnlocked,
      ...catalogStereoUnlocked,
      ...(Array.isArray(tail.catalogAltUnlocked) ? tail.catalogAltUnlocked.map(String) : []),
    ])];
    const mergedCardExp = {
      ...(tail.cardExp && typeof tail.cardExp === "object" ? tail.cardExp : {}),
      ...cardExp,
    };
    const mergedV5Affixes = {
      ...(tail.v5Affixes && typeof tail.v5Affixes === "object" ? tail.v5Affixes : {}),
      ...v5Affixes,
    };
    bookState = {
      ...tail,
      bookVersion: Number(tail.bookVersion) >= 2 ? Number(tail.bookVersion) : 2,
      cardExp: mergedCardExp,
      v5Affixes: mergedV5Affixes,
      catalogUnlocked,
      catalogAltUnlocked,
      catalogStereoUnlocked,
      betaMigration: null,
    };
  }

  if (state.offset !== plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码包含多余尾部字节，已拒绝载入。");
  }

  const portrait = PORTRAIT_IDS[portraitIndex - 1] ?? null;
  const pass = hasBookState
    ? islandPass(bookState?.islandPass)
    : islandPass({ name: username, portrait });

  const progress = {
    version: 2,
    format: "gi2",
    edition: 2,
    fullProgress: hasBookState,
    mode: cardsMode === 1 ? "dense" : "sparse",
    coins,
    luck,
    starterClaimed,
    starterWelcomeGranted,
    pocketCharges,
    diceCharges,
    coinAccrualAt,
    diceAccrualAt,
    paidPacksCount,
    claimedMilestones,
    username,
    ...(pass ? { islandPass: pass } : {}),
    collection,
    ...(catalogStereoUnlocked.length > 0 ? { catalogStereoUnlocked } : {}),
    ...(bookState ? { bookState } : {}),
    ...(legacyJoin ? { legacyJoin } : {}),
  };

  return {
    kind: "memory-code",
    format: "gi2",
    progress,
    summary: summarizeProgress({
      ...progress,
      username: pass?.name ?? username,
      bookState,
      fullProgress: hasBookState,
    }),
  };
}

export function encodeMemoryCode(
  {
    coins = 0,
    luck = 0,
    starterClaimed = false,
    starterWelcomeGranted = undefined,
    pocketCharges = 0,
    diceCharges = RISK_DICE_CHARGE.maxCharges,
    username = null,
    pass = null,
    collection = {},
    catalogStereoUnlocked = [],
  } = {},
  { salt = null, edition = 1 } = {},
) {
  const safeCoins = Math.max(0, Math.min(MAX_COINS, Math.floor(Number(coins) || 0)));
  const safeLuck = clampLuck(luck);
  const claimed = Boolean(starterClaimed);
  const welcomeGranted = starterWelcomeGranted === undefined ? claimed : Boolean(starterWelcomeGranted);
  const safePocket = Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, Math.floor(Number(pocketCharges) || 0)));
  const safeDice = Math.max(0, Math.min(RISK_DICE_CHARGE.ownedMaxCharges, Math.floor(Number(diceCharges) || 0)));

  // The compact code restores a guest, never account credentials.
  const identity = Number(edition) === 2 ? islandPass(pass) : null;
  const displayName = identity?.name ?? username;
  const portraitIndex = identity ? PORTRAIT_IDS.indexOf(identity.portrait) + 1 : 0;
  let nameBytes = new Uint8Array(0);
  if (typeof displayName === "string" && displayName.trim()) {
    const encoded = utf8ToBytes(displayName.trim());
    if (encoded.length <= MAX_USERNAME_BYTES) {
      nameBytes = encoded;
    }
  }
  const hasUsername = nameBytes.length > 0;

  const countsMap = normalizeCollectionCounts(collection);
  const stereoIds = [...new Set(
    (Array.isArray(catalogStereoUnlocked) ? catalogStereoUnlocked : [])
      .map(String)
      .filter((id) => INDEX_BY_CARD_ID.has(id)),
  )]
    .sort((a, b) => INDEX_BY_CARD_ID.get(a) - INDEX_BY_CARD_ID.get(b));
  const wireVersion = stereoIds.length > 0 ? MEMORY_CODE_STEREO_VERSION : MEMORY_CODE_VERSION;
  const sparsePayload = buildCardsPayload(countsMap, 0);
  const densePayload = buildCardsPayload(countsMap, 1);
  const mode = densePayload.length < sparsePayload.length ? 1 : 0;
  const cardsPayload = mode === 1 ? densePayload : sparsePayload;

  const body = [];
  const header0 =
    ((wireVersion & 0x0f) << 4) |
    ((mode & 0x01) << 3) |
    ((claimed ? 1 : 0) << 2) |
    ((welcomeGranted ? 1 : 0) << 1) |
    (hasUsername ? 1 : 0);
  // Low bit = edition flag: 0 = first edition (v1 shop), 1 = Book! edition (v2).
  // v1 decoders reject a set bit, which keeps the two editions' saves apart.
  const header1 = ((safeLuck & 0x7f) << 1) | (Number(edition) === 2 ? 1 : 0);
  body.push(header0, header1);

  writeVarint(body, safeCoins);
  body.push(((safePocket & 0x03) << 6) | ((safeDice & 0x07) << 3) | portraitIndex);

  if (hasUsername) {
    body.push(nameBytes.length);
    for (const b of nameBytes) body.push(b);
  }
  for (const b of cardsPayload) body.push(b);
  if (wireVersion >= MEMORY_CODE_STEREO_VERSION) {
    writeVarint(body, stereoIds.length);
    for (const id of stereoIds) writeVarint(body, INDEX_BY_CARD_ID.get(id));
  }

  const plainBody = new Uint8Array(body);
  const usedSalt = salt instanceof Uint8Array && salt.length === SALT_LENGTH ? salt : randomBytes(SALT_LENGTH);
  const sealedBody = xorStreamMask(plainBody, usedSalt, "GI1-MEMORY-CODE");
  const macKey = deriveSealKey("mac:GI1-MEMORY-CODE");
  const fullMac = hmacSha256Bytes(macKey, concatBytes(usedSalt, sealedBody));
  const tag = fullMac.slice(0, MAC_LENGTH);

  const frame = concatBytes(usedSalt, sealedBody, tag);
  return formatMemoryCodeGroups(MEMORY_CODE_PREFIX, bytesToMemB64(frame));
}

export function decodeMemoryCode(rawInput) {
  const raw = String(rawInput ?? "").trim();
  if (!raw) {
    throw new MemoryCodeError("MEMORY_CODE_EMPTY", "请输入猎人记忆码。");
  }
  const compact = raw.replace(/[\s-]+/gu, "");
  const upper = compact.toUpperCase();
  if (upper.startsWith(MEMORY_CODE_V2_PREFIX)) {
    return decodeMemoryCodeV2(compact.slice(MEMORY_CODE_V2_PREFIX.length));
  }
  if (!upper.startsWith(MEMORY_CODE_PREFIX)) {
    throw new MemoryCodeError("MEMORY_CODE_PREFIX", "记忆码格式无效，应以 GI2- 或 GI1- 开头。");
  }
  const b64Part = compact.slice(MEMORY_CODE_PREFIX.length);
  let frame;
  try {
    frame = memB64ToBytes(b64Part);
  } catch {
    throw new MemoryCodeError("MEMORY_CODE_CHARS", "记忆码包含非法字符，请检查是否完整复制。");
  }

  if (frame.length < SALT_LENGTH + 4 + MAC_LENGTH) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码长度不足，可能未完整复制。");
  }

  const salt = frame.slice(0, SALT_LENGTH);
  const sealedBody = frame.slice(SALT_LENGTH, frame.length - MAC_LENGTH);
  const providedTag = frame.slice(frame.length - MAC_LENGTH);

  const macKey = deriveSealKey("mac:GI1-MEMORY-CODE");
  const expectedTag = hmacSha256Bytes(macKey, concatBytes(salt, sealedBody)).slice(0, MAC_LENGTH);
  if (!constantTimeBytesEqual(providedTag, expectedTag)) {
    throw new MemoryCodeError(
      "MEMORY_CODE_TAMPERED",
      "记忆码封缄校验未通过：内容已被改动或复制残缺，已拒绝载入。",
    );
  }

  const plain = xorStreamMask(sealedBody, salt, "GI1-MEMORY-CODE");
  const state = { offset: 0 };

  const header0 = plain[state.offset++];
  const header1 = plain[state.offset++];
  const version = (header0 >>> 4) & 0x0f;
  if (version !== MEMORY_CODE_VERSION && version !== MEMORY_CODE_STEREO_VERSION) {
    throw new MemoryCodeError("MEMORY_CODE_VERSION", `不支持的记忆码版本（v${version}）。`);
  }
  const mode = (header0 >>> 3) & 0x01;
  const starterClaimed = Boolean((header0 >>> 2) & 0x01);
  const starterWelcomeGranted = Boolean((header0 >>> 1) & 0x01);
  const hasUsername = Boolean(header0 & 0x01);

  const luck = (header1 >>> 1) & 0x7f;
  const edition = (header1 & 0x01) === 1 ? 2 : 1;
  if (luck > MAX_LUCK) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码状态位异常，已拒绝载入。");
  }

  const coins = readVarint(plain, state);
  if (coins > MAX_COINS) {
    throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码金币数超出有效范围，已拒绝载入。");
  }

  if (state.offset >= plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码状态数据不完整。");
  }
  const chargesByte = plain[state.offset++];
  const pocketCharges = (chargesByte >>> 6) & 0x03;
  const diceCharges = (chargesByte >>> 3) & 0x07;
  if (pocketCharges > TORAEMON_POCKET.maxCharges || diceCharges > RISK_DICE_CHARGE.ownedMaxCharges) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码蓄力槽位异常，已拒绝载入。");
  }

  let username = null;
  if (hasUsername) {
    if (state.offset >= plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_TRUNCATED", "记忆码猎人名数据不完整。");
    }
    const nameLen = plain[state.offset++];
    if (nameLen > MAX_USERNAME_BYTES || state.offset + nameLen > plain.length) {
      throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码猎人名长度异常。");
    }
    username = bytesToUtf8(plain.slice(state.offset, state.offset + nameLen));
    state.offset += nameLen;
  }

  const countsMap = readCardsPayload(plain, state, mode);

  const collection = countsMapToCollectionRecord(countsMap);
  const catalogStereoUnlocked = version >= MEMORY_CODE_STEREO_VERSION
    ? readCardIndexList(plain, state, "记忆码立体全幅索引异常，已拒绝载入。")
    : [];
  if (state.offset !== plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码包含多余尾部字节，已拒绝载入。");
  }
  const portrait = edition === 2 ? PORTRAIT_IDS[(chargesByte & 7) - 1] : null;
  const pass = islandPass({ name: username, portrait });
  const progress = {
    version,
    format: "gi1",
    edition,
    fullProgress: false,
    mode: mode === 1 ? "dense" : "sparse",
    coins,
    luck,
    starterClaimed,
    starterWelcomeGranted,
    pocketCharges,
    diceCharges,
    username,
    ...(pass ? { islandPass: pass } : {}),
    collection,
    ...(catalogStereoUnlocked.length > 0 ? { catalogStereoUnlocked } : {}),
  };
  return {
    kind: "memory-code",
    format: "gi1",
    progress,
    summary: summarizeProgress({ ...progress, fullProgress: false }),
  };
}
