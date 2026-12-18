/* Tamper-resistant full save archive (.gi-save.json) with readable summary header,
 * 128-bit salted stream-masked vault, and full 256-bit HMAC-SHA256 authentication tag.
 * Supports exporting from BOTH Local Browser Mode and Server Mode, and strict
 * verified parsing with bounds checks before restore. */

import bundledCards from "../../data/cards.json" with { type: "json" };
import {
  clampLuck,
  computeDiceState,
  computePocketState,
  findMilestonePack,
  isPaidOpeningPackId,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  STARTER_CARD_ID,
  STARTER_PACK,
  TORAEMON_POCKET,
} from "../game-rules.js";
import { CompactCodecError, lzCompress, lzDecompress } from "./compact-lz.js";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  concatBytes,
  constantTimeBytesEqual,
  constantTimeStringEqual,
  deriveSealKey,
  hmacSha256Bytes,
  hmacSha256Hex,
  openSealedText,
  randomBytes,
  SealError,
  sealText,
  sha256CtrXor,
  utf8ToBytes,
  xorStreamMask,
} from "./crypto-seal.js";
import {
  countsMapToCollectionRecord,
  decodeMemoryCode,
  encodeFullMemoryCode,
  encodeMemoryCode,
  MemoryCodeError,
  normalizeCollectionCounts,
  summarizeProgress,
} from "./memory-code.js";
import { sanitizeExtensions } from "@gi/runtime-contract/extensions";

export const SAVE_ARCHIVE_FORMAT = "greed-island-memory-card";
/** Version written by this build. v1 (readable header + masked vault) is still parsed. */
export const SAVE_ARCHIVE_VERSION = 2;
const LEGACY_ARCHIVE_VERSION = 1;
const ARCHIVE_V2_DOMAIN = "GI-SAVE-ARCHIVE-V2";
const ARCHIVE_V2_PREFIX = "GIMC2.";
const ARCHIVE_V2_COMPRESSED_PREFIX = "GIMC2Z.";
const ARCHIVE_V2_MAX_BYTES = 4_000_000;
/** Game edition this bundle writes. v1 = the original shop, v2 = Book! engine. */
export const CURRENT_SAVE_EDITION = 2;
const VAULT_SALT_BYTES = 16;
const ARCHIVE_TAG_BYTES = 32;
const BACKUP_META_KEY = "greed-island:v2:backup-meta";
const COLLECTIBLE_SET = new Set(
  bundledCards.filter((card) => card && card.type !== "gm").map((card) => String(card.id)),
);

function safeJsonParse(text) {
  return JSON.parse(text, (key, value) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
    return value;
  });
}

function sealArchiveBytes(plainBytes, domain, { nonce = null } = {}) {
  const encKey = deriveSealKey(`enc:GIMC2:${domain}`);
  const macKey = deriveSealKey(`mac:GIMC2:${domain}`);
  const iv = nonce instanceof Uint8Array && nonce.length === VAULT_SALT_BYTES ? nonce : randomBytes(VAULT_SALT_BYTES);
  const cipher = sha256CtrXor(plainBytes, encKey, iv);
  const tag = hmacSha256Bytes(macKey, concatBytes(utf8ToBytes(`GIMC2Z|${domain}|`), iv, cipher));
  return bytesToBase64Url(concatBytes(iv, cipher, tag));
}

function openSealedArchiveBytes(sealed, domain) {
  let bytes;
  try {
    bytes = base64UrlToBytes(String(sealed ?? "").trim());
  } catch {
    throw new SealError("SEAL_CORRUPT", "记忆卡数据损坏，无法读取。");
  }
  if (bytes.length < VAULT_SALT_BYTES + ARCHIVE_TAG_BYTES) {
    throw new SealError("SEAL_TRUNCATED", "记忆卡数据不完整，可能未完整复制。");
  }
  const iv = bytes.slice(0, VAULT_SALT_BYTES);
  const cipher = bytes.slice(VAULT_SALT_BYTES, bytes.length - ARCHIVE_TAG_BYTES);
  const tag = bytes.slice(bytes.length - ARCHIVE_TAG_BYTES);
  const encKey = deriveSealKey(`enc:GIMC2:${domain}`);
  const macKey = deriveSealKey(`mac:GIMC2:${domain}`);
  const expected = hmacSha256Bytes(macKey, concatBytes(utf8ToBytes(`GIMC2Z|${domain}|`), iv, cipher));
  if (!constantTimeBytesEqual(tag, expected)) {
    throw new SealError("SEAL_TAMPERED", "记忆卡封印校验未通过：内容被改动或已损坏，已拒绝读取。");
  }
  return sha256CtrXor(cipher, encKey, iv);
}

export class SaveArchiveError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SaveArchiveError";
    this.code = code;
  }
}

