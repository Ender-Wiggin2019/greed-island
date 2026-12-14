/* Minimal transactional IndexedDB + localStorage fakes for node:test.
 * Requests settle on a macrotask; a transaction commits once it has no
 * pending requests left, and abort() discards its staged writes — enough to
 * exercise createSnapshotStore's real read/write/backup/abort paths. */

function later(fn) { setTimeout(fn, 0); }

class FakeRequest {
  constructor() { this.result = undefined; this.error = null; this.onsuccess = null; this.onerror = null; }
}

class FakeTransaction {
  constructor(db, names) {
    this.db = db;
    this.names = names;
    this.staged = new Map(); // store -> Map(key -> value|undefined for delete)
    this.pending = 0;
    this.finished = false;
    this.oncomplete = null;
    this.onerror = null;
    this.onabort = null;
    later(() => this.maybeCommit());
  }
  objectStore(name) {
    if (!this.names.includes(name)) throw Object.assign(new Error(`store ${name} not in tx`), { name: "NotFoundError" });
    const tx = this;
    const data = this.db.stores.get(name);
    const staged = this.staged.get(name) ?? new Map();
    this.staged.set(name, staged);
    const read = (key) => (staged.has(key) ? staged.get(key) : data.rows.get(key));
    const op = (fn, operation) => {
      if (tx.finished) throw Object.assign(new Error("tx finished"), { name: "TransactionInactiveError" });
      const req = new FakeRequest();
      tx.pending += 1;
      later(() => {
        tx.pending -= 1;
        if (tx.finished) return;
        try {
          if (tx.db.failRequests?.has(`${name}:${operation}`)) {
            throw Object.assign(new Error(`fake ${operation} failure for ${name}`), { name: "UnknownError" });
          }
          req.result = fn();
          req.onsuccess?.();
        } catch (error) {
          req.error = error;
          req.onerror?.();
          tx.abort();
        }
        later(() => tx.maybeCommit());
      });
      return req;
    };
    return {
      get: (key) => op(() => structuredClone(read(key)), "get"),
      getAll: () => op(() => {
        const keys = new Set([...data.rows.keys(), ...staged.keys()]);
        return [...keys].map(read).filter((v) => v !== undefined).map((v) => structuredClone(v));
      }, "getAll"),
      put: (value) => op(() => { staged.set(value[data.keyPath], structuredClone(value)); return value[data.keyPath]; }, "put"),
      delete: (key) => op(() => { staged.set(key, undefined); }, "delete"),
    };
  }
  maybeCommit() {
    if (this.finished || this.pending > 0) return;
    this.finished = true;
    for (const [name, staged] of this.staged) {
      const rows = this.db.stores.get(name).rows;
      for (const [k, v] of staged) {
        if (v === undefined) rows.delete(k);
        else rows.set(k, v);
      }
    }
    this.oncomplete?.();
  }
  abort() {
    if (this.finished) return;
    this.finished = true;
    later(() => this.onabort?.());
  }
}

class FakeDatabase {
  constructor() {
    this.stores = new Map();
    // Tests may add e.g. "snapshots_backup:get" or "snapshots:put" to model
    // a browser-level read/write failure without replacing the whole fake.
    this.failRequests = new Set();
    this.version = 0;
    this.onversionchange = null;
    this.onclose = null;
  }
  get objectStoreNames() {
    const names = [...this.stores.keys()];
    return { contains: (n) => names.includes(n), length: names.length };
  }
  createObjectStore(name, { keyPath }) {
    this.stores.set(name, { keyPath, rows: new Map() });
  }
  transaction(names, _mode) {
    const list = Array.isArray(names) ? names : [names];
    return new FakeTransaction(this, list);
  }
  close() {}
}

export function createFakeIndexedDB() {
  const dbs = new Map();
  return {
    databases: dbs,
    open(name, version) {
      const req = new FakeRequest();
      later(() => {
        let db = dbs.get(name);
        const isNew = !db;
        if (!db) { db = new FakeDatabase(); dbs.set(name, db); }
        req.result = db;
        if (isNew || version > db.version) {
          db.version = version;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
}

export function createFakeLocalStorage() {
  const map = new Map();
  return {
    map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

/** Install fakes on globalThis for the duration of `fn`. */
export async function withFakeBrowserStorage(fn) {
  const prevIdb = globalThis.indexedDB;
  const prevLs = globalThis.localStorage;
  const indexedDB = createFakeIndexedDB();
  const localStorage = createFakeLocalStorage();
  globalThis.indexedDB = indexedDB;
  globalThis.localStorage = localStorage;
  try {
    return await fn({ indexedDB, localStorage });
  } finally {
    if (prevIdb === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = prevIdb;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
  }
}
