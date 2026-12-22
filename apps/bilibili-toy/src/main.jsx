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
  const isRealBilibiliHost =
    typeof window !== "undefined" &&
    (/(^|\.)bilibili\.com$/i.test(window.location.hostname) || window.self !== window.top);
  if (import.meta.env.DEV && (!sdk || !isRealBilibiliHost)) {
    const mockMod = await import("@gi/platform-mock");
    const created = mockMod.createMockToySdk();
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