function canonicalSignPayload({ format, schemaVersion, sourceMode, exportedAt, summary, salt, vault }) {
  return JSON.stringify([
    format,
    schemaVersion,
    sourceMode,
    exportedAt,
    [
      summary.username ?? null,
      summary.coins,
      summary.luck,
      summary.uniqueCards,
      summary.altCards,
      summary.totalCopies,
      summary.collectibleCount,
      summary.openingsCount ?? 0,
      summary.profileCount ?? 1,
    ],
    salt,
    vault,
  ]);
}

function signEnvelope(envelope) {
  const key = deriveSealKey("mac:GI-SAVE-ARCHIVE-V1");
  return hmacSha256Hex(key, canonicalSignPayload(envelope));
}

function sanitizeDrawCard(c) {
  const id = String(c?.id ?? "");
  if (!COLLECTIBLE_SET.has(id)) return null;
  return {
    id,
    variant: c?.variant === "alt" ? "alt" : "normal",
    ...(c?.stereo === true ? { stereo: true } : {}),
    ...(c?.extra === true ? { extra: true } : {}),
    ...(typeof c?.extraSource === "string" && c.extraSource ? { extraSource: c.extraSource } : {}),
    ...(typeof c?.bonusFrom === "string" && c.bonusFrom ? { bonusFrom: c.bonusFrom } : {}),
  };
}

function sanitizeSeriesRewards(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .filter((item) => item && item.seriesId && item.cardId && COLLECTIBLE_SET.has(String(item.cardId)))
    .map((item) => ({
      seriesId: String(item.seriesId),
      seriesName: String(item.seriesName || item.seriesId),
      seriesDescription: typeof item.seriesDescription === "string" ? item.seriesDescription : "",
      total: Math.max(0, Math.floor(Number(item.total) || (Array.isArray(item.memberIds) ? item.memberIds.length : 0))),
      memberIds: Array.isArray(item.memberIds) ? item.memberIds.map(String) : [],
      cardId: String(item.cardId),
      variant: item.variant === "alt" ? "alt" : "normal",
      isNewAlt: Boolean(item.isNewAlt),
    }));
}

function sanitizeOpeningRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const rawCards = Array.isArray(raw.cards) ? raw.cards : [];
  const cards = [];
  const bonusDraws = [];
  for (const c of rawCards) {
    const clean = sanitizeDrawCard(c);
    if (!clean) continue;
    if (clean.bonusFrom && !Array.isArray(raw.bonusDraws)) bonusDraws.push(clean);
    else cards.push(clean);
  }
  if (Array.isArray(raw.bonusDraws)) {
    for (const c of raw.bonusDraws) {
      const clean = sanitizeDrawCard(c);
      if (clean) bonusDraws.push(clean);
    }
  }
  const seriesCompletionRewards = sanitizeSeriesRewards(raw.seriesCompletionRewards);
  const createdAt = typeof raw.createdAt === "string"
    ? Date.parse(raw.createdAt)
    : Number(raw.createdAt);
  const packId = String(raw.packId ?? raw.pack?.id ?? "relic");
  const cost = Math.max(0, Math.floor(Number(raw.cost ?? raw.pack?.cost ?? 0) || 0));
  const freePackUsed = Boolean(raw.freePackUsed) || (isPaidOpeningPackId(packId) && cost === 0);
  return {
    openingId: String(raw.openingId || `hist-${Math.random().toString(36).slice(2)}`),
    idempotencyKey: String(raw.idempotencyKey || raw.openingId || `hist-${Math.random().toString(36).slice(2)}`),
    packId,
    cost,
    cards,
    ...(bonusDraws.length > 0 ? { bonusDraws } : {}),
    ...(freePackUsed ? { freePackUsed: true } : {}),
    ...(Number(raw.welcomeReward) > 0 ? { welcomeReward: Math.floor(Number(raw.welcomeReward)) } : {}),
    ...(seriesCompletionRewards.length > 0 ? { seriesCompletionRewards } : {}),
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
  };
}

function extractOpeningProgressMeta(profile) {
  const openings = Array.isArray(profile?.openings) ? profile.openings : [];
  let paidCount = Math.max(0, Math.floor(Number(profile?.paidPacksCountOffset) || 0));
  const claimedMilestones = [];
  const seen = new Set();
  for (const rec of openings) {
    const pid = String(rec?.packId || "");
    if (isPaidOpeningPackId(pid)) {
      if (!rec?.freePackUsed) paidCount += 1;
    } else if (findMilestonePack(pid) && !seen.has(pid)) {
      seen.add(pid);
      claimedMilestones.push(pid);
    }
  }
  return { paidPacksCount: paidCount, claimedMilestones };
}

