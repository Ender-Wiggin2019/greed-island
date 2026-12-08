/* Memory card save slots (shared by both editions).
 *
 * Like a console memory card: one "auto" block the game refreshes on its own
 * (after pack openings and before any overwrite), plus three manual blocks
 * the player writes, reads, writes out to a file, or erases.
 *
 * Each block stores a sealed v2 archive (encrypted + authenticated, see
 * save-archive.js), so blocks cannot be hand-edited. The plaintext summary
 * beside it is only for the slot list; loading always re-verifies the seal.
 *
 * Blocks live in their own IndexedDB database, one per edition, so the first
 * edition and the Book! edition never see each other's blocks. The main save
 * database is shared by both editions and must never change version.
 *
 * Each edition creates one instance with its own database name and its own
 * archive parser (archive formats are edition-specific).
 */

export const AUTO_SLOT_ID = "auto";
export const MANUAL_SLOT_IDS = Object.freeze(["1", "2", "3"]);
export const SLOT_IDS = Object.freeze([AUTO_SLOT_ID, ...MANUAL_SLOT_IDS]);
const DB_VERSION = 1;
const STORE = "slots";
const AUTO_SLOT_MIN_INTERVAL_MS = 3 * 60 * 1000;

export function createMemorySlots({ dbName, parseSaveArchive }) {
  if (!dbName || typeof parseSaveArchive !== "function") {
    throw new TypeError("createMemorySlots needs a dbName and a parseSaveArchive function");
  }
  const DB_NAME = dbName;
  const memorySlots = new Map();
  let dbPromise = null;

  function openSlotDb() {
    if (typeof globalThis.indexedDB === "undefined") return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    const promise = new Promise((resolve) => {
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => done(null), 4000);
      let request;
      try {
        request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        done(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          try { db.close(); } catch { /* ignore */ }
          dbPromise = null;
        };
        done(db);
      };
      request.onerror = () => done(null);
      request.onblocked = () => done(null);
    }).then((db) => {
      if (!db && dbPromise === promise) dbPromise = null;
      return db;
    });
    dbPromise = promise;
    return promise;
  }

  function req(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
    });
  }

  async function getAllRecords() {
    const db = await openSlotDb();
    if (!db) return [...memorySlots.values()];
    try {
      const tx = db.transaction(STORE, "readonly");
      return (await req(tx.objectStore(STORE).getAll())) ?? [];
    } catch {
      return [...memorySlots.values()];
    }
  }

  async function putRecord(record) {
    memorySlots.set(record.id, record);
    const db = await openSlotDb();
    if (!db) return { persisted: false };
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(record);
      await txDone(tx);
      return { persisted: true };
    } catch {
      return { persisted: false };
    }
  }

  async function deleteRecord(id) {
    memorySlots.delete(id);
    const db = await openSlotDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      await txDone(tx);
    } catch {
      /* best effort */
    }
  }

  function slotView(id, record) {
    if (!record) return { id, empty: true };
    return {
      id,
      empty: false,
      savedAt: Number(record.savedAt) || 0,
      sourceMode: record.sourceMode === "server" ? "server" : "local",
      summary: record.summary ?? null,
      note: typeof record.note === "string" ? record.note : "",
      exportedAt: Number(record.exportedAt) || 0,
    };
  }

  /** All four blocks in display order (auto first), empty ones included. */
  async function listSlots() {
    const records = await getAllRecords();
    const byId = new Map(records.filter((r) => r && SLOT_IDS.includes(r.id)).map((r) => [r.id, r]));
    return SLOT_IDS.map((id) => slotView(id, byId.get(id)));
  }

  function assertSlotId(id) {
    if (!SLOT_IDS.includes(String(id))) throw new TypeError(`Unknown memory card slot: ${id}`);
    return String(id);
  }

  /** Write a sealed archive into a block. `archive` is the object from
   *  createSaveArchiveFrom*(); it is verified before it is stored. */
  async function writeSlot(id, archive, { note = "", now = Date.now(), parsed: preParsed = null } = {}) {
    const slotId = assertSlotId(id);
    const parsed = preParsed ?? parseSaveArchive(archive);
    const record = {
      id: slotId,
      savedAt: now,
      sourceMode: parsed.sourceMode,
      summary: parsed.summary,
      note: String(note || "").slice(0, 40),
      exportedAt: 0,
      archive,
    };
    const result = await putRecord(record);
    return { ...slotView(slotId, record), persisted: result.persisted };
  }

  /** Refresh the auto block, at most once per few minutes unless `force`.
   *
   * Collections only grow in normal play, so a save with FEWER cards than the
   * auto block is a regression (a lost / blank save, or an older card being
   * loaded). The auto block then keeps the richer copy: it is exactly the
   * backup such a player needs. Pass `allowRegression` to override. */
  async function writeAutoSlot(archive, { force = false, allowRegression = false, note = "自动存档", now = Date.now() } = {}) {
    const current = (await getAllRecords()).find((r) => r?.id === AUTO_SLOT_ID);
    if (current && !force && now - (Number(current.savedAt) || 0) < AUTO_SLOT_MIN_INTERVAL_MS) {
      return { skipped: true, reason: "throttled", ...slotView(AUTO_SLOT_ID, current) };
    }
    const parsed = parseSaveArchive(archive);
    if (current && !allowRegression) {
      const kept = current.summary ?? {};
      if (Number(parsed.summary?.totalCopies ?? 0) < Number(kept.totalCopies ?? 0)) {
        return { skipped: true, reason: "regression", ...slotView(AUTO_SLOT_ID, current) };
      }
    }
    return writeSlot(AUTO_SLOT_ID, archive, { note, now, parsed });
  }

  /** Cheap check so callers can skip building an archive while the auto block is fresh. */
  async function autoSlotDue(now = Date.now()) {
    const current = (await getAllRecords()).find((r) => r?.id === AUTO_SLOT_ID);
    return !current || now - (Number(current.savedAt) || 0) >= AUTO_SLOT_MIN_INTERVAL_MS;
  }

  /** Returns the verified archive object stored in a block. */
  async function readSlotArchive(id) {
    const slotId = assertSlotId(id);
    const record = (await getAllRecords()).find((r) => r?.id === slotId);
    if (!record?.archive) return null;
    parseSaveArchive(record.archive); // throws on tamper
    return record.archive;
  }

  async function deleteSlot(id) {
    await deleteRecord(assertSlotId(id));
  }

  /** Remember that a block was written out to a device file. */
  async function markSlotExported(id, now = Date.now()) {
    const slotId = assertSlotId(id);
    const record = (await getAllRecords()).find((r) => r?.id === slotId);
    if (!record) return null;
    const next = { ...record, exportedAt: now };
    await putRecord(next);
    return slotView(slotId, next);
  }

  /** Manual blocks saved strictly before `savedAt` (candidates to erase once a
   *  newer save has been written out to the device). */
  async function slotsOlderThan(savedAt, { includeAuto = false } = {}) {
    return (await listSlots()).filter(
      (s) => !s.empty && s.savedAt < savedAt && (includeAuto || s.id !== AUTO_SLOT_ID),
    );
  }

  async function deleteSlots(ids) {
    for (const id of ids) await deleteSlot(id);
  }

  /** First empty manual block, or null when all three are used. */
  async function firstEmptyManualSlot() {
    const slots = await listSlots();
    return slots.find((s) => s.empty && s.id !== AUTO_SLOT_ID)?.id ?? null;
  }

  /** Test-only: forget the cached connection and in-memory blocks. */
  function __resetSlotsForTests() {
    dbPromise = null;
    memorySlots.clear();
  }

  return Object.freeze({
    dbName: DB_NAME,
    listSlots,
    writeSlot,
    writeAutoSlot,
    autoSlotDue,
    readSlotArchive,
    deleteSlot,
    markSlotExported,
    slotsOlderThan,
    deleteSlots,
    firstEmptyManualSlot,
    __resetSlotsForTests,
  });
}
