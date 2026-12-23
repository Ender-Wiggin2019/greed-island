/* ============================================================================
 * BILIBILI TOY ENTRY SHELL (@gi/app-bilibili-toy)
 *
 * Thin assembly shell (~60 lines):
 *   1. Suppresses standalone web auto-mount
 *   2. Configures relative/CDN AssetResolver + BilibiliPlatformHost (with DEV simulator)
 *   3. Locks local storage engine & mounts the shared Greed Island GameApp
 * ============================================================================ */

// Prevent src/main.jsx standalone auto-mount BEFORE importing it!
globalThis.__GI_CUSTOM_MOUNT__ = true;

import React from "react";
import { createAssetResolver } from "@gi/runtime-contract/assets";
import { createBilibiliPlatform, getGlobalToySdk } from "@gi/platform-bilibili";
import { sha256Hex } from "@gi/core/crypto";
import { createLocalBackend } from "@gi/backend-local";
import { mountGreedIslandApp } from "@gi/game-ui";
import { createBilibiliOffers, DEFAULT_PROMO_BVID } from "./offers.ts";
import "./toy.css";

/* global __GI_ASSET_HASHES__, __GI_TOY_ASSET_MODE__, __GI_TOY_CDN_URL__, __GI_TOY_CDN_PREFIXES__ */

async function bootstrapBilibiliToy() {
  const hashTable = typeof __GI_ASSET_HASHES__ === "object" && __GI_ASSET_HASHES__ ? __GI_ASSET_HASHES__ : null;
  const assetMode = typeof __GI_TOY_ASSET_MODE__ === "string"
    ? __GI_TOY_ASSET_MODE__
    : (import.meta.env.PROD ? "relative-hashed" : "passthrough");
  const cdnBaseUrl = typeof __GI_TOY_CDN_URL__ === "string" ? __GI_TOY_CDN_URL__ : "";
  const cdnPrefixes = Array.isArray(typeof __GI_TOY_CDN_PREFIXES__ !== "undefined" ? __GI_TOY_CDN_PREFIXES__ : null)
    ? __GI_TOY_CDN_PREFIXES__
    : [];

  const assets = createAssetResolver({
    mode: assetMode,
    hashTable,
    hashedPrefix: "./h",
    cdnBaseUrl,
    cdnPrefixes,
    preferCompactStereo: true,
    hasSourceMaster: false,
  });

  const sharedStorageId = import.meta.env.VITE_BILI_SHARED_STORAGE_ID || "";

  // In Vite DEV outside real Bilibili App/Web host, attach in-memory MockToySdk + ToyDevSimulator.
  // Rollup tree-shakes this entire branch out of production builds (`import.meta.env.DEV === false`).
  let sdk = getGlobalToySdk();
  let devOverlay = null;
  let mockController = null;
  let killApp;
  const isRealBilibiliHost =
    typeof window !== "undefined" &&
    (/(^|\.)bilibili\.com$/i.test(window.location.hostname) || window.self !== window.top);
  if (import.meta.env.DEV && (!sdk || !isRealBilibiliHost)) {
    const mockMod = await import("@gi/platform-mock");
    // The mock cloud outlives "force quit", exactly like the real one, and
    // `?bridge=5000` delays the host page the way a cold start does, `?login=0`
    // starts without a Bilibili account.
    const cloudKey = "gi-mock:cloud";
    const killedKey = "gi-mock:killed";
    if (localStorage.getItem(killedKey)) {
      // Only now: a database cannot be deleted while the old page holds it.
      localStorage.removeItem(killedKey);
      const databases = await indexedDB.databases();
      await Promise.all(databases.map(({ name }) => new Promise((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = request.onerror = request.onblocked = resolve;
      })));
    }
    const query = new URLSearchParams(window.location.search);
    const created = mockMod.createMockToySdk({
      cloudStorage: JSON.parse(localStorage.getItem(cloudKey) || "{}"),
      bridgeDelayMs: Number(query.get("bridge")) || 0,
      loggedIn: query.get("login") !== "0",
    });
    created.controller.subscribe(() => {
      localStorage.setItem(cloudKey, JSON.stringify(created.controller.state.cloudStorage));
    });
    killApp = () => {
      const cloud = JSON.stringify(created.controller.state.cloudStorage);
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem(cloudKey, cloud);
      localStorage.setItem(killedKey, "1");
      window.location.replace(window.location.pathname + window.location.search);
    };
    sdk = created.sdk;
    if (typeof window !== "undefined") {
      window.toy = sdk;
    }
    mockController = created.controller;
    devOverlay = mockMod.ToyDevSimulator;
  }

  const offers = createBilibiliOffers();
  // Author previews cannot read player profiles. The SDK also documents
  // getUserProfile as unavailable in mobile browsers outside the Bilibili app.
  const isAuthorPreview = /^\/toy\/preview(?:\/|$)/.test(window.location.pathname);
  const isExternalMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(window.navigator.userAgent)
    && !/BiliApp|BiliHarmony/i.test(window.navigator.userAgent);
  const platform = createBilibiliPlatform({
    sdk,
    assets,
    offers,
    profileEnabled: !isAuthorPreview && (import.meta.env.DEV || !isExternalMobile),
    hashString: sha256Hex,
    autoImmersive: true,
    ...(mockController ? { inApp: true } : {}),
    sharedStorageId: sharedStorageId || undefined,
    cloudSync: {
      enabled: true,
      minPushIntervalMs: 60_000,
      milestonePushIntervalMs: 15_000,
    },
  });

  await platform.init();

  const backend = createLocalBackend({
    scope: "local:v2",
    lockLocalMode: true,
    storageTimeoutMs: 6000,
    getPlatformNickname: () => platform.identity?.getCachedProfile()?.nickname,
  });

  const overlayNode = devOverlay && mockController
    ? React.createElement(devOverlay, {
        controller: mockController,
        defaultBvid: DEFAULT_PROMO_BVID || undefined,
        onKillApp: killApp,
        onRefreshEntitlements: () => {
          void platform.entitlements.refresh();
        },
      })
    : null;

  await mountGreedIslandApp({
    runtime: {
      platform,
      backend,
    },
    overlay: overlayNode,
  });
}

void bootstrapBilibiliToy();