function buildActiveProfileSummary(profile, profileCount = 1) {
  const hasBook = Boolean(profile?.bookState && typeof profile.bookState === "object" && profile.bookState.bookVersion != null);
  const base = summarizeProgress({
    username: profile?.bookState?.islandPass?.name ?? profile?.username ?? null,
    coins: profile?.coins ?? 0,
    luck: profile?.luck ?? 0,
    starterClaimed: Boolean(profile?.starterClaimed),
    collection: profile?.collection ?? {},
    ...(hasBook ? { bookState: profile.bookState, fullProgress: true } : {}),
  });
  return {
    ...base,
    openingsCount: Array.isArray(profile?.openings) ? profile.openings.length : 0,
    profileCount: Math.max(1, Math.floor(Number(profileCount) || 1)),
  };
}

/** Legacy v1 sealing (readable summary header + masked vault). Kept so tests and
 *  tooling can still produce first-edition archives. */
export function sealLegacyArchivePayload({ payload, sourceMode, summary, exportedAt = new Date().toISOString(), saltBytes = null }) {
  const salt = saltBytes instanceof Uint8Array && saltBytes.length === VAULT_SALT_BYTES
    ? saltBytes
    : randomBytes(VAULT_SALT_BYTES);
  const plainBytes = utf8ToBytes(JSON.stringify(payload));
  const maskedBytes = xorStreamMask(plainBytes, salt, "GI-SAVE-ARCHIVE-V1");
  const envelope = {
    format: SAVE_ARCHIVE_FORMAT,
    schemaVersion: LEGACY_ARCHIVE_VERSION,
    sourceMode: sourceMode === "server" ? "server" : "local",
    exportedAt,
    summary,
    salt: bytesToBase64Url(salt),
    vault: bytesToBase64Url(maskedBytes),
  };
  return {
    ...envelope,
    signature: signEnvelope(envelope),
  };
}

/** v2 memory card: everything (summary included) lives inside one encrypted,
 *  authenticated blob, so the exported JSON shows nothing editable. */
/** Summary of a local state's active profile (what a slot/file would show). */
export function summarizeLocalState(state) {
  const active = state?.profiles?.[state?.activeProfileId] ?? Object.values(state?.profiles ?? {})[0];
  return active ? buildActiveProfileSummary(active, Object.keys(state.profiles).length) : null;
}

function sealArchivePayload({ payload, sourceMode, summary, edition, exportedAt = new Date().toISOString(), saltBytes = null }) {
  const inner = {
    sourceMode: sourceMode === "server" ? "server" : "local",
    exportedAt,
    // A first-edition save re-sealed by this build (e.g. for "join v2") must
    // keep saying edition 1, so the edition comes from the state itself.
    edition: Number(edition) === 2 ? 2 : stateEdition(payload?.state),
    summary,
    payload,
  };
  const plainText = JSON.stringify(inner);
  const plainBytes = utf8ToBytes(plainText);
  const compressedBytes = lzCompress(plainBytes);
  const nonce = saltBytes instanceof Uint8Array && saltBytes.length === VAULT_SALT_BYTES ? saltBytes : null;
  const card = compressedBytes.length < plainBytes.length
    ? ARCHIVE_V2_COMPRESSED_PREFIX + sealArchiveBytes(compressedBytes, ARCHIVE_V2_DOMAIN, { nonce })
    : ARCHIVE_V2_PREFIX + sealText(plainText, ARCHIVE_V2_DOMAIN, { nonce });
  return {
    format: SAVE_ARCHIVE_FORMAT,
    schemaVersion: SAVE_ARCHIVE_VERSION,
    label: "GREED ISLAND · MEMORY CARD",
    card,
  };
}

export function createSaveArchiveFromLocalState(state, { exportedAt = new Date().toISOString(), saltBytes = null } = {}) {
  if (!state || !state.profiles || typeof state.profiles !== "object") {
    throw new SaveArchiveError("EMPTY_LOCAL_STATE", "当前没有可导出的本机存档。");
  }
  const active = state.profiles[state.activeProfileId] ?? Object.values(state.profiles)[0];
  if (!active) {
    throw new SaveArchiveError("EMPTY_LOCAL_STATE", "当前没有活跃的猎人档案。");
  }
  const summary = buildActiveProfileSummary(active, Object.keys(state.profiles).length);
  return sealArchivePayload({
    payload: {
      snapshotType: "local-v2",
      state,
    },
    sourceMode: "local",
    summary,
    exportedAt,
    saltBytes,
  });
}

