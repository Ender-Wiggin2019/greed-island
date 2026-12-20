/* ============================================================================
 * @gi/backend-local — Pluggable Browser-Local GameBackend Implementation
 *
 * Wraps the shared Greed Island local rules engine + IndexedDB/localStorage
 * tamper-sealed persistence behind the standard `GameBackend` contract.
 * Supports custom per-account scopes (for multi-account / Bilibili isolation).
 * ============================================================================ */

import { createSnapshotStore } from "../../../src/storage/index.js";
import { createLocalGameApi, bundledLocalApi } from "../../../src/storage/local-game-api.js";
import {
  captureLocalSnapshot,
  claimPlatformOffer,
  configureGame,
  exportLocalMemoryCard,
  gameApi,
  importLocalMemoryCard,
  openPlatformVoucher,
  setLocalApiInstance,
  subscribeGameMutations,
  undoLocalImport,
} from "../../../src/storage/game-api.js";

export { createLocalGameApi, bundledLocalApi, subscribeGameMutations };

export function createLocalBackend({ scope = "local:v2", lockLocalMode = true, customStore = null, getPlatformNickname = null } = {}) {
  if (lockLocalMode) {
    try {
      configureGame({ mode: "local", confirm: true });
    } catch {
      /* ignore private mode */
    }
  }

  let instance = bundledLocalApi;
  if (customStore || scope !== "local:v2" || getPlatformNickname) {
    const store = customStore ?? createSnapshotStore(scope, { sealed: scope === "local:v2" });
    instance = createLocalGameApi({ store, getPlatformNickname });
    setLocalApiInstance(instance);
  } else {
    setLocalApiInstance(null);
  }

  return {
    kind: "local",
    scope,
    instance,
    switchScope(nextScope) {
      if (!nextScope || nextScope === scope) return;
      const store = createSnapshotStore(nextScope);
      instance = createLocalGameApi({ store, getPlatformNickname });
      setLocalApiInstance(instance);
    },
    call: gameApi,
    exportMemoryCard: exportLocalMemoryCard,
    importMemoryCard: importLocalMemoryCard,
    undoLastImport: undoLocalImport,
    captureSnapshot: captureLocalSnapshot,
    claimOffer: claimPlatformOffer,
    openPlatformVoucher,
  };
}
