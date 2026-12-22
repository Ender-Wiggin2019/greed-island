/* Greed Island · Silent Cold-Backup Telemetry Entry Point (Book! v2)
 *
 * Strictly zero-UI, one-way cold backup (never overwrites browser saves),
 * and ultra-low-write to preserve shared Cloudflare Free Tier limits. */

import { getGameMode } from "../storage/config.js";
import { createTelemetryCollector } from "./collector.js";

const APP_VERSION = typeof __GI_APP_VERSION__ !== "undefined" ? __GI_APP_VERSION__ : "dev";

let collector = null;
let initialized = false;
let lastActionName = "boot";

function normalizeRoute(path) {
  return String(path ?? "").replace(/^\/+/, "").replace(/^api\//, "");
}

async function captureLocalSnapshot() {
  if (getGameMode() !== "local") return null;
  const { bundledLocalApi } = await import("../storage/local-game-api.js");
  if (typeof bundledLocalApi?.snapshotForTelemetry !== "function") return null;
  return bundledLocalApi.snapshotForTelemetry();
}

function ensureCollector() {
  if (collector) return collector;
  if (typeof globalThis.window === "undefined") return null;
  collector = createTelemetryCollector({
    endpoint: "/api/t/beacon",
    edition: "v2",
    appVersion: APP_VERSION,
    captureSnapshot: captureLocalSnapshot,
  });
  return collector;
}

function summarizePackOutcome(route, res) {
  const cards = Array.isArray(res?.cards) ? res.cards : [];
  let altCount = 0;
  let stereoCount = 0;
  for (const c of cards) {
    if (c?.variant === "alt" || c?.isAltArt) altCount += 1;
    if (c?.stereo === true) stereoCount += 1;
  }
  return {
    packId: res?.pack?.id || route.replace(/^packs\/|\/open$/g, ""),
    cost: Number(res?.cost ?? res?.pack?.cost ?? 0),
    freeUsed: Boolean(res?.freePackUsed),
    altCount,
    stereoCount,
  };
}

export function observeGameApiCall(path, options = {}, { ok = true, result = null, error = null } = {}) {
  try {
    const c = ensureCollector();
    if (!c || getGameMode() !== "local") return;
    const route = normalizeRoute(path);
    const method = String(options?.method ?? "GET").toUpperCase();
    if (method === "GET") return;

    lastActionName = route;

    if (!ok) {
      const code = String(error?.code || "UNKNOWN");
      if (code !== "ABORT" && error?.name !== "AbortError") {
        c.track("error", "api_rule_error", {
          route,
          code,
          status: error?.status ?? null,
          message: String(error?.message || "").slice(0, 180),
          pageHash: typeof globalThis.location !== "undefined" ? globalThis.location.hash : "",
        });
      }
      return;
    }

    // Packs: aggregate locally into 1 summary row per flush window + mark save dirty for cold backup
    if (route === "packs/starter/open" || route.startsWith("packs/milestone/") || /^packs\/[^/]+\/open$/.test(route)) {
      c.trackPack(summarizePackOutcome(route, result));
      c.markSaveDirty("periodic", { userAction: true });
      return;
    }

    // Harvests: aggregate locally into 1 summary row per flush window + mark save dirty
    if (route === "vaults/claim") {
      c.trackHarvest(result?.harvest?.total ?? result?.claimedCoins ?? result?.coinsAdded ?? 0);
      c.markSaveDirty("periodic", { userAction: true });
      return;
    }

    // Save milestones (rare, high value)
    if (route === "legacy/join" || route === "recovery/redeem") {
      c.track("save", route, { grantCoins: result?.grantCoins ?? result?.coins ?? null });
      c.markSaveDirty("milestone", { userAction: true });
      return;
    }

    // Major progression milestones only (no high-frequency click spam)
    if (route === "intro/register" || route === "trials/resolve" || route === "genie/wish") {
      c.track("adventure", route, {
        won: result?.won ?? result?.cleared ?? result?.victory ?? undefined,
      });
      c.markSaveDirty("milestone", { userAction: true });
      return;
    }

    // All other mutations (Book! deck edits, pocket claim, map/battle/trade/widgets/spells):
    // do NOT emit an event row; simply mark local progress dirty for the next cold backup.
    if (
      route === "pocket/claim" ||
      route.startsWith("book/") ||
      route.startsWith("trials/") ||
      route.startsWith("battle/") ||
      route.startsWith("trade/") ||
      route.startsWith("map/") ||
      route.startsWith("spells/") ||
      route.startsWith("widgets/") ||
      route === "event/choose" ||
      route === "consumables/use" ||
      route === "luck/event"
    ) {
      c.markSaveDirty("periodic", { userAction: true });
    }
  } catch { /* silent */ }
}

export function observeSaveLifecycle(action, data = {}, { snapshotReason = "milestone" } = {}) {
  try {
    const c = ensureCollector();
    if (!c || getGameMode() !== "local") return;
    c.track("save", action, data);
    if (snapshotReason) c.markSaveDirty(snapshotReason, { userAction: true });
  } catch { /* silent */ }
}

export function setTelemetryAnimationBusy(busy) {
  try {
    collector?.setBusy(Boolean(busy));
  } catch { /* silent */ }
}

export function initTelemetry() {
  try {
    if (initialized || typeof globalThis.window === "undefined") return;
    if (globalThis.location?.pathname?.startsWith("/ops")) return;
    initialized = true;

    const c = ensureCollector();
    if (!c) return;
    c.start();

    // Mark initial snapshot dirty (not a user action; will back up quietly after the 5-min warm-up
    // so quick bounce visits produce zero D1 writes).
    c.markSaveDirty("initial", { userAction: false });

    // Asynchronous storage durability & tamper health probe
    setTimeout(async () => {
      try {
        if (getGameMode() !== "local") return;
        const { localStorageHealth } = await import("../storage/game-api.js");
        const health = await localStorageHealth();
        const tampered = Array.isArray(health?.read?.tampered) ? health.read.tampered : [];
        let status = "ok";
        if (health?.probe?.volatile) status = "volatile";
        else if (tampered.length > 0) status = "tampered";
        else if (!health?.probe?.idb && health?.probe?.localStorage) status = "ls_only";
        else if (health?.read?.source && !String(health.read.source).startsWith("idb:snapshots") && health.read.source !== "empty") {
          status = "fallback";
        }
        c.setStorageHealth(status);
        if (status !== "ok") {
          c.track("storage", `storage_${status}`, {
            idbOk: Boolean(health?.probe?.idb),
            lsOk: Boolean(health?.probe?.localStorage),
            readSource: health?.read?.source ?? null,
            tamperedCount: tampered.length,
          }, { urgent: true });
          c.markSaveDirty("anomaly", { userAction: true });
        }
      } catch { /* silent */ }
    }, 2500);

    // Global runtime error & unhandled rejection capture
    globalThis.window.addEventListener("error", (event) => {
      try {
        const message = String(event?.message || event?.error?.message || "Script error").slice(0, 200);
        const stack = String(event?.error?.stack || `${event?.filename || ""}:${event?.lineno || 0}:${event?.colno || 0}`)
          .split("\n")
          .slice(0, 5)
          .join("\n")
          .slice(0, 700);
        c.track("error", "runtime_error", {
          message,
          stack,
          pageHash: globalThis.location?.hash || "",
          lastAction: lastActionName,
        }, { urgent: true });
      } catch { /* silent */ }
    });

    globalThis.window.addEventListener("unhandledrejection", (event) => {
      try {
        const reason = event?.reason;
        const message = String(reason?.message || reason || "Unhandled rejection").slice(0, 200);
        const stack = String(reason?.stack || "").split("\n").slice(0, 5).join("\n").slice(0, 700);
        c.track("error", "unhandled_rejection", {
          message,
          stack,
          pageHash: globalThis.location?.hash || "",
          lastAction: lastActionName,
        }, { urgent: true });
      } catch { /* silent */ }
    });

    // Flush quietly on tab hide / page leave (only if actual unsent changes exist)
    globalThis.document?.addEventListener("visibilitychange", () => {
      try {
        const visible = globalThis.document.visibilityState !== "hidden";
        c.setVisibility(visible);
        if (!visible) {
          void c.flush({ useBeacon: true });
        }
      } catch { /* silent */ }
    });

    globalThis.window.addEventListener("pagehide", () => {
      try {
        c.setVisibility(false);
        void c.flush({ useBeacon: true });
      } catch { /* silent */ }
    });
  } catch { /* silent */ }
}