export function createSaveArchiveFromServerSnapshot(
  { session, collection = [], history = [] },
  { exportedAt = new Date().toISOString(), saltBytes = null } = {},
) {
  if (!session?.user?.id) {
    throw new SaveArchiveError("NO_SESSION", "当前未连接猎人会话，无法导出存档。");
  }
  const nowTs = session.serverTime ? Date.parse(session.serverTime) : Date.now();
  const safeNow = Number.isFinite(nowTs) ? nowTs : Date.now();
  const countsMap = normalizeCollectionCounts(collection);
  const collectionRecord = countsMapToCollectionRecord(countsMap);
  const openings = (Array.isArray(history) ? history : [])
    .slice()
    .reverse()
    .map(sanitizeOpeningRecord)
    .filter(Boolean);
  const countedPaid = openings.filter((o) => isPaidOpeningPackId(o.packId) && !o.freePackUsed).length;
  const sessionPaid = Math.max(0, Math.floor(Number(session.paidPacksCount) || 0));
  const paidPacksCountOffset = Math.max(0, sessionPaid - countedPaid);

  const pocketAnchor = session.pocket?.pocketAccrualAt
    ? Date.parse(session.pocket.pocketAccrualAt)
    : (session.lastCoinAt ? Date.parse(session.lastCoinAt) : safeNow);
  const diceAnchor = session.dice?.diceAccrualAt ? Date.parse(session.dice.diceAccrualAt) : null;
  const profileId = `imported-${String(session.user.id).slice(0, 24)}`;
  const profile = {
    id: profileId,
    kind: "guest",
    username: session.user.username ?? null,
    usernameNorm: null,
    passwordHash: null,
    coins: Math.max(0, Math.floor(Number(session.coins) || 0)),
    luck: clampLuck(session.luck ?? 0),
    coinAccrualAt: Number.isFinite(pocketAnchor) ? pocketAnchor : safeNow,
    diceAccrualAt: Number.isFinite(diceAnchor) ? diceAnchor : null,
    starterClaimed: Boolean(session.starterClaimed),
    starterWelcomeGranted: Boolean(session.starterClaimed),
    collection: collectionRecord,
    openings,
    ...(paidPacksCountOffset > 0 ? { paidPacksCountOffset } : {}),
    ...(session.bookState ? { bookState: session.bookState } : {}),
    ...(session.legacyJoin ? { legacyJoin: session.legacyJoin } : {}),
    ...(sanitizeExtensions(session.extensions) ? { extensions: sanitizeExtensions(session.extensions) } : {}),
    idempotency: {},
    createdAt: safeNow,
    updatedAt: safeNow,
  };
  const state = {
    version: 2,
    activeProfileId: profile.id,
    profiles: { [profile.id]: profile },
    revision: 1,
  };
  const summary = buildActiveProfileSummary(profile, 1);
  return sealArchivePayload({
    payload: {
      snapshotType: "local-v2",
      state,
    },
    sourceMode: "server",
    summary,
    edition: CURRENT_SAVE_EDITION,
    exportedAt,
    saltBytes,
  });
}

export function buildMemoryCodeFromLocalState(state, now = Date.now(), options = undefined) {
  if (!state || !state.profiles) {
    throw new SaveArchiveError("EMPTY_LOCAL_STATE", "当前没有可生成记忆码的本机进度。");
  }
  const profile = state.profiles[state.activeProfileId] ?? Object.values(state.profiles)[0];
  if (!profile) {
    throw new SaveArchiveError("EMPTY_LOCAL_STATE", "当前没有活跃的猎人档案。");
  }
  const ownsDice =
    Number(profile.collection?.[`${RISK_DICE_CARD_ID}|normal`] || 0) > 0 ||
    Number(profile.collection?.[`${RISK_DICE_CARD_ID}|alt`] || 0) > 0;
  const pocket = computePocketState({
    unlocked: Boolean(profile.starterClaimed),
    pocketAccrualAt: profile.coinAccrualAt,
    now,
  });
  const dice = computeDiceState({
    diceAccrualAt: profile.diceAccrualAt ?? null,
    now,
    ownsDice,
  });
  const targetEdition = Number(options?.edition ?? CURRENT_SAVE_EDITION);
  if (options?.format === "gi1" || targetEdition === 1) {
    return encodeMemoryCode(
      {
        coins: profile.coins,
        luck: profile.luck ?? 0,
        starterClaimed: Boolean(profile.starterClaimed),
        starterWelcomeGranted: Boolean(profile.starterWelcomeGranted ?? profile.starterClaimed),
        pocketCharges: pocket.charges,
        diceCharges: dice.charges,
        username: profile.username ?? null,
        pass: profile.bookState?.islandPass,
        catalogStereoUnlocked: profile.bookState?.catalogStereoUnlocked,
        collection: profile.collection ?? {},
      },
      { edition: targetEdition, ...(options ?? {}) },
    );
  }
  const { paidPacksCount, claimedMilestones } = extractOpeningProgressMeta(profile);
  return encodeFullMemoryCode(
    {
      coins: profile.coins,
      luck: profile.luck ?? 0,
      starterClaimed: Boolean(profile.starterClaimed),
      starterWelcomeGranted: Boolean(profile.starterWelcomeGranted ?? profile.starterClaimed),
      pocketCharges: pocket.charges,
      diceCharges: dice.charges,
      coinAccrualAt: profile.coinAccrualAt ?? 0,
      diceAccrualAt: profile.diceAccrualAt ?? null,
      paidPacksCount,
      claimedMilestones,
      username: profile.username ?? null,
      pass: profile.bookState?.islandPass,
      catalogStereoUnlocked: profile.bookState?.catalogStereoUnlocked,
      collection: profile.collection ?? {},
      bookState: profile.bookState ?? null,
      legacyJoin: profile.legacyJoin ?? null,
      extensions: sanitizeExtensions(profile.extensions),
    },
    options,
  );
}

