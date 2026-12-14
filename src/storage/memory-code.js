/* Ultra-compact, tamper-resistant Greed Island Hunter Memory Code (GI1-...).
 * Encodes ONLY bounded progress state (coins, luck, starter/pocket/dice status,
 * optional hunter name, and all 166 collectible cards Normal/Full-Art counts)
 * using automatic Sparse/Dense 2-bit bit-packing + 16-bit salt stream whitening
 * + 64-bit HMAC-SHA256 authentication tag.
 *
 * Bounded length: ~27 chars (new player) -> ~85 chars (25 cards) -> <= 305 chars (166/166 max). */

import { PORTRAIT_IDS, islandPass } from "../island-pass.js";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { clampLuck, MAX_LUCK, RISK_DICE_CHARGE, TORAEMON_POCKET } from "../game-rules.js";
import {
  bytesToUtf8,
  concatBytes,
  constantTimeBytesEqual,
  deriveSealKey,
  hmacSha256Bytes,
  randomBytes,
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
export const MEMORY_CODE_VERSION = 1;
// v2 adds a compact permanent stereo-art catalogue list. Keep v1 readable so
// existing cards remain importable; plain exports stay v1 byte-compatible.
const MEMORY_CODE_STEREO_VERSION = 2;
const MAC_LENGTH = 8; // 64-bit keyed HMAC-SHA256 tag
const SALT_LENGTH = 2; // 16-bit per-export salt
const MAX_COINS = 10_000_000;
const MAX_COPIES_PER_VARIANT = 9999;
const MAX_USERNAME_BYTES = 32;

const COLLECTIBLE_IDS = Object.freeze(
  bundledCards.filter((card) => card && card.type !== "gm").map((card) => String(card.id)),
);
const INDEX_BY_CARD_ID = new Map(COLLECTIBLE_IDS.map((id, index) => [id, index]));
const BITMAP_BYTES = Math.ceil((COLLECTIBLE_IDS.length * 2) / 8); // 42 bytes for 166 cards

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

function readVarint(bytes, state) {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < 5; i += 1) {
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
  pocketCharges = 0,
  diceCharges = RISK_DICE_CHARGE.maxCharges,
} = {}) {
  const counts = normalizeCollectionCounts(collection);
  let uniqueCards = 0;
  let altCards = 0;
  let totalCopies = 0;
  for (const { normal, alt } of counts.values()) {
    if (normal > 0 || alt > 0) uniqueCards += 1;
    if (alt > 0) altCards += 1;
    totalCopies += normal + alt;
  }
  return {
    username: typeof username === "string" && username.trim() ? username.trim() : null,
    coins: Math.max(0, Math.floor(Number(coins) || 0)),
    luck: clampLuck(luck),
    starterClaimed: Boolean(starterClaimed),
    uniqueCards,
    altCards,
    totalCopies,
    collectibleCount: COLLECTIBLE_IDS.length,
    pocketCharges: Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, Math.floor(Number(pocketCharges) || 0))),
    diceCharges: Math.max(0, Math.min(RISK_DICE_CHARGE.ownedMaxCharges, Math.floor(Number(diceCharges) || 0))),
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

function formatMemoryCodeGroups(prefix, rawBase64) {
  const groups = [];
  for (let i = 0; i < rawBase64.length; i += 4) {
    groups.push(rawBase64.slice(i, i + 4));
  }
  return `${prefix}-${groups.join("-")}`;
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
  if (!compact.toUpperCase().startsWith(MEMORY_CODE_PREFIX)) {
    throw new MemoryCodeError("MEMORY_CODE_PREFIX", "记忆码格式无效，应以 GI1- 开头。");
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
  } else {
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
  }

  const collection = countsMapToCollectionRecord(countsMap);
  const catalogStereoUnlocked = [];
  if (version >= MEMORY_CODE_STEREO_VERSION) {
    const stereoCount = readVarint(plain, state);
    if (stereoCount > COLLECTIBLE_IDS.length) {
      throw new MemoryCodeError("MEMORY_CODE_OUT_OF_BOUNDS", "记忆码立体全幅图鉴数量超出上限。");
    }
    let lastStereoIdx = -1;
    for (let i = 0; i < stereoCount; i += 1) {
      const idx = readVarint(plain, state);
      if (idx >= COLLECTIBLE_IDS.length || idx <= lastStereoIdx) {
        throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码立体全幅索引异常，已拒绝载入。");
      }
      lastStereoIdx = idx;
      catalogStereoUnlocked.push(COLLECTIBLE_IDS[idx]);
    }
  }
  if (state.offset !== plain.length) {
    throw new MemoryCodeError("MEMORY_CODE_CORRUPT", "记忆码包含多余尾部字节，已拒绝载入。");
  }
  const portrait = edition === 2 ? PORTRAIT_IDS[(chargesByte & 7) - 1] : null;
  const pass = islandPass({ name: username, portrait });
  const progress = {
    version,
    edition,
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
    progress,
    summary: summarizeProgress(progress),
  };
}
