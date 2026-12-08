import { constantTimeStringEqual, deriveSealKey, hmacSha256Hex, integrityTag } from "./crypto-seal.js";

const DB_NAME = "greed-island-browser";
// NEVER bump this. The first edition (served from /v1/ on the same origin)
// opens this database at version 2 without an onversionchange handler, so an
// upgrade from v2 would block forever in one tab and VersionError the other.
// New stores (e.g. memory-card slots) live in their own database instead.
const DB_VERSION = 2;
const SNAPSHOT_STORE = "snapshots";
const BACKUP_STORE = "snapshots_backup";
const ROLLBACK_STORE = "rollback";
const MIRROR_PREFIX = "greed-island:mirror:v1:";
const ROLLBACK_LS_PREFIX = "greed-island:rollback:v1:";

const memorySnapshots = new Map();
const memoryRollbacks = new Map();
const scopeQueues = new Map();
let persistRequested = false;

function clone(value) {
  if (value === undefined) return undefined;
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function mirrorStorageKey(scope) {
  return `${MIRROR_PREFIX}${scope}`;
}

function rollbackStorageKey(scope) {
  return `${ROLLBACK_LS_PREFIX}${scope}`;
}

/** Trim overly long opening logs only inside the compact localStorage mirror so
 *  core progress (coins, luck, full 166-card collection, cooldowns) ALWAYS fits safely. */
function compactForMirror(snapshot, { maxOpenings = 40, maxIdempotency = 30 } = {}) {
  const copy = clone(snapshot);
  if (!copy || typeof copy !== "object" || !copy.profiles || typeof copy.profiles !== "object") {
    return copy;
  }
  for (const profile of Object.values(copy.profiles)) {
    if (!profile || typeof profile !== "object") continue;
    if (Array.isArray(profile.openings) && profile.openings.length > maxOpenings) {
      const pinned = profile.openings.filter((o) => o?.packId === "starter" || String(o?.packId || "").startsWith("milestone_"));
      const tail = profile.openings.slice(-maxOpenings);
      const seen = new Set(tail.map((o) => o?.openingId));
      profile.openings = [...pinned.filter((o) => !seen.has(o?.openingId)), ...tail];
    }
    if (profile.idempotency && typeof profile.idempotency === "object") {
      const keys = Object.keys(profile.idempotency);
      if (keys.length > maxIdempotency) {
        const trimmed = {};
        for (const k of keys.slice(-maxIdempotency)) trimmed[k] = profile.idempotency[k];
        profile.idempotency = trimmed;
      }
    }
  }
  return copy;
}

function progressMetrics(snapshot) {
  if (!isValidSnapshotObject(snapshot)) return { revision: -1, copies: 0, openings: 0, coins: 0 };
  const revision = Number.isSafeInteger(snapshot.revision) ? snapshot.revision : 0;
  const profiles = snapshot.version === 2 && snapshot.profiles
    ? Object.values(snapshot.profiles)
    : snapshot.profile
      ? [snapshot.profile]
      : [];
  let copies = 0;
  let openings = 0;
  let coins = 0;
  for (const p of profiles) {
    if (!p || typeof p !== "object") continue;
    coins += Math.max(0, Number(p.coins) || 0);
    if (Array.isArray(p.openings)) openings += p.openings.length;
    if (p.collection && typeof p.collection === "object") {
      for (const n of Object.values(p.collection)) {
        if (Number(n) > 0) copies += Number(n);
      }
    }
  }
  return { revision, copies, openings, coins };
}

function wouldWipeRealProgress(incoming, existing) {
  const inc = progressMetrics(incoming);
  const cur = progressMetrics(existing);
  if (cur.revision < 0) return false;
  const curHasProgress = cur.copies > 0 || cur.openings > 0 || cur.coins > 0;
  const incIsBlank = inc.copies === 0 && inc.openings === 0 && inc.coins === 0;
  if (curHasProgress && incIsBlank) return true;
  if (cur.revision > inc.revision && curHasProgress) return true;
  return false;
}

function signMirrorRecord(scope, revision, serializedSnapshot) {
  const key = deriveSealKey("mac:GI-LOCAL-MIRROR-V1");
  return hmacSha256Hex(key, `${scope}|${revision}|${serializedSnapshot}`);
}

function writeLocalStorageMirror(storageKey, scope, snapshot) {
  if (typeof globalThis.localStorage === "undefined") return false;
  try {
    if (!snapshot) {
      globalThis.localStorage.removeItem(storageKey);
      return true;
    }
    const attempts = [
      { maxOpenings: 40, maxIdempotency: 30 },
      { maxOpenings: 8, maxIdempotency: 8 },
      { maxOpenings: 0, maxIdempotency: 0 },
    ];
    for (const opts of attempts) {
      try {
        const compact = compactForMirror(snapshot, opts);
        const revision = Number.isSafeInteger(compact?.revision) ? compact.revision : 0;
        const serialized = JSON.stringify(compact);
        const sig = signMirrorRecord(scope, revision, serialized);
        globalThis.localStorage.setItem(
          storageKey,
          JSON.stringify({ v: 1, revision, savedAt: Date.now(), data: serialized, sig }),
        );
        return true;
      } catch {
        // Retry with smaller mirror payload on QuotaExceededError
      }
    }
    return false;
  } catch {
    return false;
  }
}

function readLocalStorageMirror(storageKey, scope) {
  if (typeof globalThis.localStorage === "undefined") return null;
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || typeof parsed.data !== "string" || typeof parsed.sig !== "string") {
      return null;
    }
    const revision = Number.isSafeInteger(parsed.revision) ? parsed.revision : 0;
    const expected = signMirrorRecord(scope, revision, parsed.data);
    if (!constantTimeStringEqual(parsed.sig, expected)) {
      return null;
    }
    const snapshot = JSON.parse(parsed.data);
    return isValidSnapshotObject(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

function isValidSnapshotObject(value) {
  if (!value || typeof value !== "object") return false;
  if (value.version === 2 && value.profiles && typeof value.profiles === "object") return true;
  if (value.profile && typeof value.profile === "object") return true;
  return false;
}

/* Sealed IndexedDB rows (v2 scopes): the snapshot is stored as an exact JSON
 * string plus an HMAC tag, so hand-edited values in DevTools are rejected
 * instead of silently loaded. Unsealed rows are only accepted for unsealed
 * scopes (the first edition's "local" scope). */
function encodeRow(scope, snapshot, sealed) {
  if (!sealed) return { ...snapshot, scope };
  const data = JSON.stringify({ ...snapshot, scope });
  const revision = Number.isSafeInteger(snapshot?.revision) ? snapshot.revision : 0;
  return { scope, v: 2, revision, data, sig: integrityTag(scope, `${revision}|${data}`) };
}

function decodeRow(scope, row, sealed) {
  if (!row || typeof row !== "object") return { value: null, tampered: false };
  if (!sealed) return { value: isValidSnapshotObject(row) ? row : null, tampered: false };
  if (row.v !== 2 || typeof row.data !== "string" || typeof row.sig !== "string") {
    return { value: null, tampered: isValidSnapshotObject(row) };
  }
  const revision = Number.isSafeInteger(row.revision) ? row.revision : 0;
  if (!constantTimeStringEqual(row.sig, integrityTag(scope, `${revision}|${row.data}`))) {
    return { value: null, tampered: true };
  }
  try {
    const parsed = JSON.parse(row.data);
    return { value: isValidSnapshotObject(parsed) ? parsed : null, tampered: false };
  } catch {
    return { value: null, tampered: true };
  }
}

function snapshotRevision(value) {
  if (!isValidSnapshotObject(value)) return -1;
  return Number.isSafeInteger(value.revision) ? value.revision : 0;
}

function resetOpenDatabase() {
  openDatabase.promise = null;
}

function openDatabase() {
  if (typeof globalThis.indexedDB === "undefined") return Promise.resolve(null);
  if (openDatabase.promise) return openDatabase.promise;
  const promise = new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };
    const timer = setTimeout(() => {
      finish(reject, new Error("IndexedDB open timed out"));
    }, 4000);
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: "scope" });
      }
      if (!db.objectStoreNames.contains(BACKUP_STORE)) {
        db.createObjectStore(BACKUP_STORE, { keyPath: "scope" });
      }
      if (!db.objectStoreNames.contains(ROLLBACK_STORE)) {
        db.createObjectStore(ROLLBACK_STORE, { keyPath: "scope" });
      }
    };
    request.onblocked = () => {
      finish(reject, new Error("IndexedDB open blocked by another tab"));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        resetOpenDatabase();
      };
      db.onclose = () => {
        resetOpenDatabase();
      };
      finish(resolve, db);
    };
    request.onerror = () => finish(reject, request.error ?? new Error("IndexedDB open failed"));
  }).catch(() => {
    // Never permanently cache null — allow subsequent calls to reconnect cleanly.
    if (openDatabase.promise === promise) resetOpenDatabase();
    return null;
  });
  openDatabase.promise = promise;
  return promise;
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function idbTxDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB write failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB write aborted"));
  });
}