export function buildMemoryCodeFromServerSnapshot({ session, collection = [], history = [] }, options = undefined) {
  if (!session?.user?.id) {
    throw new SaveArchiveError("NO_SESSION", "当前未连接猎人会话，无法生成记忆码。");
  }
  const targetEdition = Number(options?.edition ?? CURRENT_SAVE_EDITION);
  if (options?.format === "gi1" || targetEdition === 1) {
    return encodeMemoryCode(
      {
        coins: session.coins ?? 0,
        luck: session.luck ?? 0,
        starterClaimed: Boolean(session.starterClaimed),
        starterWelcomeGranted: Boolean(session.starterClaimed),
        pocketCharges: session.pocket?.charges ?? 0,
        diceCharges: session.dice?.charges ?? RISK_DICE_CHARGE.maxCharges,
        username: session.user.username ?? null,
        pass: session.bookState?.islandPass,
        catalogStereoUnlocked: session.bookState?.catalogStereoUnlocked,
        collection,
      },
      { edition: targetEdition, ...(options ?? {}) },
    );
  }
  const openings = (Array.isArray(history) ? history : []).map(sanitizeOpeningRecord).filter(Boolean);
  const { paidPacksCount: histPaid, claimedMilestones } = extractOpeningProgressMeta({ openings });
  const paidPacksCount = Math.max(histPaid, Math.floor(Number(session.paidPacksCount) || 0));
  const coinAccrualRaw = session.pocket?.pocketAccrualAt
    ? Date.parse(session.pocket.pocketAccrualAt)
    : (session.lastCoinAt ? Date.parse(session.lastCoinAt) : 0);
  const diceAccrualRaw = session.dice?.diceAccrualAt ? Date.parse(session.dice.diceAccrualAt) : null;
  return encodeFullMemoryCode(
    {
      coins: session.coins ?? 0,
      luck: session.luck ?? 0,
      starterClaimed: Boolean(session.starterClaimed),
      starterWelcomeGranted: Boolean(session.starterClaimed),
      pocketCharges: session.pocket?.charges ?? 0,
      diceCharges: session.dice?.charges ?? RISK_DICE_CHARGE.maxCharges,
      coinAccrualAt: Number.isFinite(coinAccrualRaw) ? coinAccrualRaw : 0,
      diceAccrualAt: diceAccrualRaw != null && Number.isFinite(diceAccrualRaw) ? diceAccrualRaw : null,
      paidPacksCount,
      claimedMilestones,
      username: session.user.username ?? null,
      pass: session.bookState?.islandPass,
      catalogStereoUnlocked: session.bookState?.catalogStereoUnlocked,
      collection,
      bookState: session.bookState ?? null,
      legacyJoin: session.legacyJoin ?? null,
    },
    options,
  );
}

function validateSnapshotState(state) {
  if (!state || typeof state !== "object" || state.version !== 2 || !state.profiles || typeof state.profiles !== "object") {
    throw new SaveArchiveError("SAVE_ARCHIVE_CORRUPT", "存档内部结构受损，无法载入。");
  }
  const active = state.profiles[state.activeProfileId] ?? Object.values(state.profiles)[0];
  if (!active || typeof active !== "object") {
    throw new SaveArchiveError("SAVE_ARCHIVE_CORRUPT", "存档中缺少有效的猎人档案。");
  }
  for (const profile of Object.values(state.profiles)) {
    if (!profile || typeof profile !== "object") continue;
    const coins = Number(profile.coins);
    if (!Number.isFinite(coins) || coins < 0 || coins > 10_000_000) {
      throw new SaveArchiveError("SAVE_ARCHIVE_OUT_OF_BOUNDS", "存档金币数值异常，已拒绝载入。");
    }
    const luck = Number(profile.luck ?? 0);
    if (!Number.isFinite(luck) || luck < 0 || luck > 100) {
      throw new SaveArchiveError("SAVE_ARCHIVE_OUT_OF_BOUNDS", "存档奇运数值异常，已拒绝载入。");
    }
    if (profile.collection && typeof profile.collection === "object") {
      for (const [key, copies] of Object.entries(profile.collection)) {
        const [cardId, variant] = key.split("|");
        if (!COLLECTIBLE_SET.has(cardId) || (variant !== "normal" && variant !== "alt")) {
          throw new SaveArchiveError("SAVE_ARCHIVE_INVALID_CARD", "存档包含非图鉴卡牌条目，已拒绝载入。");
        }
        const n = Number(copies);
        if (!Number.isFinite(n) || n < 0 || n > 9999) {
          throw new SaveArchiveError("SAVE_ARCHIVE_OUT_OF_BOUNDS", "存档卡牌张数超出范围，已拒绝载入。");
        }
      }
    }
  }
  return active;
}

