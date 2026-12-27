/* ============================================================================
 * BILIBILI TOY CLOUD SYNC DRIVER (Local-First + 5-Key Chunked GI2 Protocol)
 *
 * Strictly obeys Bilibili Toy Cloud Storage constraints:
 *   - Max 128 keys per Toy, key matches ^[A-Za-z0-9_-]{1,128}$, never starts with __
 *   - Max 1024 bytes per value (we chunk ASCII GI2 codes at 960 bytes)
 *   - Full 166/166 maxed GI2 save (<= 3800 chars) fits in ONLY 5 keys (meta + 4 chunks)!
 *   - Batch setCloudStorage / single getCloudStorage() (never loop per key)
 *   - Tear-proof integrity verification (chunk count + total length + sha256 prefix)
 *   - Exponential backoff on 307044 rate limit; never blocks local gameplay.
 * ============================================================================ */

import type {
  CloudSlotSummary,
  SaveSnapshotEnvelope,
  SaveSyncDriver,
  SaveSyncPullResult,
  SaveSyncPushResult,
  SharedStorageAdapter,
  SyncConflictInfo,
  SyncPushReason,
  SyncStatus,
} from "@gi/runtime-contract";
import { isToyRateLimitError, isToyUnauthenticatedError, type ToySdk } from "./sdk-types.ts";

export const CHUNK_BYTES = 960; // Safe margin below 1024-byte hard limit
const MAX_CHUNKS_PER_SLOT = 24; // 24 * 960 = 23 KB ceiling per save slot
const PRIMARY_PREFIX = "gi2";
const CLOUD_OWNER_KEY = "gi_owner";
const LOCAL_OWNER_STORAGE_KEY = "gi:toy:last-cloud-owner:v1";
const LOCAL_WRITE_KEY = "gi:toy:last-primary-write:v1";
const PREFERENCES_KEY = "gi_prefs";
const MAX_VALUE_BYTES = 1024;
/** Leaving the page fires both visibilitychange and onPageClose. */
const BACKGROUND_COOLDOWN_MS = 3_000;
const BACKOFF_STEPS_MS = [30_000, 60_000, 120_000, 300_000] as const;

interface CloudMetaRecord {
  v: 1;
  rev: number;
  ts: number;
  sha8: string;
  n: number;
  len: number;
  dev?: string;
  p?: string; // profileId
  u?: number; // uniqueCards
  alt?: number; // altCards
  st?: number; // stereoCards
  c?: number; // coins
  op?: number; // totalOpenings
  name?: string | null;
  parents?: string[];
  pid?: string; // full profile id: licence number and per-player notes hang on it
  born?: number; // profile creation time
}

export interface BilibiliCloudSyncOptions {
  readonly sdk: ToySdk | null;
  /** A function lets a late host answer switch the driver on in place. */
  readonly enabled?: boolean | (() => boolean);
  readonly deviceId?: string;
  readonly requestTimeoutMs?: number;
  readonly minPushIntervalMs?: number;
  readonly milestonePushIntervalMs?: number;
  readonly now?: () => number;
  /** Optional lightweight hash function (defaults to fast deterministic FNV/SHA-like digest when sha256 absent) */
  readonly hashString?: (text: string) => string;
}