export async function requestPersistentStorage() {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.persist !== "function") {
    return { supported: false, persisted: false };
  }
  try {
    if (typeof storage.persisted === "function") {
      const already = await storage.persisted();
      if (already) {
        persistRequested = true;
        return { supported: true, persisted: true };
      }
    }
    persistRequested = true;
    const granted = await storage.persist();
    return { supported: true, persisted: Boolean(granted) };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function getPersistenceStatus(scope = "local") {
  const storage = globalThis.navigator?.storage;
  const persistSupported = Boolean(storage && typeof storage.persist === "function");
  let persisted = false;
  let usageBytes = null;
  let quotaBytes = null;

  if (storage) {
    try {
      if (typeof storage.persisted === "function") persisted = Boolean(await storage.persisted());
    } catch {
      persisted = false;
    }
    try {
      if (typeof storage.estimate === "function") {
        const est = await storage.estimate();
        if (Number.isFinite(est?.usage)) usageBytes = est.usage;
        if (Number.isFinite(est?.quota)) quotaBytes = est.quota;
      }
    } catch {
      /* ignore estimate failures */
    }
  }

  const ua = String(globalThis.navigator?.userAgent ?? "");
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(ua);
  const isStandalone = Boolean(
    globalThis.matchMedia?.("(display-mode: standalone)")?.matches ||
    globalThis.navigator?.standalone === true,
  );
  const mirrorHealthy = Boolean(readLocalStorageMirror(mirrorStorageKey(scope), String(scope)));

  return {
    indexedDB: typeof globalThis.indexedDB !== "undefined",
    localStorageAvailable: typeof globalThis.localStorage !== "undefined",
    persistSupported,
    persisted,
    usageBytes,
    quotaBytes,
    isSafari,
    isStandalone,
    mirrorHealthy,
  };
}

export function createMemorySnapshotStore(initial = null, { readStatus = null } = {}) {
  let value = clone(initial);
  let rollback = null;
  return {
    async get() {
      return clone(value);
    },
    async put(next) {
      value = clone(next);
      return { idb: true, mirror: true, blocked: false };
    },
    lastReadStatus() {
      return readStatus ? { ...readStatus } : { idb: "ok", mirror: "ok", tampered: [], winner: value ? "memory" : null };
    },
    lastWriteStatus() {
      return { idb: true, mirror: true, at: Date.now() };
    },
    async clear() {
      value = null;
    },
    async saveRollback(snapshot) {
      rollback = clone(snapshot);
    },
    async getRollback() {
      return clone(rollback);
    },
    async clearRollback() {
      rollback = null;
    },
    subscribe() {
      return () => {};
    },
  };
}

export function createSnapshotStore(scope, { sealed = false, readOnly = false } = {}) {
  const key = String(scope);
  const mirrorKey = mirrorStorageKey(key);
  const rollbackLsKey = rollbackStorageKey(key);
  const listeners = new Set();
  let channel = null;
  // What the last get()/put() could actually reach. The local API uses this
  // to refuse creating a blank save on top of storage it simply failed to read.
  let lastRead = { idb: "unknown", mirror: "unknown", tampered: [], winner: null };
  let lastWrite = { idb: null, mirror: null, at: 0 };

  if (typeof globalThis.window !== "undefined" && typeof globalThis.BroadcastChannel === "function") {
    try {
      channel = new globalThis.BroadcastChannel(`greed-island:${key}`);
      channel.onmessage = () => listeners.forEach((listener) => listener());
    } catch {
      channel = null;
    }
  }

  // Last-chance synchronous mirror flush if tab closes or hides mid-session
  if (!readOnly && typeof globalThis.window !== "undefined") {
    const flushMirror = () => {
      const latest = memorySnapshots.get(key);
      if (latest) writeLocalStorageMirror(mirrorKey, key, latest);
    };
    globalThis.window.addEventListener?.("pagehide", flushMirror);
    globalThis.document?.addEventListener?.("visibilitychange", () => {
      if (globalThis.document?.visibilityState === "hidden") flushMirror();
    });
  }

  async function writeIdbPrimary(database, value, { force = false, allowRetry = true } = {}) {
    if (!database) return false;
    try {
      const stores = database.objectStoreNames.contains(BACKUP_STORE)
        ? [SNAPSHOT_STORE, BACKUP_STORE]
        : [SNAPSHOT_STORE];
      const tx = database.transaction(stores, "readwrite");
      const primaryStore = tx.objectStore(SNAPSHOT_STORE);
      const previousRow = await idbRequest(primaryStore.get(key)).catch(() => null);
      const previous = decodeRow(key, previousRow, sealed).value;
      if (!force && wouldWipeRealProgress(value, previous)) {
        tx.abort();
        return false;
      }
      if (stores.includes(BACKUP_STORE) && isValidSnapshotObject(previous)) {
        const backupStore = tx.objectStore(BACKUP_STORE);
        const existingBackupRow = await idbRequest(backupStore.get(key)).catch(() => null);
        const existingBackup = decodeRow(key, existingBackupRow, sealed).value;
        // Never push a real save out of BACKUP_STORE with an empty guest snapshot
        if (!wouldWipeRealProgress(previous, existingBackup)) {
          backupStore.put(sealed ? previousRow : { ...previous, scope: key });
        }
      }
      primaryStore.put(encodeRow(key, value, sealed));
      await idbTxDone(tx);
      return true;
    } catch (err) {
      if (allowRetry && (err?.name === "InvalidStateError" || err?.name === "TransactionInactiveError")) {
        resetOpenDatabase();
        const reopened = await openDatabase();
        if (reopened) return writeIdbPrimary(reopened, value, { force, allowRetry: false });
      }
      return false;
    }
  }

  async function readIdbSnapshots(allowRetry = true) {
    const database = await openDatabase();
    if (!database) {
      return {
        database: null,
        idbPrimary: null,
        idbBackup: null,
        status: typeof globalThis.indexedDB === "undefined" ? "unavailable" : "error",
        tampered: [],
      };
    }
    try {
      const hasBackup = database.objectStoreNames.contains(BACKUP_STORE);
      const tx = database.transaction(hasBackup ? [SNAPSHOT_STORE, BACKUP_STORE] : [SNAPSHOT_STORE], "readonly");
      const primaryRow = await idbRequest(tx.objectStore(SNAPSHOT_STORE).get(key));
      const backupRow = hasBackup
        ? await idbRequest(tx.objectStore(BACKUP_STORE).get(key)).catch(() => null)
        : null;
      const primary = decodeRow(key, primaryRow, sealed);
      const backup = decodeRow(key, backupRow, sealed);
      const tampered = [];
      if (primary.tampered) tampered.push("idb-primary");
      if (backup.tampered) tampered.push("idb-backup");
      return { database, idbPrimary: primary.value, idbBackup: backup.value, status: "ok", tampered };
    } catch (err) {
      if (allowRetry && (err?.name === "InvalidStateError" || err?.name === "TransactionInactiveError" || err?.name === "UnknownError")) {
        resetOpenDatabase();
        return readIdbSnapshots(false);
      }
      return { database: null, idbPrimary: null, idbBackup: null, status: "error", tampered: [] };
    }
  }

  async function get() {
    const { database, idbPrimary, idbBackup, status, tampered } = await readIdbSnapshots();

    const lsMirror = readLocalStorageMirror(mirrorKey, key);
    const mirrorRaw = (() => {
      try { return globalThis.localStorage?.getItem(mirrorKey) ?? null; } catch { return undefined; }
    })();
    const memCopy = memorySnapshots.get(key) ?? null;
    lastRead = {
      idb: status,
      mirror: mirrorRaw === undefined ? "unavailable" : lsMirror ? "ok" : mirrorRaw ? "tampered" : "empty",
      tampered: mirrorRaw && !lsMirror ? [...tampered, "ls-mirror"] : tampered,
      winner: null,
    };

    // Select the highest valid revision across IDB primary, IDB backup, verified localStorage mirror, and memory.
    const candidates = [
      { source: "idb-primary", value: idbPrimary },
      { source: "idb-backup", value: idbBackup },
      { source: "ls-mirror", value: lsMirror },
      { source: "memory", value: memCopy },
    ].filter((entry) => isValidSnapshotObject(entry.value));

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      const ma = progressMetrics(a.value);
      const mb = progressMetrics(b.value);
      if (mb.revision !== ma.revision) return mb.revision - ma.revision;
      if (mb.copies !== ma.copies) return mb.copies - ma.copies;
      return mb.openings - ma.openings;
    });
    const winner = candidates[0];
    const resolved = clone(winner.value);
    lastRead.winner = winner.source;
    if (readOnly) return resolved;
    memorySnapshots.set(key, resolved);

    // Self-heal IndexedDB if primary was wiped or behind the verified mirror/backup!
    if (database && winner.source !== "idb-primary") {
      void writeIdbPrimary(database, { ...resolved, scope: key });
    }
    // Self-heal localStorage mirror if missing or behind IDB!
    if (!lsMirror || snapshotRevision(lsMirror) < snapshotRevision(resolved)) {
      writeLocalStorageMirror(mirrorKey, key, resolved);
    }

    return resolved;
  }

  async function put(snapshot, { force = false } = {}) {
    if (readOnly) throw new Error(`Snapshot store ${key} is read-only`);
    const value = { ...clone(snapshot), scope: key };
    if (!force) {
      const existingMirror = readLocalStorageMirror(mirrorKey, key);
      if (wouldWipeRealProgress(value, existingMirror)) {
        // Protect real persisted progress from accidental blank-guest overwrite!
        memorySnapshots.set(key, clone(existingMirror));
        return { idb: false, mirror: false, blocked: true };
      }
    }
    memorySnapshots.set(key, value);

    // Dual-write synchronously to verified localStorage mirror FIRST so sudden close cannot lose progress.
    const mirrorOk = writeLocalStorageMirror(mirrorKey, key, value);

    // Opportunistically request browser persistence lock once on real write.
    if (!persistRequested) {
      void requestPersistentStorage();
    }

    const database = await openDatabase();
    const idbOk = database ? await writeIdbPrimary(database, value, { force }) : false;
    lastWrite = { idb: idbOk, mirror: mirrorOk, at: Date.now() };

    if (channel) {
      try { channel.postMessage({ revision: value.revision ?? 0 }); } catch { /* closed channel */ }
    }
    listeners.forEach((listener) => listener(value));
    return { idb: idbOk, mirror: mirrorOk, blocked: false };
  }

  async function clear() {
    if (readOnly) throw new Error(`Snapshot store ${key} is read-only`);
    memorySnapshots.delete(key);
    writeLocalStorageMirror(mirrorKey, key, null);
    const database = await openDatabase();
    if (database) {
      try {
        const stores = [SNAPSHOT_STORE];
        if (database.objectStoreNames.contains(BACKUP_STORE)) stores.push(BACKUP_STORE);
        const tx = database.transaction(stores, "readwrite");
        for (const s of stores) tx.objectStore(s).delete(key);
        await idbTxDone(tx);
      } catch {
        /* best effort */
      }
    }
    if (channel) {
      try { channel.postMessage({ cleared: true }); } catch { /* closed channel */ }
    }
    listeners.forEach((listener) => listener(null));
  }

  async function saveRollback(snapshot) {
    if (readOnly || !isValidSnapshotObject(snapshot)) return;
    const value = { ...clone(snapshot), scope: key };
    memoryRollbacks.set(key, value);
    writeLocalStorageMirror(rollbackLsKey, `${key}:rollback`, value);
    const database = await openDatabase();
    if (database && database.objectStoreNames.contains(ROLLBACK_STORE)) {
      try {
        const tx = database.transaction(ROLLBACK_STORE, "readwrite");
        tx.objectStore(ROLLBACK_STORE).put(encodeRow(key, value, sealed));
        await idbTxDone(tx);
      } catch {
        /* localStorage & memory copy already saved */
      }
    }
  }

  async function getRollback() {
    const database = await openDatabase();
    if (database && database.objectStoreNames.contains(ROLLBACK_STORE)) {
      try {
        const tx = database.transaction(ROLLBACK_STORE, "readonly");
        const row = decodeRow(key, await idbRequest(tx.objectStore(ROLLBACK_STORE).get(key)), sealed).value;
        if (isValidSnapshotObject(row)) return clone(row);
      } catch {
        /* fall back to mirror/memory */
      }
    }
    const ls = readLocalStorageMirror(rollbackLsKey, `${key}:rollback`);
    if (isValidSnapshotObject(ls)) return clone(ls);
    const mem = memoryRollbacks.get(key);
    return isValidSnapshotObject(mem) ? clone(mem) : null;
  }

  async function clearRollback() {
    memoryRollbacks.delete(key);
    writeLocalStorageMirror(rollbackLsKey, `${key}:rollback`, null);
    const database = await openDatabase();
    if (database && database.objectStoreNames.contains(ROLLBACK_STORE)) {
      try {
        const tx = database.transaction(ROLLBACK_STORE, "readwrite");
        tx.objectStore(ROLLBACK_STORE).delete(key);
        await idbTxDone(tx);
      } catch {
        /* best effort */
      }
    }
  }

  return {
    get,
    put,
    clear,
    saveRollback,
    getRollback,
    clearRollback,
    lastReadStatus: () => ({ ...lastRead, tampered: [...lastRead.tampered] }),
    lastWriteStatus: () => ({ ...lastWrite }),
    subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    scope: key,
  };
}

