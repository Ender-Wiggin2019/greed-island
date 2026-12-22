/* Silent, backup-only, pessimistic cold-storage collector.
 *
 * Core invariants:
 *   - ONE-WAY COLD BACKUP ONLY: never reads from cloud or overwrites browser saves.
 *   - CROSS-RELOAD PERSISTENT COOLDOWN (stored in localStorage `gi:t:sync:v1`):
 *       * Cold backup interval: 30 minutes (persists across reloads & PWA restarts).
 *       * Tab hide / exit cooldown: 15 minutes (stops mobile app-switching spam).
 *       * First-ever warm-up: 5 minutes after launch (or exit after >= 2 min with real play);
 *         bounce visitors produce ZERO requests and ZERO D1 writes.
 *       * No separate event heartbeat: pack/harvest counters aggregate in memory and
 *         piggyback exclusively on the 30-minute cold backup.
 *       * Runtime errors & storage anomalies are deduplicated per UTC day across reloads.
 *   - SILENT & COMPATIBLE: feature-detected APIs, never throws, zero UI impact. */

import { detectClientMeta, getTelemetryIdentity } from "./identity.js";

const SYNC_STATE_KEY = "gi:t:sync:v1";

const DEFAULT_CHECK_INTERVAL_MS = 5 * 60_000;   // Lightweight local check every 5 min (no network unless due)
const DEFAULT_SAVE_INTERVAL_MS = 30 * 60_000;   // Cold cloud backup: at most every 30 min across reloads
const DEFAULT_EXIT_COOLDOWN_MS = 15 * 60_000;   // Exit / tab-hide backup: at most every 15 min across reloads
const DEFAULT_INITIAL_DELAY_MS = 5 * 60_000;    // First backup waits 5 min after launch
const DEFAULT_EXIT_MIN_DWELL_MS = 2 * 60_000;   // Exit backup requires >= 2 min dwell or >= 3 user actions
const DEFAULT_URGENT_COOLDOWN_MS = 2 * 60_000;  // Even pre_import/anomaly respects 2 min cooldown
const DEFAULT_ERROR_DEBOUNCE_MS = 10_000;
const MAX_QUEUE_SIZE = 16;
const MAX_ERRORS_PER_DAY = 8;
const FAILURE_BACKOFF_MS = 10 * 60_000;

const URGENT_SAVE_REASONS = new Set(["pre_import", "anomaly"]);

function utcDay(ms) {
  try {
    return new Date(ms).toISOString().slice(0, 10);
  } catch {
    return "1970-01-01";
  }
}

function scheduleIdle(fn, timeoutMs = 3000) {
  try {
    if (typeof globalThis.requestIdleCallback === "function") {
      globalThis.requestIdleCallback(() => {
        try { fn(); } catch { /* silent */ }
      }, { timeout: timeoutMs });
      return;
    }
  } catch { /* Safari / WebView fallback */ }
  setTimeout(() => {
    try { fn(); } catch { /* silent */ }
  }, 300);
}

function createDefaultStorage() {
  return {
    get(key) {
      try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
    },
    set(key, val) {
      try { globalThis.localStorage?.setItem(key, val); } catch { /* private mode */ }
    },
  };
}