export function parseSaveArchive(rawText) {
  let doc;
  try {
    doc = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
  } catch {
    throw new SaveArchiveError("SAVE_ARCHIVE_JSON", "无法读取存档文件：不是有效的 JSON 格式。");
  }
  if (!doc || typeof doc !== "object" || doc.format !== SAVE_ARCHIVE_FORMAT) {
    throw new SaveArchiveError("SAVE_ARCHIVE_FORMAT", "这不是有效的贪婪之岛记忆卡存档文件。");
  }
  if (doc.schemaVersion === SAVE_ARCHIVE_VERSION) {
    return parseSealedArchiveV2(doc);
  }
  if (doc.schemaVersion !== LEGACY_ARCHIVE_VERSION) {
    throw new SaveArchiveError("SAVE_ARCHIVE_VERSION", `不支持的存档格式版本（v${doc.schemaVersion}）。`);
  }
  if (typeof doc.signature !== "string" || typeof doc.salt !== "string" || typeof doc.vault !== "string" || !doc.summary) {
    throw new SaveArchiveError("SAVE_ARCHIVE_INCOMPLETE", "存档文件缺少必要封缄字段。");
  }

  const expectedSig = signEnvelope({
    format: doc.format,
    schemaVersion: doc.schemaVersion,
    sourceMode: doc.sourceMode,
    exportedAt: doc.exportedAt,
    summary: doc.summary,
    salt: doc.salt,
    vault: doc.vault,
  });
  if (!constantTimeStringEqual(doc.signature, expectedSig)) {
    throw new SaveArchiveError(
      "SAVE_ARCHIVE_TAMPERED",
      "记忆卡封缄校验未通过：存档文件已被改动或损坏，已拒绝载入。",
    );
  }

  let payload;
  try {
    const saltBytes = base64UrlToBytes(doc.salt);
    const maskedBytes = base64UrlToBytes(doc.vault);
    const plainBytes = xorStreamMask(maskedBytes, saltBytes, "GI-SAVE-ARCHIVE-V1");
    payload = JSON.parse(bytesToUtf8(plainBytes));
  } catch {
    throw new SaveArchiveError("SAVE_ARCHIVE_CORRUPT", "记忆卡密文解封失败，文件可能已损坏。");
  }

  const active = validateSnapshotState(payload?.state);
  const actualSummary = buildActiveProfileSummary(active, Object.keys(payload.state.profiles).length);
  if (
    actualSummary.coins !== doc.summary.coins ||
    actualSummary.luck !== doc.summary.luck ||
    actualSummary.uniqueCards !== doc.summary.uniqueCards ||
    actualSummary.altCards !== doc.summary.altCards
  ) {
    throw new SaveArchiveError(
      "SAVE_ARCHIVE_TAMPERED",
      "记忆卡摘要与正文不一致，已拒绝载入。",
    );
  }

  return {
    kind: "archive",
    sourceMode: doc.sourceMode,
    exportedAt: doc.exportedAt,
    summary: actualSummary,
    state: payload.state,
    edition: stateEdition(payload.state),
  };
}

