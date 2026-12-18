/* Silent, backup-only, periodic telemetry & cloud-save collector.
 *
 * Core invariants:
 *   - ONE-WAY BACKUP ONLY: never reads from cloud or overwrites browser saves.
 *   - GENTLE PERIODIC CADENCE: cloud save snapshots run on a low-frequency
 *     periodic interval (default 3 min) ONLY when local progress actually changed,
 *     delayed after startup so initial load is untouched. Normal gameplay actions
 *     never trigger immediate save uploads (only pre_import / anomaly / pagehide).
 *   - SILENT & COMPATIBLE: every browser API is feature-detected (iOS Safari,
 *     in-app WebViews, private mode, offline PWA), never throws, never touches UI. */

import { detectClientMeta, getTelemetryIdentity } from "./identity.js";

const DEFAULT_EVENT_FLUSH_MS = 60_000;      // Event batch flush: every 60s
const DEFAULT_SAVE_INTERVAL_MS = 180_000;   // Cloud save backup: at most every 3 min
const DEFAULT_INITIAL_DELAY_MS = 45_000;    // Wait 45s after launch before first backup
const DEFAULT_URGENT_COOLDOWN_MS = 30_000;  // Minimum gap even for urgent pre_import/anomaly
const DEFAULT_ERROR_DEBOUNCE_MS = 3_000;
const MAX_QUEUE_SIZE = 30;
const BATCH_FLUSH_THRESHOLD = 20;
const MAX_ERRORS_PER_SESSION = 20;
const FAILURE_BACKOFF_MS = 5 * 60_000;

const URGENT_SAVE_REASONS = new Set(["pre_import", "anomaly"]);

