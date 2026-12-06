import { constantTimeStringEqual, deriveSealKey, hmacSha256Hex } from "./crypto-seal.js";

const DB_NAME = "greed-island-browser";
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
function compactForMirror(snapshot) {
  const copy = clone(snapshot);
  if (!copy || typeof copy !== "object" || !copy.profiles || typeof copy.profiles !== "object") {
    return copy;
  }
  for (const profile of Object.values(copy.profiles)) {
    if (!profile || typeof profile !== "object") continue;
    if (Array.isArray(profile.openings) && profile.openings.length > 50) {
      profile.openings = profile.openings.slice(-50);
    }
    if (profile.idempotency && typeof profile.idempotency === "object") {
      const keys = Object.keys(profile.idempotency);
      if (keys.length > 40) {
        const trimmed = {};
        for (const k of keys.slice(-40)) trimmed[k] = profile.idempotency[k];
        profile.idempotency = trimmed;
      }
    }
  }
  return copy;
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
    const compact = compactForMirror(snapshot);
    const revision = Number.isSafeInteger(compact?.revision) ? compact.revision : 0;
    const serialized = JSON.stringify(compact);
    const sig = signMirrorRecord(scope, revision, serialized);
    globalThis.localStorage.setItem(
      storageKey,
      JSON.stringify({ v: 1, revision, savedAt: Date.now(), data: serialized, sig }),
    );
    return true;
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

function snapshotRevision(value) {
  if (!isValidSnapshotObject(value)) return -1;
  return Number.isSafeInteger(value.revision) ? value.revision : 0;
}

function openDatabase() {
  if (typeof globalThis.indexedDB === "undefined") return Promise.resolve(null);
  if (openDatabase.promise) return openDatabase.promise;
  openDatabase.promise = new Promise((resolve, reject) => {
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
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  }).catch(() => null);
  return openDatabase.promise;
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

export function createMemorySnapshotStore(initial = null) {
  let value = clone(initial);
  let rollback = null;
  return {
    async get() {
      return clone(value);
    },
    async put(next) {
      value = clone(next);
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

export function createSnapshotStore(scope) {
  const key = String(scope);
  const mirrorKey = mirrorStorageKey(key);
  const rollbackLsKey = rollbackStorageKey(key);
  const listeners = new Set();
  let channel = null;

  if (typeof globalThis.window !== "undefined" && typeof globalThis.BroadcastChannel === "function") {
    try {
      channel = new globalThis.BroadcastChannel(`greed-island:${key}`);
      channel.onmessage = () => listeners.forEach((listener) => listener());
    } catch {
      channel = null;
    }
  }

  // Last-chance synchronous mirror flush if tab closes or hides mid-session
  if (typeof globalThis.window !== "undefined") {
    const flushMirror = () => {
      const latest = memorySnapshots.get(key);
      if (latest) writeLocalStorageMirror(mirrorKey, key, latest);
    };
    globalThis.window.addEventListener?.("pagehide", flushMirror);
    globalThis.document?.addEventListener?.("visibilitychange", () => {
      if (globalThis.document?.visibilityState === "hidden") flushMirror();
    });
  }

  async function writeIdbPrimary(database, value) {
    if (!database) return false;
    try {
      const stores = database.objectStoreNames.contains(BACKUP_STORE)
        ? [SNAPSHOT_STORE, BACKUP_STORE]
        : [SNAPSHOT_STORE];
      const tx = database.transaction(stores, "readwrite");
      const primaryStore = tx.objectStore(SNAPSHOT_STORE);
      if (stores.includes(BACKUP_STORE)) {
        const previous = await idbRequest(primaryStore.get(key)).catch(() => null);
        if (isValidSnapshotObject(previous)) {
          tx.objectStore(BACKUP_STORE).put({ ...previous, scope: key });
        }
      }
      primaryStore.put(value);
      await idbTxDone(tx);
      return true;
    } catch {
      return false;
    }
  }

  async function get() {
    const database = await openDatabase();
    let idbPrimary = null;
    let idbBackup = null;

    if (database) {
      try {
        const hasBackup = database.objectStoreNames.contains(BACKUP_STORE);
        const tx = database.transaction(hasBackup ? [SNAPSHOT_STORE, BACKUP_STORE] : [SNAPSHOT_STORE], "readonly");
        idbPrimary = await idbRequest(tx.objectStore(SNAPSHOT_STORE).get(key)).catch(() => null);
        if (hasBackup) {
          idbBackup = await idbRequest(tx.objectStore(BACKUP_STORE).get(key)).catch(() => null);
        }
      } catch {
        idbPrimary = null;
        idbBackup = null;
      }
    }

    const lsMirror = readLocalStorageMirror(mirrorKey, key);
    const memCopy = memorySnapshots.get(key) ?? null;

    // Select the highest valid revision across IDB primary, IDB backup, verified localStorage mirror, and memory.
    const candidates = [
      { source: "idb-primary", value: idbPrimary },
      { source: "idb-backup", value: idbBackup },
      { source: "ls-mirror", value: lsMirror },
      { source: "memory", value: memCopy },
    ].filter((entry) => isValidSnapshotObject(entry.value));

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => snapshotRevision(b.value) - snapshotRevision(a.value));
    const winner = candidates[0];
    const resolved = clone(winner.value);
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

  async function put(snapshot) {
    const value = { ...clone(snapshot), scope: key };
    memorySnapshots.set(key, value);

    // Dual-write synchronously to verified localStorage mirror FIRST so sudden close cannot lose progress.
    writeLocalStorageMirror(mirrorKey, key, value);

    // Opportunistically request browser persistence lock once on real write.
    if (!persistRequested) {
      void requestPersistentStorage();
    }

    const database = await openDatabase();
    if (database) {
      await writeIdbPrimary(database, value);
    }

    if (channel) {
      try { channel.postMessage({ revision: value.revision ?? 0 }); } catch { /* closed channel */ }
    }
    listeners.forEach((listener) => listener(value));
  }

  async function clear() {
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
    if (!isValidSnapshotObject(snapshot)) return;
    const value = { ...clone(snapshot), scope: key };
    memoryRollbacks.set(key, value);
    writeLocalStorageMirror(rollbackLsKey, `${key}:rollback`, value);
    const database = await openDatabase();
    if (database && database.objectStoreNames.contains(ROLLBACK_STORE)) {
      try {
        const tx = database.transaction(ROLLBACK_STORE, "readwrite");
        tx.objectStore(ROLLBACK_STORE).put(value);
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
        const row = await idbRequest(tx.objectStore(ROLLBACK_STORE).get(key));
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
    subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    scope: key,
  };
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