function parseSealedArchiveV2(doc) {
  if (typeof doc.card !== "string") {
    throw new SaveArchiveError("SAVE_ARCHIVE_INCOMPLETE", "记忆卡文件缺少封印数据。");
  }
  const isCompressed = doc.card.startsWith(ARCHIVE_V2_COMPRESSED_PREFIX);
  const isPlain = doc.card.startsWith(ARCHIVE_V2_PREFIX);
  if (!isCompressed && !isPlain) {
    throw new SaveArchiveError("SAVE_ARCHIVE_INCOMPLETE", "记忆卡文件缺少封印数据。");
  }
  let inner;
  try {
    if (isCompressed) {
      const sealed = doc.card.slice(ARCHIVE_V2_COMPRESSED_PREFIX.length);
      const compressedBytes = openSealedArchiveBytes(sealed, ARCHIVE_V2_DOMAIN);
      const rawBytes = lzDecompress(compressedBytes, { maxBytes: ARCHIVE_V2_MAX_BYTES });
      inner = safeJsonParse(bytesToUtf8(rawBytes));
    } else {
      inner = safeJsonParse(openSealedText(doc.card.slice(ARCHIVE_V2_PREFIX.length), ARCHIVE_V2_DOMAIN));
    }
  } catch (err) {
    if (err instanceof SealError && err.code === "SEAL_TAMPERED") {
      throw new SaveArchiveError("SAVE_ARCHIVE_TAMPERED", "记忆卡封印校验未通过：文件已被改动或损坏，已拒绝载入。");
    }
    if (err instanceof CompactCodecError) {
      throw new SaveArchiveError("SAVE_ARCHIVE_CORRUPT", "记忆卡解封失败，文件可能已损坏或未完整复制。");
    }
    throw new SaveArchiveError("SAVE_ARCHIVE_CORRUPT", "记忆卡解封失败，文件可能已损坏或未完整复制。");
  }
  const state = inner?.payload?.state;
  const active = validateSnapshotState(state);
  const actualSummary = buildActiveProfileSummary(active, Object.keys(state.profiles).length);
  return {
    kind: "archive",
    sourceMode: inner.sourceMode === "server" ? "server" : "local",
    exportedAt: typeof inner.exportedAt === "string" ? inner.exportedAt : null,
    summary: actualSummary,
    state,
    edition: Number(inner.edition) === 2 ? 2 : 1,
  };
}

/** A save belongs to the Book! (v2) edition once any profile carries Book! state. */
export function stateEdition(state) {
  const profiles = state?.profiles && typeof state.profiles === "object" ? Object.values(state.profiles) : [];
  return profiles.some((p) => p && typeof p === "object" && p.bookState && typeof p.bookState === "object" && p.bookState.bookVersion != null)
    ? 2
    : 1;
}

/** Edition of any parsed payload (archive or memory code). */
export function saveEditionOf(parsed) {
  if (!parsed) return 1;
  if (parsed.kind === "memory-code") return Number(parsed.progress?.edition) === 2 ? 2 : 1;
  return Number(parsed.edition) === 2 ? 2 : 1;
}