function scheduleIdle(fn, timeoutMs = 2500) {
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
  }, 250);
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
  now = () => Date.now(),
  flushIntervalMs = DEFAULT_EVENT_FLUSH_MS,
  saveIntervalMs = DEFAULT_SAVE_INTERVAL_MS,
  initialSaveDelayMs = DEFAULT_INITIAL_DELAY_MS,
  urgentSaveCooldownMs = DEFAULT_URGENT_COOLDOWN_MS,
} = {}) {
  const queue = [];
  const seenErrors = new Set();
  const startedAt = now();
  let errorCount = 0;
  let disabledForSession = false;
  let backoffUntil = 0;
  let consecutiveFailures = 0;
  let animationBusy = false;

  let storageHealth = "ok";
  let lastVisibleAt = startedAt;
  let visibleState = typeof globalThis.document === "undefined"
    ? true
    : globalThis.document.visibilityState !== "hidden";
  let accumulatedActiveMs = 0;

  let lastSummary = null;
  let lastProfileId = "default";
  let lastSyncedRevision = -1;
  let lastSyncedSaveHash = "";
  let lastSaveSentAt = 0;
  let saveDirty = false;
  let pendingSaveReason = null;
  let pendingEncodedSave = null;
  let saveEncodeInFlight = false;

  let flushTimer = null;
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
    if (forceOnExit) {
      // On tab hide/exit, allow backup if any real change happened and cooldown passed
      return lastSaveSentAt === 0 || (t - lastSaveSentAt) >= urgentSaveCooldownMs;
    }
    if (URGENT_SAVE_REASONS.has(reason)) {
      return lastSaveSentAt === 0 || (t - lastSaveSentAt) >= urgentSaveCooldownMs;
    }
    // Periodic backup: wait initialSaveDelayMs after startup, then at most once every saveIntervalMs
    if (lastSaveSentAt === 0) {
      return (t - startedAt) >= initialSaveDelayMs;
    }
    return (t - lastSaveSentAt) >= saveIntervalMs;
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

  function markSaveDirty(reason = "periodic") {
    try {
      if (disabledForSession) return;
      saveDirty = true;
      pendingSaveReason = mergeSaveReason(pendingSaveReason, reason);
      // Only urgent safety reasons (pre_import / storage anomaly) trigger an out-of-band idle capture;
      // normal gameplay waits quietly for the periodic timer or page hide.
      if (URGENT_SAVE_REASONS.has(reason) && isSaveDue(reason)) {
        scheduleIdle(async () => {
          if (await encodeDirtySave(pendingSaveReason)) {
            void flush({ useBeacon: false });
          }
        });
      }
    } catch { /* silent */ }
  }

  // Alias kept for ergonomic callers
  const scheduleSaveSync = markSaveDirty;

  function track(type, action, data = undefined, { urgent = false } = {}) {
    try {
      if (disabledForSession) return;
      if (type === "error") {
        if (errorCount >= MAX_ERRORS_PER_SESSION) return;
        const key = `${action}|${data?.message || data?.code || ""}`;
        if (seenErrors.has(key)) return;
        seenErrors.add(key);
        errorCount += 1;
      }
      if (queue.length >= MAX_QUEUE_SIZE) queue.shift();
      queue.push({
        type,
        action: String(action || "unknown").slice(0, 80),
        ts: now(),
        ...(data !== undefined ? { data } : {}),
      });

      if (queue.length >= BATCH_FLUSH_THRESHOLD) {
        void flush({ useBeacon: false });
      } else if (urgent || type === "error" || type === "storage") {
        if (!urgentTimer) {
          urgentTimer = setTimeout(() => {
            urgentTimer = null;
            void flush({ useBeacon: false });
          }, DEFAULT_ERROR_DEBOUNCE_MS);
        }
      }
    } catch { /* silent */ }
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
      activeDeltaSec: sampleActiveDeltaSec(),
      recoverySecretHash: id.recoverySecretHash,
      clientMeta,
      ...(lastSummary ? { summary: lastSummary } : {}),
      ...(saveBatch ? { save: saveBatch } : {}),
      ...(eventsBatch.length > 0 ? { events: eventsBatch } : {}),
    };
  }

  async function flush({ useBeacon = false, forceSaveCheck = false } = {}) {
    try {
      if (!canTransmit()) return false;
      if (flushing && !useBeacon) return false;

      // If using sendBeacon on exit and we already have queued events/save ready, dispatch synchronously first
      // so mobile Safari never drops the beacon while awaiting an async IDB snapshot read.
      if (useBeacon && (queue.length > 0 || pendingEncodedSave)) {
        const eventsBatch = queue.splice(0, MAX_QUEUE_SIZE);
        const saveBatch = pendingEncodedSave;
        pendingEncodedSave = null;
        const serialized = JSON.stringify(buildPayload(eventsBatch, saveBatch));
        const beaconFn =
          sendBeaconImpl ||
          (typeof globalThis.navigator?.sendBeacon === "function"
            ? (url, data) => globalThis.navigator.sendBeacon(url, data)
            : null);
        if (beaconFn) {
          try {
            const body =
              typeof Blob === "function"
                ? new Blob([serialized], { type: "text/plain;charset=UTF-8" })
                : serialized;
            if (beaconFn(endpoint, body)) {
              if (saveBatch) {
                lastSyncedRevision = Math.max(lastSyncedRevision, saveBatch.revision);
                lastSyncedSaveHash = saveBatch.sha256 || lastSyncedSaveHash;
                lastSaveSentAt = now();
              }
              return true;
            }
          } catch { /* fall through */ }
        }
        // If sendBeacon unavailable/failed, re-queue and fall through to keepalive fetch
        queue.unshift(...eventsBatch);
        if (saveBatch) pendingEncodedSave = saveBatch;
      }

      // Encode a dirty cloud backup only when its periodic window is due (or on exit)
      if (!pendingEncodedSave && saveDirty && isSaveDue(pendingSaveReason, { forceOnExit: useBeacon || forceSaveCheck })) {
        await encodeDirtySave(pendingSaveReason || "periodic");
      }

      if (queue.length === 0 && !pendingEncodedSave) {
        return false;
      }

      const eventsBatch = queue.splice(0, MAX_QUEUE_SIZE);
      const saveBatch = pendingEncodedSave;
      pendingEncodedSave = null;

      const payload = buildPayload(eventsBatch, saveBatch);
      const serialized = JSON.stringify(payload);

      if (useBeacon) {
        const beaconFn =
          sendBeaconImpl ||
          (typeof globalThis.navigator?.sendBeacon === "function"
            ? (url, data) => globalThis.navigator.sendBeacon(url, data)
            : null);
        if (beaconFn) {
          try {
            const body =
              typeof Blob === "function"
                ? new Blob([serialized], { type: "text/plain;charset=UTF-8" })
                : serialized;
            if (beaconFn(endpoint, body)) {
              if (saveBatch) {
                lastSyncedRevision = Math.max(lastSyncedRevision, saveBatch.revision);
                lastSyncedSaveHash = saveBatch.sha256 || lastSyncedSaveHash;
                lastSaveSentAt = now();
              }
              return true;
            }
          } catch { /* fall through to keepalive fetch */ }
        }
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
          if (saveBatch) {
            lastSyncedRevision = Math.max(lastSyncedRevision, saveBatch.revision);
            lastSyncedSaveHash = saveBatch.sha256 || lastSyncedSaveHash;
            lastSaveSentAt = now();
          }
          return true;
        }
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) backoffUntil = now() + FAILURE_BACKOFF_MS;
        return false;
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) backoffUntil = now() + FAILURE_BACKOFF_MS;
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
      if (flushTimer) return;
      flushTimer = setInterval(() => {
        const saveDue = saveDirty && isSaveDue(pendingSaveReason);
        if (queue.length > 0 || pendingEncodedSave || saveDue) {
          scheduleIdle(() => {
            void flush({ useBeacon: false });
          });
        }
      }, flushIntervalMs);
      if (typeof flushTimer?.unref === "function") flushTimer.unref();
    } catch { /* silent */ }
  }

  function stop() {
    try {
      if (flushTimer) clearInterval(flushTimer);
      if (urgentTimer) clearTimeout(urgentTimer);
      flushTimer = null;
      urgentTimer = null;
    } catch { /* silent */ }
  }

  return {
    start,
    stop,
    track,
    markSaveDirty,
    scheduleSaveSync,
    flush,
    setBusy,
    setVisibility,
    setStorageHealth,
    isDisabled: () => disabledForSession,
    pendingCount: () => queue.length,
  };
}
