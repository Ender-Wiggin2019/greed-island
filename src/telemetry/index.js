/* Greed Island · Silent Telemetry & Cloud Backup Entry Point (Book! v2)
 *
 * Strictly zero-UI, non-blocking, and fault-isolated.
 * Hooks into:
 *   1. `game-api.js` (observeGameApiCall + observeImportBefore/After)
 *   2. `main.jsx` (initTelemetry once at startup)
 *   3. Global error / rejection / visibility / storage-health listeners. */

import { getGameMode } from "../storage/config.js";
import { createTelemetryCollector } from "./collector.js";

const APP_VERSION = typeof __GI_APP_VERSION__ !== "undefined" ? __GI_APP_VERSION__ : "dev";

let collector = null;
let initialized = false;
let lastActionName = "boot";
let lastPageHash = "";
let lastPageEnteredAt = Date.now();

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
  const rankWeight = { SS: 10, S: 9, A: 8, B: 7, C: 6, D: 5, E: 4, F: 3, G: 2, H: 1 };
  let maxRank = "";
  let maxWeight = 0;
  let altCount = 0;
  let stereoCount = 0;
  let newCards = 0;
  for (const c of cards) {
    const r = String(c?.rank || "").toUpperCase();
    if ((rankWeight[r] || 0) > maxWeight) {
      maxWeight = rankWeight[r];
      maxRank = r;
    }
    if (c?.variant === "alt" || c?.isAltArt) altCount += 1;
    if (c?.stereo === true) stereoCount += 1;
    if (c?.isNew) newCards += 1;
  }
  const unlocked = Array.isArray(res?.newlyUnlockedPacks) ? res.newlyUnlockedPacks.length : 0;
  const milestoneHit =
    route === "packs/starter/open" ||
    route.startsWith("packs/milestone/") ||
    maxWeight >= 9 ||
    altCount > 0 ||
    stereoCount > 0 ||
    unlocked > 0 ||
    newCards > 0;
  return {
    milestoneHit,
    data: {
      packId: res?.pack?.id || route.replace(/^packs\/|\/open$/g, ""),
      cost: Number(res?.cost ?? res?.pack?.cost ?? 0),
      freeUsed: Boolean(res?.freePackUsed),
      cardsCount: cards.length,
      newCards,
      maxRank: maxRank || null,
      altCount,
      stereoCount,
      luckBefore: res?.luckBefore ?? null,
      coinsAfter: res?.session?.coins ?? null,
      unlockedPacks: unlocked,
    },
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
      // Skip benign / expected cancel or validation noises; record rule/storage anomalies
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

    if (route === "packs/starter/open" || route.startsWith("packs/milestone/") || /^packs\/[^/]+\/open$/.test(route)) {
      const { milestoneHit, data } = summarizePackOutcome(route, result);
      c.track("pack", route, data);
      // Mark dirty only; actual cloud backup waits for the gentle periodic interval or page hide.
      c.markSaveDirty(milestoneHit ? "milestone" : "periodic");
      return;
    }

    if (route === "vaults/claim" || route === "pocket/claim") {
      c.track("book", route, {
        harvestTotal: result?.harvest?.total ?? result?.claimedCoins ?? result?.coinsAdded ?? null,
        baseCoins: result?.harvest?.base ?? null,
        multiplier: result?.harvest?.multiplier ?? null,
        coinsAfter: result?.session?.coins ?? result?.coins ?? null,
      });
      c.markSaveDirty("periodic");
      return;
    }

    if (route === "book/deck" || route === "book/card-affix" || route === "book/sever" || route === "book/bind-cushion") {
      const deck = result?.book?.deck || result?.bookState?.deck || [];
      c.track("book", route, {
        deckSize: Array.isArray(deck) ? deck.length : null,
      });
      c.markSaveDirty("periodic");
      return;
    }

    if (route === "legacy/join" || route === "recovery/redeem") {
      c.track("save", route, {
        grantCoins: result?.grantCoins ?? result?.coins ?? null,
      });
      c.markSaveDirty("milestone");
      return;
    }

    if (
      route === "intro/register" ||
      route.startsWith("trials/") ||
      route.startsWith("battle/") ||
      route.startsWith("trade/") ||
      route.startsWith("map/") ||
      route.startsWith("spells/") ||
      route.startsWith("widgets/") ||
      route === "genie/wish" ||
      route === "event/choose" ||
      route === "consumables/use" ||
      route === "luck/event"
    ) {
      c.track("adventure", route, {
        coinsAfter: result?.session?.coins ?? result?.coins ?? null,
        won: result?.won ?? result?.cleared ?? result?.victory ?? undefined,
      });
      const isMilestone = route === "intro/register" || route === "trials/resolve" || route === "genie/wish";
      c.markSaveDirty(isMilestone ? "milestone" : "periodic");
    }
  } catch { /* silent */ }
}

export function observeSaveLifecycle(action, data = {}, { snapshotReason = "milestone" } = {}) {
  try {
    const c = ensureCollector();
    if (!c || getGameMode() !== "local") return;
    c.track("save", action, data);
    if (snapshotReason) c.scheduleSaveSync(snapshotReason);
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
    // Never run player telemetry on the /ops/ admin console itself
    if (globalThis.location?.pathname?.startsWith("/ops")) return;
    initialized = true;

    const c = ensureCollector();
    if (!c) return;
    c.start();

    lastPageHash = globalThis.location?.hash || "#shop";
    lastPageEnteredAt = Date.now();

    let referrerDomain = null;
    try {
      if (globalThis.document?.referrer) {
        const refHost = new URL(globalThis.document.referrer).hostname;
        if (refHost && refHost !== globalThis.location.hostname) referrerDomain = refHost.slice(0, 80);
      }
    } catch { /* ignore */ }

    c.track("session", "session_start", {
      pageHash: lastPageHash,
      viewport: `${globalThis.innerWidth || 0}x${globalThis.innerHeight || 0}`,
      referrerDomain,
    });
    // Mark initial snapshot dirty; it will be captured quietly after the 45s warm-up delay
    // (or on tab hide) without disturbing first paint or early interactions.
    c.markSaveDirty("initial");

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
          c.scheduleSaveSync("anomaly");
        }
      } catch { /* silent */ }
    }, 1500);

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

    // Hash route view tracking
    globalThis.window.addEventListener("hashchange", () => {
      try {
        const nextHash = globalThis.location?.hash || "#shop";
        const nowTs = Date.now();
        const dwellSec = Math.min(3600, Math.max(0, Math.round((nowTs - lastPageEnteredAt) / 1000)));
        if (nextHash !== lastPageHash) {
          c.track("page", "page_view", { from: lastPageHash, to: nextHash, dwellSec });
          lastPageHash = nextHash;
          lastPageEnteredAt = nowTs;
        }
      } catch { /* silent */ }
    });

    // Flush reliably when user backgrounds tab or leaves page (never marks dirty if nothing changed)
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