function defaultFastHexHash(input: string): string {
  // Deterministic 64-bit FNV-1a pair (16 hex chars) when caller doesn't pass SHA-256
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/** The id becomes a storage key again, so accept only what this game generates. */
function validIdentity(value: SaveSnapshotEnvelope["identity"]): value is NonNullable<SaveSnapshotEnvelope["identity"]> {
  return Boolean(value && /^(?:local|mem)-[a-z0-9-]{4,60}$/.test(value.profileId) &&
    Number.isSafeInteger(value.createdAt) && value.createdAt > 0);
}

function metaKey(prefix: string): string {
  return `${prefix}_m`;
}

function chunkKey(prefix: string, index: number): string {
  return `${prefix}_c${index}`;
}

function slotPrefix(slot: 1 | 2 | 3): string {
  return `ms${slot}`;
}

export function packEnvelopeToCloudItems(
  prefix: string,
  envelope: SaveSnapshotEnvelope,
  deviceId: string,
  hashFn: (text: string) => string,
): { items: Record<string, string>; chunkCount: number; meta: CloudMetaRecord } {
  const code = String(envelope.memoryCode || "");
  if (!code) throw new Error("Cannot pack empty memoryCode for cloud sync");
  const chunkCount = Math.ceil(code.length / CHUNK_BYTES);
  if (chunkCount > MAX_CHUNKS_PER_SLOT) {
    throw new Error(`Memory code too large for cloud sync (${code.length} bytes, ${chunkCount} chunks)`);
  }
  const digest = envelope.sha256 ? String(envelope.sha256) : hashFn(code);
  const sha8 = digest.slice(0, 8);
  const meta: CloudMetaRecord = {
    v: 1,
    rev: Math.max(0, Math.floor(Number(envelope.revision) || 0)),
    ts: Math.floor(Number(envelope.updatedAt) || Date.now()),
    sha8,
    n: chunkCount,
    len: code.length,
    dev: deviceId.slice(0, 16),
    p: String(envelope.profileId || "default").slice(0, 32),
    u: envelope.summary?.uniqueCards ?? 0,
    alt: envelope.summary?.altCards ?? 0,
    st: envelope.summary?.stereoCards ?? 0,
    c: envelope.summary?.coins ?? 0,
    op: envelope.summary?.totalOpenings ?? 0,
    name: envelope.summary?.passName ? String(envelope.summary.passName).slice(0, 24) : null,
    ...(prefix === PRIMARY_PREFIX && envelope.cloudParents?.length
      ? { parents: envelope.cloudParents.filter((v) => /^[0-9a-f]{64}$/.test(v)).slice(0, 4) } : {}),
    ...(validIdentity(envelope.identity) ? { pid: envelope.identity.profileId, born: envelope.identity.createdAt } : {}),
  };
  const metaJson = JSON.stringify(meta);
  if (metaJson.length > 1024) {
    throw new Error(`Cloud sync metadata exceeds 1024 bytes (${metaJson.length})`);
  }
  const items: Record<string, string> = { [metaKey(prefix)]: metaJson };
  for (let i = 0; i < chunkCount; i += 1) {
    items[chunkKey(prefix, i)] = code.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
  }
  return { items, chunkCount, meta };
}

export function unpackEnvelopeFromCloudItems(
  prefix: string,
  allItems: Record<string, string>,
  hashFn: (text: string) => string,
  verifyHash?: (code: string, expectedSha8: string) => boolean,
): { status: "ok"; envelope: SaveSnapshotEnvelope; chunkCount: number } | { status: "empty" | "corrupt"; error?: string } {
  const rawMeta = allItems?.[metaKey(prefix)];
  if (!rawMeta) {
    if (rawMeta !== undefined || Object.keys(allItems ?? {}).some(k => k.startsWith(prefix + "_c"))) {
      return { status: "corrupt", error: "Cloud manifest missing" };
    }
    return { status: "empty" };
  }
  let meta: CloudMetaRecord;
  try {
    meta = JSON.parse(rawMeta) as CloudMetaRecord;
  } catch {
    return { status: "corrupt", error: "Invalid cloud metadata JSON" };
  }
  if (!meta || meta.v !== 1 || !Number.isInteger(meta.n) || meta.n <= 0 || meta.n > MAX_CHUNKS_PER_SLOT) {
    return { status: "corrupt", error: "Invalid cloud chunk header" };
  }
  const parts: string[] = [];
  for (let i = 0; i < meta.n; i += 1) {
    const chunk = allItems[chunkKey(prefix, i)];
    if (typeof chunk !== "string") {
      return { status: "corrupt", error: `Missing cloud chunk ${i}/${meta.n}` };
    }
    parts.push(chunk);
  }
  const memoryCode = parts.join("");
  if (memoryCode.length !== meta.len) {
    return { status: "corrupt", error: `Cloud chunk length mismatch (${memoryCode.length} != ${meta.len})` };
  }
  const hashOk = verifyHash
    ? verifyHash(memoryCode, meta.sha8)
    : hashFn(memoryCode).slice(0, 8) === meta.sha8;
  if (!hashOk && meta.sha8) {
    // Allow fallback check only when caller supplies verifyHash; if default hash differs from SHA-256 we accept explicit verifier
    return { status: "corrupt", error: "Cloud payload checksum mismatch" };
  }
  const identity = { profileId: String(meta.pid ?? ""), createdAt: Number(meta.born) };
  return {
    status: "ok",
    chunkCount: meta.n,
    envelope: {
      profileId: meta.p || "cloud",
      revision: Number.isSafeInteger(meta.rev) ? meta.rev : 0,
      updatedAt: Number.isFinite(meta.ts) ? meta.ts : 0,
      format: "gi2",
      memoryCode,
      sha256: meta.sha8,
      deviceId: meta.dev,
      ...(validIdentity(identity) ? { identity } : {}),
      cloudParents: Array.isArray(meta.parents)
        ? meta.parents.filter((v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v)).slice(0, 4) : [],
      summary: {
        passName: meta.name ?? null,
        revision: Number.isSafeInteger(meta.rev) ? meta.rev : 0,
        coins: Number(meta.c) || 0,
        luck: 0,
        uniqueCards: Number(meta.u) || 0,
        altCards: Number(meta.alt) || 0,
        stereoCards: Number(meta.st) || 0,
        totalCopies: 0,
        paidPacksCount: 0,
        totalOpenings: Number(meta.op) || 0,
      },
    },
  };
}

/** Last confirmed account tag, also used to scope local leaderboard deduplication. */
export function readLocalCloudOwner(): string | null {
  try {
    return globalThis.localStorage?.getItem(LOCAL_OWNER_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function createBilibiliCloudSyncDriver(options: BilibiliCloudSyncOptions): SaveSyncDriver {
  const sdk = options.sdk;
  const isEnabled = () => Boolean(sdk && (typeof options.enabled === "function" ? options.enabled() : options.enabled !== false));
  const now = options.now ?? (() => Date.now());
  const hashFn = options.hashString ?? defaultFastHexHash;
  const deviceId = options.deviceId || `dev_${Math.random().toString(36).slice(2, 10)}`;
  const minPushIntervalMs = options.minPushIntervalMs ?? 60_000;
  const milestonePushIntervalMs = options.milestonePushIntervalMs ?? 15_000;

  const listeners = new Set<(status: SyncStatus) => void>();
  let backoffStep = 0;
  let backoffUntil = 0;
  let lastPushAt = 0;
  let lastPushedSha = "";
  let lastKnownChunkCount = 0;
  let cachedCloudDump: Record<string, string> | null = null;
  let pendingRead: Promise<Record<string, string>> | null = null;
  let checkedSlots: string | null = null;
  const slotListing = (items: Record<string, string>) => JSON.stringify([1, 2, 3].map(i => items[metaKey("ms" + i)]));
  // Exporting the same game state creates a fresh memory code. Remember the
  // exact metadata we wrote, so a reload can recognize its own cloud copy.
  let lastWrittenMeta = "";
  try { lastWrittenMeta = globalThis.localStorage?.getItem(LOCAL_WRITE_KEY) ?? ""; } catch { /* private mode */ }
  let activeOwnerTag = readLocalCloudOwner();

  function persistLocalOwnerTag(tag: string | null): void {
    activeOwnerTag = tag;
    try {
      if (tag) globalThis.localStorage?.setItem(LOCAL_OWNER_STORAGE_KEY, tag);
      else globalThis.localStorage?.removeItem(LOCAL_OWNER_STORAGE_KEY);
    } catch {
      /* private mode */
    }
  }

  function generateOwnerTag(): string {
    return `acct_${now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  let status: SyncStatus = {
    state: isEnabled() ? "idle" : "disabled",
    lastSyncedAt: null,
    lastSyncedRevision: -1,
    retryAfterMs: null,
    message: null,
    conflict: null,
  };

  function emit(patch: Partial<SyncStatus>): void {
    status = { ...status, ...patch };
    for (const fn of listeners) {
      try {
        fn(status);
      } catch {
        /* ignore */
      }
    }
  }

  const writing = new Set<string>();
  const requestTimeoutMs = options.requestTimeoutMs ?? 10_000;

  // The SDK cannot cancel a dispatched cloud write. Keep the slot reserved
  // until it really finishes, even after the UI has returned to local play.
  async function cloudRequest<T>(pending: Promise<T>, writeSlot?: string): Promise<T> {
    if (writeSlot) {
      writing.add(writeSlot);
      const release = () => writing.delete(writeSlot);
      pending.then(release, release);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("B 站云存档响应超时，请先保留本机进度。")), requestTimeoutMs);
      });
      return await Promise.race([pending, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // A settings panel opened during startup shares the same SDK read.
  // An unavailable or malformed response must never look like three free slots.
  async function readCloudItems(): Promise<Record<string, string>> {
    if (!sdk) throw new Error("云存档暂不可用。");
    if (pendingRead) return pendingRead;
    cachedCloudDump = null;
    pendingRead = cloudRequest(sdk.getCloudStorage()).then((dump) => {
      if (!dump || typeof dump !== "object" || Array.isArray(dump)) {
        throw new Error("云存档响应异常，已暂停自动同步。请保留本机进度。");
      }
      cachedCloudDump = dump;
      return dump;
    }).finally(() => { pendingRead = null; });
    return pendingRead;
  }

  function autoPushDelay(reason: Exclude<SyncPushReason, "manual">): number {
    // The last chance to write before the App is killed does not wait out the
    // regular throttle. A rate limit reported by the host still counts.
    const cooldown = reason === "background" ? BACKGROUND_COOLDOWN_MS
      : reason === "periodic" ? minPushIntervalMs : milestonePushIntervalMs;
    const from = lastPushAt === 0 ? 0 : lastPushAt + cooldown;
    return Math.max(0, Math.max(backoffUntil, from) - now());
  }

  function canAutoPush(reason: Exclude<SyncPushReason, "manual">): boolean {
    if (!isEnabled() || status.conflict || writing.has(PRIMARY_PREFIX) || status.state === "pulling") return false;
    return autoPushDelay(reason) === 0;
  }

  function recordRateLimit(): number {
    const waitMs = BACKOFF_STEPS_MS[Math.min(backoffStep, BACKOFF_STEPS_MS.length - 1)];
    backoffStep = Math.min(backoffStep + 1, BACKOFF_STEPS_MS.length - 1);
    backoffUntil = now() + waitMs;
    emit({
      state: "rate_limited",
      retryAfterMs: waitMs,
      message: "本地已保存，云端同步频率受限，稍后自动重试",
    });
    return waitMs;
  }

  function verifyEnvelopeHash(code: string, expectedSha8: string): boolean {
    if (!expectedSha8) return true;
    // If custom SHA-256 hashString provided, enforce strict match;
    // if using fallback FNV hash and envelope came from real SHA-256, caller should pass hashString (which app wires to sha256Hex).
    return hashFn(code).slice(0, 8) === expectedSha8;
  }

  async function pullPrefix(prefix: string, useCache = false): Promise<SaveSyncPullResult> {
    if (!isEnabled() || !sdk) return { status: "empty" };
    if (now() < backoffUntil) {
      return { status: "rate_limited", retryAfterMs: backoffUntil - now() };
    }
    try {
      cachedCloudDump = useCache && cachedCloudDump ? cachedCloudDump : await readCloudItems();
      backoffStep = 0;
      const remoteOwner = typeof cachedCloudDump[CLOUD_OWNER_KEY] === "string" && cachedCloudDump[CLOUD_OWNER_KEY]
        ? cachedCloudDump[CLOUD_OWNER_KEY]
        : null;
      const accountSwitched = Boolean(
        prefix === PRIMARY_PREFIX &&
        activeOwnerTag &&
        remoteOwner !== activeOwnerTag,
      );
      const unpacked = unpackEnvelopeFromCloudItems(
        prefix,
        cachedCloudDump,
        hashFn,
        options.hashString ? verifyEnvelopeHash : undefined,
      );
      if (unpacked.status === "empty") {
        return { status: "empty", ownerTag: remoteOwner, accountSwitched };
      }
      if (unpacked.status === "corrupt") {
        return { status: "corrupt", error: unpacked.error, ownerTag: remoteOwner, accountSwitched };
      }
      if (unpacked.status !== "ok") return { status: "error" };
      if (prefix === PRIMARY_PREFIX) {
        lastKnownChunkCount = unpacked.chunkCount;
        if (!activeOwnerTag && remoteOwner) persistLocalOwnerTag(remoteOwner);
      }
      const lastWrittenHere = prefix === PRIMARY_PREFIX && !accountSwitched && Boolean(remoteOwner)
        && lastWrittenMeta === cachedCloudDump[metaKey(PRIMARY_PREFIX)];
      return { status: "ok", envelope: unpacked.envelope, ownerTag: remoteOwner, accountSwitched, lastWrittenHere };
    } catch (error) {
      if (isToyUnauthenticatedError(error)) {
        emit({ state: "unauthenticated", message: "未登录 B站账号，当前仅保存在本机" });
        return { status: "unauthenticated" };
      }
      if (isToyRateLimitError(error)) {
        return { status: "rate_limited", retryAfterMs: recordRateLimit() };
      }
      const msg = error instanceof Error ? error.message : String(error);
      emit({ state: "error", message: msg });
      return { status: "error", error: msg };
    }
  }

  async function pushPrefix(
    prefix: string,
    envelope: SaveSnapshotEnvelope,
    reason: SyncPushReason,
  ): Promise<SaveSyncPushResult> {
    if (!isEnabled() || !sdk || writing.has(prefix)) return { status: "skipped" };
    const t = now();
    if (t < backoffUntil) {
      return { status: "rate_limited", retryAfterMs: backoffUntil - t };
    }

    if (prefix === PRIMARY_PREFIX) {
      if (reason !== "manual" && !canAutoPush(reason)) return { status: "skipped" };
      const digest = envelope.sha256 || hashFn(envelope.memoryCode);
      if (digest === lastPushedSha && reason !== "manual") {
        return { status: "skipped" };
      }
    }

    let packed;
    try {
      packed = packEnvelopeToCloudItems(prefix, envelope, deviceId, hashFn);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit({ state: "error", message: msg });
      return { status: "error", error: msg };
    }

    if (prefix === PRIMARY_PREFIX) {
      emit({ state: "pushing", message: null });
      const ownerTag = reason === "manual" && status.conflict?.reason === "account_switched"
        ? cachedCloudDump?.[CLOUD_OWNER_KEY] || generateOwnerTag()
        : activeOwnerTag || generateOwnerTag();
      packed.items[CLOUD_OWNER_KEY] = ownerTag;
    }
    try {
      await cloudRequest(sdk.setCloudStorage(packed.items), prefix);
      if (prefix === PRIMARY_PREFIX) {
        persistLocalOwnerTag(packed.items[CLOUD_OWNER_KEY]);
        lastWrittenMeta = packed.items[metaKey(PRIMARY_PREFIX)];
        try { globalThis.localStorage?.setItem(LOCAL_WRITE_KEY, lastWrittenMeta); } catch { /* private mode */ }
      }
      if (cachedCloudDump) Object.assign(cachedCloudDump, packed.items);

      // Clean trailing obsolete chunks if the new code shrank
      if (prefix === PRIMARY_PREFIX && lastKnownChunkCount > packed.chunkCount) {
        const obsolete: string[] = [];
        for (let i = packed.chunkCount; i < lastKnownChunkCount; i += 1) {
          obsolete.push(chunkKey(prefix, i));
        }
        if (obsolete.length > 0 && typeof sdk.removeCloudStorage === "function") {
          try {
            await cloudRequest(sdk.removeCloudStorage(obsolete), prefix);
            if (cachedCloudDump) for (const k of obsolete) delete cachedCloudDump[k];
          } catch {
            // The manifest already limits reads to the new chunk count.
          }
        }
      }

      backoffStep = 0;
      if (prefix === PRIMARY_PREFIX) {
        lastKnownChunkCount = packed.chunkCount;
        lastPushAt = t;
        lastPushedSha = envelope.sha256 || hashFn(envelope.memoryCode);
        emit({
          state: "synced",
          lastSyncedAt: t,
          lastSyncedRevision: envelope.revision,
          retryAfterMs: null,
          message: null,
          conflict: null,
        });
      }
      return { status: "ok" };
    } catch (error) {
      if (isToyUnauthenticatedError(error)) {
        emit({ state: "unauthenticated", message: "登录后可自动云同步记忆卡" });
        return { status: "unauthenticated" };
      }
      if (isToyRateLimitError(error)) {
        return { status: "rate_limited", retryAfterMs: recordRateLimit() };
      }
      const msg = error instanceof Error ? error.message : String(error);
      emit({ state: "error", message: msg });
      return { status: "error", error: msg };
    }
  }

  return {
    get kind() {
      return isEnabled() ? "bilibili-cloud" as const : "none" as const;
    },
    mode: "bidirectional",
    async pull() {
      if (!isEnabled()) return { status: "empty" };
      emit({ state: "pulling", message: null });
      const res = await pullPrefix(PRIMARY_PREFIX, false);
      if (res.status === "ok" || res.status === "empty") {
        // Reading a remote record alone does not establish agreement.
        emit({ state: "idle", message: null });
      } else if (res.status === "rate_limited") {
        emit({ state: "rate_limited", retryAfterMs: res.retryAfterMs ?? null, message: "云端请求过于频繁，请稍后再试。" });
      } else if (res.status === "corrupt") {
        emit({ state: "error", message: "云存档校验失败，请保留本机进度。" });
      }
      return res;
    },
    canAutoPush,
    autoPushDelay,
    async readPreferences() {
      if (!isEnabled()) return null;
      const dump = pendingRead ? await pendingRead : cachedCloudDump ?? await readCloudItems();
      return typeof dump[PREFERENCES_KEY] === "string" ? dump[PREFERENCES_KEY] : null;
    },
    async writePreferences(value) {
      if (!isEnabled() || !sdk || writing.has(PREFERENCES_KEY) || now() < backoffUntil) return false;
      if (new TextEncoder().encode(value).length > MAX_VALUE_BYTES) return false;
      try {
        await cloudRequest(sdk.setCloudStorage({ [PREFERENCES_KEY]: value }), PREFERENCES_KEY);
        if (cachedCloudDump) cachedCloudDump[PREFERENCES_KEY] = value;
        return true;
      } catch (error) {
        // Settings are a convenience: never turn the save status red for them.
        if (isToyRateLimitError(error)) recordRateLimit();
        return false;
      }
    },
    markCompared(revision) {
      emit({ state: "synced", lastSyncedAt: now(), lastSyncedRevision: revision, message: null });
    },
    async push(envelope, reason) {
      return pushPrefix(PRIMARY_PREFIX, envelope, reason);
    },
    async listCloudSlots(): Promise<CloudSlotSummary[]> {
      if (!isEnabled() || !sdk || now() < backoffUntil) throw new Error("云端槽位暂不可用。");
      const dump = pendingRead ? await pendingRead : cachedCloudDump ?? await readCloudItems();
      checkedSlots = null;
      const out: CloudSlotSummary[] = [];
      for (const slot of [1, 2, 3] as const) {
        const raw = dump[metaKey(slotPrefix(slot))];
        if (raw === undefined) continue;
        try {
          const meta = JSON.parse(raw) as CloudMetaRecord;
          if (!meta || meta.v !== 1 || !Number.isInteger(meta.n) || meta.n < 1 || meta.n > MAX_CHUNKS_PER_SLOT) {
            throw new Error("Invalid slot metadata");
          }
          out.push({
            slot,
            updatedAt: meta.ts,
            revision: meta.rev,
            summary: {
              uniqueCards: meta.u ?? 0,
              altCards: meta.alt ?? 0,
              stereoCards: meta.st ?? 0,
              coins: meta.c ?? 0,
              totalOpenings: meta.op ?? 0,
            },
          });
        } catch {
          cachedCloudDump = null;
          throw new Error("云端槽位信息异常，已暂停写入。");
        }
      }
      checkedSlots = slotListing(dump);
      return out;
    },
    async pushCloudSlot(slot, envelope) {
      if (!cachedCloudDump || checkedSlots !== slotListing(cachedCloudDump)) {
        return { status: "error", error: "云端槽位尚未核对或有更新，请重新打开设置再试。" };
      }
      return pushPrefix(slotPrefix(slot), envelope, "manual");
    },
    async pullCloudSlot(slot) {
      return pullPrefix(slotPrefix(slot), false);
    },
    getStatus() {
      if (status.state === "disabled" && isEnabled()) status = { ...status, state: "idle" };
      return status;
    },
    subscribeStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    acknowledgeCloudOwner(ownerTag?: string | null) {
      persistLocalOwnerTag(ownerTag ?? null);
    },
    setConflict(conflict: SyncConflictInfo | null) {
      emit({
        state: conflict ? "conflict" : "idle",
        conflict,
        message: conflict
          ? (conflict.reason === "account_switched"
              ? "检测到可能切换了 B站账号，请选择如何处理当前设备存档"
              : "检测到云端与本机记忆卡进度不同，请选择保留哪一份")
          : null,
      });
    },
  };
}

export function createBilibiliSharedStorageAdapter(options: {
  sdk: ToySdk | null;
  storageId: string;
  isSupported: (ability: string) => boolean;
}): SharedStorageAdapter | undefined {
  const { sdk, storageId, isSupported } = options;
  const cleanId = String(storageId || "").trim();
  if (!sdk || !cleanId || !/^st_[a-z0-9]{16}$/.test(cleanId)) return undefined;
  if (!isSupported("getSharedStorage") || !isSupported("setSharedStorage")) return undefined;
  if (typeof sdk.getSharedStorage !== "function" || typeof sdk.setSharedStorage !== "function") return undefined;
  const validKey = (key: string) => /^[A-Za-z0-9_-]{1,128}$/.test(key) && !key.startsWith("__");

  return {
    storageId: cleanId,
    async readAll() {
      return (await sdk.getSharedStorage!(cleanId)) ?? {};
    },
    async write(items) {
      const safe: Record<string, string> = {};
      for (const [k, v] of Object.entries(items)) {
        if (!validKey(k)) continue;
        const val = String(v ?? "");
        if (new TextEncoder().encode(val).length > 1024) throw new Error(`Shared storage value for ${k} exceeds 1024 bytes`);
        safe[k] = val;
      }
      if (Object.keys(safe).length === 0) return;
      await sdk.setSharedStorage!(cleanId, safe);
    },
    async remove(keys) {
      const safeKeys = keys.filter(validKey);
      if (typeof sdk.removeSharedStorage !== "function" || safeKeys.length === 0) return;
      await sdk.removeSharedStorage(cleanId, safeKeys);
    },
  };
}