export function createTelemetryCollector({
  endpoint = "/api/t/beacon",
  edition = "v2",
  appVersion = "dev",
  getIdentity = getTelemetryIdentity,
  getClientMeta = detectClientMeta,
  captureSnapshot = null,
  sendBeaconImpl = null,
  fetchImpl = null,
  storage = null,
  now = () => Date.now(),
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  saveIntervalMs = DEFAULT_SAVE_INTERVAL_MS,
  exitCooldownMs = DEFAULT_EXIT_COOLDOWN_MS,
  initialSaveDelayMs = DEFAULT_INITIAL_DELAY_MS,
  exitMinDwellMs = DEFAULT_EXIT_MIN_DWELL_MS,
  urgentSaveCooldownMs = DEFAULT_URGENT_COOLDOWN_MS,
} = {}) {
  const kv = storage || createDefaultStorage();
  const startedAt = now();
  const queue = [];

  // Load persistent cross-reload cooldown & daily error dedup state
  let persisted = { at: 0, rev: -1, hash: "", errDay: utcDay(startedAt), errKeys: [] };
  try {
    const raw = kv.get(SYNC_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const today = utcDay(startedAt);
        persisted = {
          at: Number.isFinite(Number(parsed.at)) ? Number(parsed.at) : 0,
          rev: Number.isSafeInteger(Number(parsed.rev)) ? Number(parsed.rev) : -1,
          hash: typeof parsed.hash === "string" ? parsed.hash : "",
          errDay: today,
          errKeys: parsed.errDay === today && Array.isArray(parsed.errKeys)
            ? parsed.errKeys.slice(0, MAX_ERRORS_PER_DAY)
            : [],
        };
      }
    }
  } catch { /* ignore corrupt ls */ }

  function persistState() {
    try {
      kv.set(SYNC_STATE_KEY, JSON.stringify(persisted));
    } catch { /* silent */ }
  }

  const seenErrors = new Set(persisted.errKeys);
  let disabledForSession = false;
  let backoffUntil = 0;
  let consecutiveFailures = 0;
  let animationBusy = false;
  let sessionStartSent = false;
  let userActionCount = 0;

  let packAgg = null;
  let harvestAgg = null;

  let storageHealth = "ok";
  let lastVisibleAt = startedAt;
  let visibleState = typeof globalThis.document === "undefined"
    ? true
    : globalThis.document.visibilityState !== "hidden";
  let accumulatedActiveMs = 0;

  let lastSummary = null;
  let lastProfileId = "default";
  let lastSyncedRevision = persisted.rev;
  let lastSyncedSaveHash = persisted.hash;
  let lastSaveSentAt = persisted.at;
  let saveDirty = false;
  let pendingSaveReason = null;
  let pendingEncodedSave = null;
  let saveEncodeInFlight = false;

  let checkTimer = null;
  let urgentTimer = null;
  let flushing = false;

  function canTransmit() {
    if (disabledForSession) return false;
    if (now() < backoffUntil) return false;
    try {
      if (typeof globalThis.navigator !== "undefined" && globalThis.navigator.onLine === false) {
        return false;
      }
    } catch { /* ignore */ }
    return true;
  }

  function sampleActiveDeltaSec() {
    const t = now();
    if (visibleState) {
      accumulatedActiveMs += Math.max(0, Math.min(600_000, t - lastVisibleAt));
      lastVisibleAt = t;
    }
    const sec = Math.min(600, Math.floor(accumulatedActiveMs / 1000));
    accumulatedActiveMs -= sec * 1000;
    return sec;
  }

  function setVisibility(isVisible) {
    const t = now();
    if (visibleState && !isVisible) {
      accumulatedActiveMs += Math.max(0, Math.min(600_000, t - lastVisibleAt));
    }
    visibleState = Boolean(isVisible);
    lastVisibleAt = t;
  }

  function setStorageHealth(health) {
    if (typeof health === "string" && health) storageHealth = health;
  }

  function setBusy(busy) {
    animationBusy = Boolean(busy);
  }

  function mergeSaveReason(current, incoming) {
    if (!current) return incoming;
    const priority = { pre_import: 5, anomaly: 4, milestone: 3, initial: 2, periodic: 1 };
    return (priority[incoming] || 0) >= (priority[current] || 0) ? incoming : current;
  }

  function isSaveDue(reason, { forceOnExit = false } = {}) {
    if (!saveDirty && !pendingEncodedSave) return false;
    const t = now();
    const sinceLastSync = lastSaveSentAt > 0 ? t - lastSaveSentAt : Infinity;

    if (URGENT_SAVE_REASONS.has(reason)) {
      return sinceLastSync >= urgentSaveCooldownMs;
    }
    if (forceOnExit) {
      // Never sync bounce exits; also enforce cross-reload 15-min exit cooldown
      const stayedEnough = userActionCount >= 3 || (t - startedAt) >= exitMinDwellMs;
      if (!stayedEnough) return false;
      return sinceLastSync >= exitCooldownMs;
    }
    // Periodic cold backup: wait initialSaveDelayMs on first-ever sync, then >= 30 min across reloads
    if (lastSaveSentAt === 0) {
      return (t - startedAt) >= initialSaveDelayMs;
    }
    return sinceLastSync >= saveIntervalMs;
  }

  async function encodeDirtySave(reasonAtRun) {
    if (!captureSnapshot || disabledForSession || animationBusy || saveEncodeInFlight) return false;
    if (pendingEncodedSave) return true;
    saveEncodeInFlight = true;
    try {
      const snap = await captureSnapshot();
      if (!snap || !snap.summary) {
        saveDirty = false;
        pendingSaveReason = null;
        return false;
      }
      lastProfileId = snap.profileId || lastProfileId;
      lastSummary = snap.summary;
      const rev = Number(snap.revision) || 0;
      const hash = String(snap.sha256 || "");
      const hasRealProgress =
        (snap.summary.uniqueCards || 0) > 0 ||
        (snap.summary.totalOpenings || 0) > 0 ||
        (snap.summary.coins || 0) > 0 ||
        Boolean(snap.summary.passName);

      if (hasRealProgress && snap.memoryCode && (rev > lastSyncedRevision || hash !== lastSyncedSaveHash)) {
        pendingEncodedSave = {
          format: snap.format || "gi2",
          revision: rev,
          code: snap.memoryCode,
          sha256: hash || undefined,
          snapshotReason: reasonAtRun || "periodic",
          meta: snap.meta || undefined,
        };
        saveDirty = false;
        pendingSaveReason = null;
        return true;
      }
      saveDirty = false;
      pendingSaveReason = null;
      return false;
    } catch {
      saveDirty = false;
      pendingSaveReason = null;
      return false;
    } finally {
      saveEncodeInFlight = false;
    }
  }

  function markSaveDirty(reason = "periodic", { userAction = true } = {}) {
    try {
      if (disabledForSession) return;
      if (userAction) userActionCount += 1;
      saveDirty = true;
      pendingSaveReason = mergeSaveReason(pendingSaveReason, reason);
      if (URGENT_SAVE_REASONS.has(reason) && isSaveDue(reason)) {
        scheduleIdle(async () => {
          if (await encodeDirtySave(pendingSaveReason)) {
            void flush({ useBeacon: false, allowNonSave: true });
          }
        });
      }
    } catch { /* silent */ }
  }

  const scheduleSaveSync = markSaveDirty;

  // The aggregates only ever grow by adding another one, so new activity and a batch that
  // failed to upload go through the same path.
  function addPacks(batch) {
    if (!packAgg) {
      packAgg = { count: 0, freeCount: 0, coinsSpent: 0, altHits: 0, stereoHits: 0, byPack: Object.create(null) };
    }
    for (const key of ["count", "freeCount", "coinsSpent", "altHits", "stereoHits"]) packAgg[key] += batch[key];
    for (const [id, added] of Object.entries(batch.byPack)) {
      const entry = packAgg.byPack[id] || { total: 0, free: 0, coins: 0, altHits: 0, stereoHits: 0 };
      for (const key of Object.keys(entry)) entry[key] += added[key];
      packAgg.byPack[id] = entry;
    }
  }

  function addHarvests({ count, totalCoins, maxHarvest }) {
    if (!harvestAgg) harvestAgg = { count: 0, totalCoins: 0, maxHarvest: 0 };
    harvestAgg.count += count;
    harvestAgg.totalCoins += totalCoins;
    harvestAgg.maxHarvest = Math.max(harvestAgg.maxHarvest, maxHarvest);
  }

  function trackPack({ packId = "unknown", cost = 0, freeUsed = false, altCount = 0, stereoCount = 0 } = {}) {
    try {
      if (disabledForSession) return;
      userActionCount += 1;
      const id = String(packId || "unknown").slice(0, 32);
      const coins = Math.max(0, Math.floor(Number(cost) || 0));
      const free = freeUsed ? 1 : 0;
      const altHits = Math.max(0, Math.floor(Number(altCount) || 0));
      const stereoHits = Math.max(0, Math.floor(Number(stereoCount) || 0));
      addPacks({
        count: 1, freeCount: free, coinsSpent: coins, altHits, stereoHits,
        byPack: { [id]: { total: 1, free, coins, altHits, stereoHits } },
      });
    } catch { /* silent */ }
  }

  function trackHarvest(harvestTotal = 0) {
    try {
      if (disabledForSession) return;
      userActionCount += 1;
      const gained = Math.max(0, Math.floor(Number(harvestTotal) || 0));
      addHarvests({ count: 1, totalCoins: gained, maxHarvest: gained });
    } catch { /* silent */ }
  }

  function track(type, action, data = undefined, { urgent = false } = {}) {
    try {
      if (disabledForSession) return;
      if (type === "error") {
        const today = utcDay(now());
        if (persisted.errDay !== today) {
          persisted.errDay = today;
          persisted.errKeys = [];
          seenErrors.clear();
        }
        if (seenErrors.size >= MAX_ERRORS_PER_DAY) return;
        const key = `${action}|${data?.message || data?.code || ""}`.slice(0, 120);
        if (seenErrors.has(key)) return;
        seenErrors.add(key);
        persisted.errKeys = [...seenErrors].slice(0, MAX_ERRORS_PER_DAY);
        persistState();
      }
      if (queue.length >= MAX_QUEUE_SIZE) queue.shift();
      queue.push({
        type,
        action: String(action || "unknown").slice(0, 80),
        ts: now(),
        ...(data !== undefined ? { data } : {}),
      });

      if (urgent || type === "error" || type === "storage") {
        if (!urgentTimer) {
          urgentTimer = setTimeout(() => {
            urgentTimer = null;
            void flush({ useBeacon: false, allowNonSave: true });
          }, DEFAULT_ERROR_DEBOUNCE_MS);
        }
      }
    } catch { /* silent */ }
  }

  function hasUrgentEvents() {
    return queue.some((e) => e.type === "error" || e.type === "storage");
  }

  function drainEventsBatch() {
    const out = queue.splice(0, MAX_QUEUE_SIZE);
    const t = now();
    if (packAgg) {
      out.push({ type: "pack", action: "pack_batch", ts: t, data: packAgg });
      packAgg = null;
    }
    if (harvestAgg) {
      out.push({ type: "book", action: "harvest_batch", ts: t, data: harvestAgg });
      harvestAgg = null;
    }
    return out;
  }

  /** Puts events that never reached the server back, so the next upload carries them. */
  function restoreEvents(eventsBatch) {
    const plain = [];
    for (const event of eventsBatch) {
      if (event.action === "pack_batch") addPacks(event.data);
      else if (event.action === "harvest_batch") addHarvests(event.data);
      else plain.push(event);
    }
    queue.unshift(...plain);
    if (queue.length > MAX_QUEUE_SIZE) queue.splice(0, queue.length - MAX_QUEUE_SIZE);
  }

  /** Storing the same save twice is harmless, so every upload that may have failed repeats it. */
  function restoreSave(saveBatch) {
    if (!saveBatch) return;
    if (saveBatch.snapshotReason === "pre_import") {
      // The browser has moved on to the imported save, so this copy cannot be captured again.
      pendingEncodedSave = pendingEncodedSave || saveBatch;
      return;
    }
    saveDirty = true;
    pendingSaveReason = mergeSaveReason(pendingSaveReason, saveBatch.snapshotReason);
  }

  function noteFailure() {
    consecutiveFailures += 1;
    if (consecutiveFailures >= 3) backoffUntil = now() + FAILURE_BACKOFF_MS;
  }

  function hasPendingEvents() {
    return queue.length > 0 || packAgg !== null || harvestAgg !== null;
  }

  function recordSyncCommitted(saveBatch) {
    sessionStartSent = true;
    const t = now();
    if (saveBatch) {
      lastSyncedRevision = Math.max(lastSyncedRevision, saveBatch.revision);
      lastSyncedSaveHash = saveBatch.sha256 || lastSyncedSaveHash;
      lastSaveSentAt = t;
      persisted.at = lastSaveSentAt;
      persisted.rev = lastSyncedRevision;
      persisted.hash = lastSyncedSaveHash;
      persistState();
    }
  }

  function buildPayload(eventsBatch, saveBatch) {
    const id = getIdentity();
    const clientMeta = getClientMeta({ storageHealth });
    return {
      v: 1,
      deviceId: id.deviceId,
      profileId: lastProfileId || "default",
      edition,
      sessionId: id.sessionId,
      appVersion,
      sessionStart: !sessionStartSent,
      activeDeltaSec: sampleActiveDeltaSec(),
      recoverySecretHash: id.recoverySecretHash,
      clientMeta,
      ...(lastSummary ? { summary: lastSummary } : {}),
      ...(saveBatch ? { save: saveBatch } : {}),
      ...(eventsBatch.length > 0 ? { events: eventsBatch } : {}),
    };
  }

  function sendViaBeacon(serialized) {
    const beaconFn =
      sendBeaconImpl ||
      (typeof globalThis.navigator?.sendBeacon === "function"
        ? (url, data) => globalThis.navigator.sendBeacon(url, data)
        : null);
    if (!beaconFn) return false;
    try {
      const body =
        typeof Blob === "function"
          ? new Blob([serialized], { type: "text/plain;charset=UTF-8" })
          : serialized;
      return Boolean(beaconFn(endpoint, body));
    } catch {
      return false;
    }
  }

  async function flush({ useBeacon = false, allowNonSave = false } = {}) {
    try {
      if (!canTransmit()) return false;
      if (flushing && !useBeacon) return false;

      const saveDue = isSaveDue(pendingSaveReason, { forceOnExit: useBeacon });
      const urgentReady = allowNonSave || hasUrgentEvents();

      // Cold-backup rule: normal events NEVER trigger an isolated network request;
      // they ride piggyback only when a cold backup is due (or an urgent error/storage alert fires).
      if (!saveDue && !pendingEncodedSave && !urgentReady) {
        return false;
      }

      if (useBeacon && (pendingEncodedSave || (urgentReady && hasPendingEvents()))) {
        const eventsBatch = drainEventsBatch();
        const saveBatch = pendingEncodedSave;
        pendingEncodedSave = null;
        const payload = buildPayload(eventsBatch, saveBatch);
        if (sendViaBeacon(JSON.stringify(payload))) {
          recordSyncCommitted(saveBatch);
          return true;
        }
        restoreEvents(eventsBatch);
        if (saveBatch) pendingEncodedSave = saveBatch;
      }

      if (!pendingEncodedSave && saveDue) {
        await encodeDirtySave(pendingSaveReason || "periodic");
      }

      if (!pendingEncodedSave && !(urgentReady && hasPendingEvents())) {
        return false;
      }

      const eventsBatch = drainEventsBatch();
      const saveBatch = pendingEncodedSave;
      pendingEncodedSave = null;

      const payload = buildPayload(eventsBatch, saveBatch);
      const serialized = JSON.stringify(payload);

      if (useBeacon && sendViaBeacon(serialized)) {
        recordSyncCommitted(saveBatch);
        return true;
      }

      const fetcher = fetchImpl || globalThis.fetch;
      if (typeof fetcher !== "function") return false;

      flushing = true;
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => { try { controller.abort(); } catch {} }, 4000) : null;
      try {
        const init = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: serialized,
          credentials: "same-origin",
        };
        if (controller?.signal) init.signal = controller.signal;
        try { init.keepalive = true; } catch { /* ignore */ }

        const res = await fetcher(endpoint, init);
        if (res.status === 403 || res.status === 404) {
          disabledForSession = true;
          return false;
        }
        if (res.ok || res.status === 204) {
          consecutiveFailures = 0;
          recordSyncCommitted(saveBatch);
          return true;
        }
        noteFailure();
        // Other 4xx answers mean the server refuses this payload; sending it again would not help.
        if (res.status >= 500 || res.status === 429) {
          restoreEvents(eventsBatch);
          restoreSave(saveBatch);
        }
        return false;
      } catch (error) {
        noteFailure();
        // After our own timeout the server may still have stored the batch, and counts would add up twice.
        if (error?.name !== "AbortError") restoreEvents(eventsBatch);
        restoreSave(saveBatch);
        return false;
      } finally {
        if (timer) clearTimeout(timer);
        flushing = false;
      }
    } catch {
      flushing = false;
      return false;
    }
  }

  function start() {
    try {
      if (checkTimer) return;
      checkTimer = setInterval(() => {
        if (isSaveDue(pendingSaveReason) || hasUrgentEvents()) {
          scheduleIdle(() => {
            void flush({ useBeacon: false });
          });
        }
      }, checkIntervalMs);
      if (typeof checkTimer?.unref === "function") checkTimer.unref();
    } catch { /* silent */ }
  }

  function stop() {
    try {
      if (checkTimer) clearInterval(checkTimer);
      if (urgentTimer) clearTimeout(urgentTimer);
      checkTimer = null;
      urgentTimer = null;
    } catch { /* silent */ }
  }

  return {
    start,
    stop,
    track,
    trackPack,
    trackHarvest,
    markSaveDirty,
    scheduleSaveSync,
    flush,
    setBusy,
    setVisibility,
    setStorageHealth,
    isDisabled: () => disabledForSession,
    pendingCount: () => queue.length + (packAgg ? 1 : 0) + (harvestAgg ? 1 : 0),
  };
}
