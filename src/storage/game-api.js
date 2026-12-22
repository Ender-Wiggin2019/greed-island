import { getPersistenceStatus, requestPersistentStorage, storageCapability } from "./index.js";
import {
  configureGame,
  getConfig,
  getGameMode,
  getServerUrl,
  getStorageScope,
  normalizeServerUrl,
  setGameMode,
  setServerUrl,
  subscribeConfig,
} from "./config.js";
import { GameApiError, errorForResponse, ERROR_MESSAGES } from "./errors.js";
import { observeGameApiCall, observeSaveLifecycle } from "../telemetry/index.js";

let localApiOverride = null;
const mutationListeners = new Set();

export function setLocalApiInstance(instance) {
  localApiOverride = instance || null;
}

export function subscribeGameMutations(listener) {
  if (typeof listener !== "function") return () => {};
  mutationListeners.add(listener);
  return () => mutationListeners.delete(listener);
}

function notifyGameMutation(route, method, result) {
  if (method === "GET" || method === "HEAD") return;
  for (const fn of mutationListeners) {
    try {
      fn({ route, method, result });
    } catch {
      /* silent */
    }
  }
}

async function resolveLocalApiInstance() {
  if (localApiOverride) return localApiOverride;
  const { bundledLocalApi } = await import("./local-game-api.js");
  return bundledLocalApi;
}

async function localApi(path, options) {
  const instance = await resolveLocalApiInstance();
  return instance(path, options);
}

function requestKey() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function apiPath(path) {
  return String(path ?? "").replace(/^\/+/, "");
}

function serverRequestUrl(path, serverUrl) {
  const suffix = apiPath(path);
  if (!serverUrl) return `/api/${suffix}`;
  const base = normalizeServerUrl(serverUrl);
  return `${base}/api/${suffix}`;
}

