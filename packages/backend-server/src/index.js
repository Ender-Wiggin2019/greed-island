/* ============================================================================
 * @gi/backend-server — Pluggable Authoritative HTTP / Cloudflare Worker Backend
 *
 * Connects the shared frontend to any Greed Island Node/SQLite or D1 server.
 * Supports optional platform identity token injection (e.g. Bilibili Toy ES256
 * JWT via `Authorization: Bearer <token>`) for future server-verified modes.
 * ============================================================================ */

import {
  captureCurrentArchive,
  configureGame,
  gameApi,
  importCloudSave,
  quickValidate,
} from "../../../src/storage/game-api.js";

export { quickValidate };

export function createServerBackend({
  serverUrl = "",
  getAuthHeaders = null,
} = {}) {
  try {
    configureGame({ mode: "server", serverUrl, confirm: true });
  } catch {
    /* ignore */
  }

  async function callWithAuth(route, options = {}) {
    const extra = typeof getAuthHeaders === "function" ? await getAuthHeaders() : null;
    if (!extra || Object.keys(extra).length === 0) {
      return gameApi(route, options);
    }
    const headers = {
      ...(options.headers || {}),
      ...extra,
    };
    return gameApi(route, { ...options, headers });
  }

  return {
    kind: "server",
    scope: `server:${serverUrl || "same-origin"}`,
    call: callWithAuth,
    async exportMemoryCard() {
      const [session, colRes, histRes] = await Promise.all([
        callWithAuth("auth/me"),
        callWithAuth("collection"),
        callWithAuth("history"),
      ]);
      const archive = await captureCurrentArchive({
        session,
        collection: colRes?.cards ?? [],
        history: histRes?.openings ?? [],
      });
      const { buildMemoryCodeFromServerSnapshot } = await import("../../../src/storage/save-archive.js");
      const memoryCode = buildMemoryCodeFromServerSnapshot({
        session,
        collection: colRes?.cards ?? [],
        history: histRes?.openings ?? [],
      });
      return { memoryCode, archive, summary: archive.summary, hasRollback: false };
    },
    async importMemoryCard(rawPayload) {
      return importCloudSave(rawPayload);
    },
    async undoLastImport() {
      throw new Error("服务器模式不支持撤销导入，请使用记忆卡备份文件还原。");
    },
    async captureSnapshot() {
      return null;
    },
    async claimOffer(req) {
      return callWithAuth("platform/offers/claim", { method: "POST", body: req });
    },
    async openPlatformVoucher(req) {
      return callWithAuth(`platform/vouchers/${encodeURIComponent(req.packId)}/open`, {
        method: "POST",
        body: { namespace: req.namespace, idempotencyKey: req.idempotencyKey },
      });
    },
  };
}