/** Build a clean local v2 state from a decoded GI2-... or GI1-... Memory Code */
export function buildLocalStateFromMemoryCode(decoded, now = Date.now()) {
  const p = decoded?.progress;
  if (!p) throw new MemoryCodeError("MEMORY_CODE_INVALID", "记忆码内容为空。");
  const ownsDice =
    Number(p.collection?.[`${RISK_DICE_CARD_ID}|normal`] || 0) > 0 ||
    Number(p.collection?.[`${RISK_DICE_CARD_ID}|alt`] || 0) > 0;
  const diceInterval = ownsDice ? RISK_DICE_CHARGE.ownedIntervalMs : RISK_DICE_CHARGE.intervalMs;
  const diceCap = ownsDice ? RISK_DICE_CHARGE.ownedMaxCharges : RISK_DICE_CHARGE.maxCharges;
  const clampedDice = Math.min(diceCap, Math.max(0, p.diceCharges));
  const fallbackDiceAccrualAt = !ownsDice || clampedDice >= diceCap ? null : now - clampedDice * diceInterval;
  const diceAccrualAt = p.diceAccrualAt != null && Number.isFinite(Number(p.diceAccrualAt))
    ? Number(p.diceAccrualAt)
    : fallbackDiceAccrualAt;

  const clampedPocket = Math.min(TORAEMON_POCKET.maxCharges, Math.max(0, p.pocketCharges));
  const fallbackCoinAccrualAt = now - clampedPocket * TORAEMON_POCKET.intervalMs;
  const coinAccrualAt = p.coinAccrualAt != null && Number.isFinite(Number(p.coinAccrualAt)) && Number(p.coinAccrualAt) > 0
    ? Number(p.coinAccrualAt)
    : fallbackCoinAccrualAt;

  const syntheticOpenings = [];
  if (p.starterClaimed) {
    const starterVariant = Number(p.collection?.[`${STARTER_CARD_ID}|alt`] || 0) > 0 ? "alt" : "normal";
    syntheticOpenings.push({
      openingId: `mem-starter-${now.toString(36)}`,
      idempotencyKey: `mem-starter-${now.toString(36)}`,
      packId: STARTER_PACK.id,
      cost: 0,
      cards: [{ id: STARTER_CARD_ID, variant: starterVariant }],
      welcomeReward: 0,
      createdAt: now,
    });
  }
  for (const rawMilestoneId of Array.isArray(p.claimedMilestones) ? p.claimedMilestones : []) {
    const milestone = findMilestonePack(String(rawMilestoneId || ""));
    if (!milestone) continue;
    const rewardCardId = String(milestone.rewardCardId || "");
    const rewardVariant = rewardCardId && Number(p.collection?.[`${rewardCardId}|alt`] || 0) > 0 ? "alt" : "normal";
    syntheticOpenings.push({
      openingId: `mem-ms-${milestone.id}-${now.toString(36)}`,
      idempotencyKey: `mem-ms-${milestone.id}-${now.toString(36)}`,
      packId: milestone.id,
      cost: 0,
      cards: rewardCardId ? [{ id: rewardCardId, variant: rewardVariant }] : [],
      createdAt: now,
    });
  }

  const paidPacksCountOffset = Math.max(0, Math.floor(Number(p.paidPacksCount) || 0));
  const hasFullBook = Boolean(p.fullProgress && p.bookState && typeof p.bookState === "object");
  const clonedBookState = hasFullBook
    ? { ...(typeof structuredClone === "function" ? structuredClone(p.bookState) : JSON.parse(JSON.stringify(p.bookState))), betaMigration: null }
    : (Array.isArray(p.catalogStereoUnlocked) && p.catalogStereoUnlocked.length > 0
        ? { catalogStereoUnlocked: [...new Set(p.catalogStereoUnlocked.map(String))] }
        : null);

  const id = `mem-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const cleanExtensions = sanitizeExtensions(p.extensions);
  const profile = {
    id,
    kind: "guest",
    username: hasFullBook ? (p.username ?? null) : (p.islandPass ? null : p.username ?? null),
    usernameNorm: null,
    passwordHash: null,
    coins: p.coins,
    luck: p.luck,
    coinAccrualAt,
    diceAccrualAt,
    starterClaimed: Boolean(p.starterClaimed),
    starterWelcomeGranted: Boolean(p.starterWelcomeGranted),
    collection: { ...p.collection },
    ...(clonedBookState ? { bookState: clonedBookState } : {}),
    ...(paidPacksCountOffset > 0 ? { paidPacksCountOffset } : {}),
    ...(p.legacyJoin && typeof p.legacyJoin === "object" ? { legacyJoin: { ...p.legacyJoin } } : {}),
    ...(cleanExtensions ? { extensions: cleanExtensions } : {}),
    openings: syntheticOpenings,
    idempotency: {},
    createdAt: now,
    updatedAt: now,
  };
  return {
    version: 2,
    activeProfileId: id,
    profiles: { [id]: profile },
    revision: 1,
  };
}

/** Auto-detect either a GI2-/GI1- Hunter Memory Code OR a .gi-save.json archive string */
export function parseSavePayload(rawText) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    throw new SaveArchiveError("EMPTY_INPUT", "请粘贴猎人记忆码或选择 .gi-save.json 记忆卡文件。");
  }
  if (trimmed.startsWith("{")) {
    return parseSaveArchive(trimmed);
  }
  return decodeMemoryCode(trimmed);
}

export function formatArchiveFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `greed-island-memory-card-${stamp}.gi-save.json`;
}

export function canNativeShareArchive(filename = "greed-island.gi-save.json") {
  if (typeof navigator === "undefined" || typeof File === "undefined") return false;
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File(["{}"], filename, { type: "application/json" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareSaveArchive(archive, filename = formatArchiveFilename()) {
  const json = JSON.stringify(archive, null, 2);
  if (canNativeShareArchive(filename)) {
    const file = new File([json], filename, { type: "application/json;charset=utf-8" });
    try {
      await navigator.share({
        files: [file],
        title: filename,
      });
      return { shared: true, method: "share" };
    } catch (err) {
      if (err?.name === "AbortError") return { shared: false, cancelled: true, method: "share" };
      /* fall through to download */
    }
  }
  downloadSaveArchive(archive, filename);
  return { shared: true, method: "download" };
}

export function downloadSaveArchive(archive, filename = formatArchiveFilename()) {
  const json = JSON.stringify(archive, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Keep alive 60s so slow mobile download managers never hit a revoked blob URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function readBackupMeta() {
  try {
    const raw = globalThis.localStorage?.getItem(BACKUP_META_KEY);
    if (!raw) return { lastBackupAt: null, rarePullsSinceBackup: 0 };
    const parsed = JSON.parse(raw);
    return {
      lastBackupAt: typeof parsed?.lastBackupAt === "string" ? parsed.lastBackupAt : null,
      rarePullsSinceBackup: Math.max(0, Math.floor(Number(parsed?.rarePullsSinceBackup) || 0)),
    };
  } catch {
    return { lastBackupAt: null, rarePullsSinceBackup: 0 };
  }
}

export function markBackupCompleted(nowIso = new Date().toISOString()) {
  const next = { lastBackupAt: nowIso, rarePullsSinceBackup: 0 };
  try {
    globalThis.localStorage?.setItem(BACKUP_META_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function noteRarePullForBackup() {
  const prev = readBackupMeta();
  const next = {
    lastBackupAt: prev.lastBackupAt,
    rarePullsSinceBackup: prev.rarePullsSinceBackup + 1,
  };
  try {
    globalThis.localStorage?.setItem(BACKUP_META_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
