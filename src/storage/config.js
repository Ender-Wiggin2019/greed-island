// The first edition (served from / on the same origin) owns
// "greed-island:game-config:v1". The Book! edition keeps a separate key so a
// mode chosen in one edition never redirects the other one's saves.
const CONFIG_KEY = "greed-island:game-config:v2";
const VALID_MODES = new Set(["server", "local"]);
const memoryConfig = {};
const listeners = new Set();

function buildEnv(key) {
  return import.meta.env?.[key];
}

function readConfig() {
  let parsed = {};
  try {
    const raw = globalThis.localStorage?.getItem(CONFIG_KEY);
    if (raw) parsed = JSON.parse(raw) ?? {};
  } catch {
    parsed = {};
  }
  return { ...memoryConfig, ...parsed };
}

function writeConfig(next) {
  Object.assign(memoryConfig, next);
  try { globalThis.localStorage?.setItem(CONFIG_KEY, JSON.stringify(memoryConfig)); } catch { /* private browsing */ }
  listeners.forEach((listener) => listener(getConfig()));
  return getConfig();
}

function modeFromBuild() {
  return buildEnv("VITE_GAME_MODE") === "local" ? "local" : "server";
}

export function normalizeMode(value) {
  return VALID_MODES.has(value) ? value : null;
}

export function normalizeServerUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^https?:\/\//iu.test(raw)) throw new TypeError("Server URL must use http:// or https://");
  const parsed = new URL(raw);
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TypeError("Server URL must not contain credentials, query, or hash components");
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/u, "")}`;
}

export function getConfig() {
  const stored = readConfig();
  let serverUrl = "";
  try { serverUrl = normalizeServerUrl(stored.serverUrl ?? buildEnv("VITE_SERVER_URL") ?? ""); } catch { serverUrl = String(stored.serverUrl ?? buildEnv("VITE_SERVER_URL") ?? ""); }
  return {
    mode: normalizeMode(stored.mode) ?? modeFromBuild(),
    serverUrl,
    defaultMode: modeFromBuild(),
    storageScopes: {
      local: "local",
      server: `server:${serverUrl || "same-origin"}`,
    },
  };
}

export function getGameMode() {
  return getConfig().mode;
}

export function getServerUrl() {
  return getConfig().serverUrl;
}

export function getStorageScope(mode = getGameMode(), serverUrl = getServerUrl()) {
  // The Book! edition's browser save lives in its own scope (the first edition
  // owns "local"); per-opening session keys are derived from this.
  if (mode === "local") return "local:v2";
  return `server:${serverUrl || "same-origin"}`;
}

export function setGameMode(mode, { confirm = false } = {}) {
  const nextMode = normalizeMode(mode);
  if (!nextMode) throw new TypeError("Game mode must be server or local");
  const current = getGameMode();
  if (current !== nextMode && !confirm) {
    return { changed: false, requiresConfirmation: true, from: current, to: nextMode, scopes: { from: getStorageScope(current), to: getStorageScope(nextMode) } };
  }
  writeConfig({ mode: nextMode });
  return { changed: current !== nextMode, requiresConfirmation: false, ...getConfig() };
}

export function setServerUrl(value) {
  const serverUrl = normalizeServerUrl(value);
  writeConfig({ serverUrl });
  return getConfig();
}

export function subscribeConfig(listener) {
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  const onStorage = (event) => {
    if (event.key === CONFIG_KEY) listener(getConfig());
  };
  globalThis.addEventListener?.("storage", onStorage);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", onStorage);
  };
}

export function configureGame({ mode = undefined, serverUrl = undefined, confirm = false } = {}) {
  const current = getConfig();
  if (serverUrl !== undefined) setServerUrl(serverUrl);
  if (mode !== undefined) return setGameMode(mode, { confirm });
  return { changed: false, requiresConfirmation: false, ...getConfig(), previous: current };
}