async function serverApi(path, options = {}) {
  let serverUrl;
  try {
    serverUrl = getServerUrl();
    if (serverUrl) serverUrl = normalizeServerUrl(serverUrl);
  } catch (error) {
    throw new GameApiError("服务器地址必须使用 http:// 或 https://。", { code: "INVALID_SERVER_URL", cause: error });
  }
  const method = String(options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers ?? {});
  const request = { method, credentials: "include", headers, signal: options.signal };
  if (method !== "GET" && method !== "HEAD") {
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    request.body = typeof options.body === "string" ? options.body : JSON.stringify(options.body ?? {});
  }
  let response;
  try {
    response = await fetch(serverRequestUrl(path, serverUrl), request);
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new GameApiError(ERROR_MESSAGES.OFFLINE, { code: "OFFLINE", offline: true, cause: error });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw errorForResponse(data, response.status);
  return data;
}

export async function gameApi(path, options = {}) {
  const isLocal = getGameMode() === "local";
  const method = String(options?.method ?? "GET").toUpperCase();
  try {
    const result = await (isLocal ? localApi(path, options) : serverApi(path, options));
    if (isLocal) {
      observeGameApiCall(path, options, { ok: true, result });
      notifyGameMutation(apiPath(path), method, result);
    }
    return result;
  } catch (error) {
    if (isLocal) observeGameApiCall(path, options, { ok: false, error });
    throw error;
  }
}

export async function exportLocalMemoryCard() {
  const instance = await resolveLocalApiInstance();
  const res = await instance.exportMemoryCard();
  observeSaveLifecycle("memory_card/export", { uniqueCards: res?.summary?.uniqueCards ?? null }, { snapshotReason: "periodic" });
  return res;
}

export async function importLocalMemoryCard(rawPayload, options) {
  const instance = await resolveLocalApiInstance();
  observeSaveLifecycle("memory_card/pre_import", {}, { snapshotReason: "pre_import" });
  const res = await instance.importMemoryCard(rawPayload, options);
  observeSaveLifecycle("memory_card/import", {
    kind: res?.kind ?? null,
    uniqueCards: res?.summary?.uniqueCards ?? null,
  }, { snapshotReason: "milestone" });
  notifyGameMutation("memory_card/import", "POST", res);
  return res;
}

export async function undoLocalImport() {
  const instance = await resolveLocalApiInstance();
  const res = await instance.undoLastImport();
  notifyGameMutation("memory_card/undo", "POST", res);
  return res;
}

export async function hasLocalRollback() {
  const instance = await resolveLocalApiInstance();
  return instance.hasRollback();
}

export async function peekLocalProgress() {
  const instance = await resolveLocalApiInstance();
  return instance.peekLocalProgress();
}

export async function captureLocalSnapshot() {
  if (getGameMode() !== "local") return null;
  const instance = await resolveLocalApiInstance();
  if (typeof instance?.snapshotForTelemetry !== "function") return null;
  return instance.snapshotForTelemetry();
}

export async function claimPlatformOffer({ namespace, offerId, rewards, repeatable = "once", periodKey = undefined }) {
  return gameApi("platform/offers/claim", {
    method: "POST",
    body: { namespace, offerId, rewards, repeatable, periodKey },
  });
}

export async function openPlatformVoucher({ namespace, packId, idempotencyKey = undefined }) {
  const headers = idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined;
  return gameApi(`platform/vouchers/${encodeURIComponent(packId)}/open`, {
    method: "POST",
    headers,
    body: { namespace, ...(idempotencyKey ? { idempotencyKey } : {}) },
  });
}

export async function importCloudSave(rawPayload) {
  return serverApi("save/import-cloud", {
    method: "POST",
    body: { payload: rawPayload },
  });
}

/** Activation codes work in both modes: D1 (global single-use) on the server,
 *  bundled slow-hash manifest (per-device single-use) in browser mode. */
export async function previewRecoveryCode(code) {
  return gameApi("recovery/preview", {
    method: "POST",
    body: { code },
  });
}

export async function redeemRecoveryCode(code) {
  return gameApi("recovery/redeem", {
    method: "POST",
    body: { code, confirmCredit: true },
  });
}

/** Read-only probe of the first edition's save on this origin (null if none). */
export async function peekLegacyV1Save() {
  const { bundledLocalApi } = await import("./local-game-api.js");
  return bundledLocalApi.peekLegacyV1();
}

/** Join the Book! edition with a coin supply sized to v1 collection progress.
 *  `payload` (optional) is a v1 memory code / file from another device. */
export async function joinFromLegacyV1({ payload = undefined } = {}) {
  if (getGameMode() === "local") {
    return gameApi("legacy/join", { method: "POST", body: payload ? { payload } : {} });
  }
  let archivePayload = payload;
  if (!archivePayload) {
    const legacy = await peekLegacyV1Save();
    if (!legacy?.archive) {
      throw new GameApiError(ERROR_MESSAGES.LEGACY_NOT_FOUND, { status: 404, code: "LEGACY_NOT_FOUND" });
    }
    archivePayload = JSON.stringify(legacy.archive);
  }
  return serverApi("legacy/join", { method: "POST", body: { payload: archivePayload } });
}

export async function legacyJoinStatus() {
  if (getGameMode() === "local") return null;
  return serverApi("legacy/status");
}

/** What the browser could actually read/write for the local save. */
export async function localStorageHealth() {
  const [{ bundledLocalApi }, { probeStorageDurability }] = await Promise.all([
    import("./local-game-api.js"),
    import("./index.js"),
  ]);
  const probe = await probeStorageDurability();
  return { ...bundledLocalApi.storageStatus(), probe };
}

export async function scanMemoryCardFragments() {
  const { bundledLocalApi } = await import("./local-game-api.js");
  return bundledLocalApi.scanFragments();
}

/** Seal the current progress (either mode) into a v2 archive object. */
export async function captureCurrentArchive({ session = null, collection = [], history = [] } = {}) {
  if (getGameMode() === "local") {
    const exported = await exportLocalMemoryCard();
    return exported.archive;
  }
  const { createSaveArchiveFromServerSnapshot } = await import("./save-archive.js");
  return createSaveArchiveFromServerSnapshot({ session, collection, history });
}

/** Load a sealed archive (slot or file) into the current mode's live save. */
export async function loadArchiveIntoCurrentSave(archive) {
  const raw = typeof archive === "string" ? archive : JSON.stringify(archive);
  if (getGameMode() === "local") return importLocalMemoryCard(raw);
  return importCloudSave(raw);
}

export const api = gameApi;
export function createRuntimeGameBackend(scope = getStorageScope()) {
  return {
    kind: getGameMode() === "server" ? "server" : "local",
    scope,
    call: gameApi,
    exportMemoryCard: exportLocalMemoryCard,
    importMemoryCard: importLocalMemoryCard,
    undoLastImport: undoLocalImport,
    captureSnapshot: captureLocalSnapshot,
    claimOffer: claimPlatformOffer,
    openPlatformVoucher,
  };
}
export { getPersistenceStatus, requestPersistentStorage, requestKey };
export {
  configureGame,
  getConfig,
  getGameMode,
  getServerUrl,
  getStorageScope,
  setGameMode,
  setServerUrl,
  subscribeConfig,
};

export async function quickValidate({ mode = getGameMode(), serverUrl = getServerUrl(), timeoutMs = 5000, signal } = {}) {
  const checks = [];
  const errors = [];
  if (mode !== "local" && mode !== "server") {
    errors.push({ code: "INVALID_MODE", message: "Game mode must be server or local" });
  }
  if (mode === "local") {
    const capability = storageCapability();
    let catalogCount = 0;
    try { catalogCount = (await localApi("cards")).count; } catch (error) { errors.push({ code: error.code ?? "LOCAL_CATALOG", message: error.message }); }
    checks.push({ name: "bundled-catalog", ok: catalogCount > 0, count: catalogCount });
    checks.push({ name: "indexeddb", ok: capability.indexedDB, available: capability.indexedDB });
    checks.push({ name: "cross-tab-lock", ok: capability.webLocks || capability.broadcastChannel, available: capability.webLocks || capability.broadcastChannel });
    if (!capability.indexedDB) errors.push({ code: "NO_INDEXEDDB", message: "此浏览器没有 IndexedDB；当前会话只能使用内存临时存档。" });
    return { ok: errors.length === 0, mode, serverUrl: "", checks, errors, scope: getStorageScope("local") };
  }
  let normalized;
  try {
    normalized = normalizeServerUrl(serverUrl);
  } catch (error) {
    errors.push({ code: "INVALID_SERVER_URL", message: error.message });
    return { ok: false, mode, serverUrl, checks, errors, scope: getStorageScope("server", String(serverUrl ?? "")) };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(250, Number(timeoutMs) || 5000));
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  try {
    const response = await fetch(serverRequestUrl("health", normalized), { method: "GET", credentials: "include", signal: controller.signal });
    const payload = await response.json().catch(() => null);
    const healthOk = response.ok && payload?.ok === true;
    checks.push({ name: "server-health", ok: healthOk, status: response.status, url: serverRequestUrl("health", normalized), payload });
    if (!response.ok) errors.push({ code: "SERVER_UNHEALTHY", message: `服务器健康检查返回 ${response.status}` });
    else if (payload?.ok !== true) errors.push({ code: "INVALID_HEALTH_RESPONSE", message: "服务器健康检查不是 JSON { ok: true }" });
  } catch (error) {
    checks.push({ name: "server-health", ok: false, url: serverRequestUrl("health", normalized) });
    errors.push({ code: error?.name === "AbortError" ? "SERVER_TIMEOUT" : "OFFLINE", message: ERROR_MESSAGES.OFFLINE });
  } finally {
    clearTimeout(timer);
  }
  return { ok: errors.length === 0, mode, serverUrl: normalized, checks, errors, scope: getStorageScope("server", normalized) };
}