/**
 * Read-only sweep of every save copy this origin still holds: IndexedDB
 * primary / backup / rollback rows for ALL scopes plus every localStorage
 * mirror. Used by the "memory card fragment" rescue tool to surface profiles
 * that are no longer the active save (inactive guest profiles, backup rows,
 * pre-import rollback copies, the first edition's save). Never writes.
 */
export async function scanSaveFragments() {
  const fragments = [];
  const push = (source, scope, snapshot) => {
    if (isValidSnapshotObject(snapshot)) fragments.push({ source, scope: String(scope ?? ""), snapshot: clone(snapshot) });
  };
  const database = await openDatabase();
  if (database) {
    for (const storeName of [SNAPSHOT_STORE, BACKUP_STORE, ROLLBACK_STORE]) {
      if (!database.objectStoreNames.contains(storeName)) continue;
      try {
        const tx = database.transaction(storeName, "readonly");
        const rows = await idbRequest(tx.objectStore(storeName).getAll());
        for (const row of rows || []) {
          const scope = row?.scope;
          const sealedRow = row && row.v === 2 && typeof row.data === "string";
          const { value } = decodeRow(String(scope), row, sealedRow);
          push(`idb:${storeName}`, scope, value);
        }
      } catch {
        /* keep scanning other stores */
      }
    }
  }
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      for (let i = 0; i < ls.length; i += 1) {
        const k = ls.key(i);
        if (!k) continue;
        if (k.startsWith(MIRROR_PREFIX)) {
          const scope = k.slice(MIRROR_PREFIX.length);
          push("ls:mirror", scope, readLocalStorageMirror(k, scope));
        } else if (k.startsWith(ROLLBACK_LS_PREFIX)) {
          const scope = k.slice(ROLLBACK_LS_PREFIX.length);
          push("ls:rollback", scope, readLocalStorageMirror(k, `${scope}:rollback`));
        }
      }
    }
  } catch {
    /* localStorage blocked */
  }
  for (const [scope, snapshot] of memorySnapshots) push("memory", scope, snapshot);
  return fragments;
}

