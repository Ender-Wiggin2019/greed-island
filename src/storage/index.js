const DB_NAME = "greed-island-browser";
const DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshots";
const memorySnapshots = new Map();
const scopeQueues = new Map();

function clone(value) {
  if (value === undefined) return undefined;
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function openDatabase() {
  if (typeof globalThis.indexedDB === "undefined") return Promise.resolve(null);
  if (openDatabase.promise) return openDatabase.promise;
  openDatabase.promise = new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SNAPSHOT_STORE)) {
        request.result.createObjectStore(SNAPSHOT_STORE, { keyPath: "scope" });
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

export function createMemorySnapshotStore(initial = null) {
  let value = clone(initial);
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
    subscribe() {
      return () => {};
    },
  };
}

export function createSnapshotStore(scope) {
  const key = String(scope);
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

  async function get() {
    const database = await openDatabase();
    if (!database) return clone(memorySnapshots.get(key) ?? null);
    try {
      const transaction = database.transaction(SNAPSHOT_STORE, "readonly");
      const result = await idbRequest(transaction.objectStore(SNAPSHOT_STORE).get(key));
      return clone(result ?? null);
    } catch {
      return clone(memorySnapshots.get(key) ?? null);
    }
  }

  async function put(snapshot) {
    const value = { ...clone(snapshot), scope: key };
    memorySnapshots.set(key, value);
    const database = await openDatabase();
    if (database) {
      try {
        const transaction = database.transaction(SNAPSHOT_STORE, "readwrite");
        transaction.objectStore(SNAPSHOT_STORE).put(value);
        await new Promise((resolve, reject) => {
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB write failed"));
          transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB write aborted"));
        });
      } catch {
        // The memory copy remains usable for private browsing and blocked IDB.
      }
    }
    if (channel) {
      try { channel.postMessage({ revision: value.revision ?? 0 }); } catch { /* closed channel */ }
    }
    listeners.forEach((listener) => listener(value));
  }

  async function clear() {
    memorySnapshots.delete(key);
    const database = await openDatabase();
    if (database) {
      try {
        const transaction = database.transaction(SNAPSHOT_STORE, "readwrite");
        transaction.objectStore(SNAPSHOT_STORE).delete(key);
        await new Promise((resolve, reject) => {
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB delete failed"));
          transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB delete aborted"));
        });
      } catch {
        // Best effort; local memory is already clear.
      }
    }
    if (channel) {
      try { channel.postMessage({ cleared: true }); } catch { /* closed channel */ }
    }
    listeners.forEach((listener) => listener(null));
  }

  return {
    get,
    put,
    clear,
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
    persistent: typeof globalThis.indexedDB !== "undefined" || typeof globalThis.localStorage !== "undefined",
    broadcastChannel: typeof globalThis.BroadcastChannel === "function",
    webLocks: Boolean(globalThis.navigator?.locks?.request),
  };
}