/**
 * Write-then-read probe of both browser stores. `volatile` means neither
 * IndexedDB nor localStorage can hold data (blocked cookies / storage, some
 * in-app browsers): progress would vanish on refresh, so the UI must say so.
 */
export async function probeStorageDurability() {
  const result = { idb: false, localStorage: false, volatile: true };
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      const k = "greed-island:probe";
      const v = String(Date.now());
      ls.setItem(k, v);
      result.localStorage = ls.getItem(k) === v;
      ls.removeItem(k);
    }
  } catch {
    result.localStorage = false;
  }
  const database = await openDatabase();
  if (database) {
    try {
      const tx = database.transaction(SNAPSHOT_STORE, "readwrite");
      tx.objectStore(SNAPSHOT_STORE).put({ scope: "__probe__", at: Date.now() });
      tx.objectStore(SNAPSHOT_STORE).delete("__probe__");
      await idbTxDone(tx);
      result.idb = true;
    } catch {
      result.idb = false;
    }
  }
  result.volatile = !result.idb && !result.localStorage;
  return result;
}

export async function withScopeLock(scope, operation) {
  const key = String(scope);
  const locks = globalThis.navigator?.locks;
  if (locks?.request) {
    return locks.request(`greed-island:${key}`, { mode: "exclusive" }, operation);
  }
  const previous = scopeQueues.get(key) ?? Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  scopeQueues.set(key, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (scopeQueues.get(key) === current) scopeQueues.delete(key);
  }
}

export function storageCapability() {
  return {
    indexedDB: typeof globalThis.indexedDB !== "undefined",
    localStorage: typeof globalThis.localStorage !== "undefined",
    persistent: typeof globalThis.indexedDB !== "undefined" || typeof globalThis.localStorage !== "undefined",
    storagePersist: Boolean(globalThis.navigator?.storage?.persist),
    broadcastChannel: typeof globalThis.BroadcastChannel === "function",
    webLocks: Boolean(globalThis.navigator?.locks?.request),
  };
}

/** Test-only: forget cached connections and in-memory copies. */
export function __resetStorageForTests() {
  resetOpenDatabase();
  memorySnapshots.clear();
  memoryRollbacks.clear();
}
