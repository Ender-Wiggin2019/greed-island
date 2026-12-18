/* Client API wrapper for /api/ops/* endpoints (cookie or CF Access auth). */

export class OpsApiError extends Error {
  constructor(message, { status = 0, code = "UNKNOWN" } = {}) {
    super(message);
    this.name = "OpsApiError";
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  const clean = String(path || "").replace(/^\/+/, "");
  const headers = new Headers();
  const init = {
    method,
    credentials: "include",
    headers,
    signal,
  };
  if (body !== undefined && method !== "GET" && method !== "HEAD") {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api/ops/${clean}`, init);
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new OpsApiError("无法连接后端服务，请检查网络或 Worker 部署状态。", {
      status: 0,
      code: "NETWORK_ERROR",
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new OpsApiError(data?.message || data?.error || `HTTP ${res.status}`, {
      status: res.status,
      code: data?.error || `HTTP_${res.status}`,
    });
  }
  return data;
}

export const opsApi = {
  authMe: () => request("auth/me"),
  login: (token) => request("auth/login", { method: "POST", body: { token } }),
  logout: () => request("auth/logout", { method: "POST" }),
  overview: ({ days = 14, edition = "all" } = {}) =>
    request(`overview?days=${encodeURIComponent(days)}&edition=${encodeURIComponent(edition)}`),
  funnel: ({ days = 30, edition = "v2" } = {}) =>
    request(`analytics/funnel?days=${encodeURIComponent(days)}&edition=${encodeURIComponent(edition)}`),
  players: (params = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "" && v !== "all") {
        sp.set(k, String(v));
      }
    }
    return request(`players?${sp.toString()}`);
  },
  playerDetail: (playerKey) => request(`players/${encodeURIComponent(playerKey)}`),
  errors: ({ days = 14, appVersion = "" } = {}) => {
    const sp = new URLSearchParams({ days: String(days) });
    if (appVersion) sp.set("appVersion", appVersion);
    return request(`errors?${sp.toString()}`);
  },
  storageAlerts: ({ days = 14 } = {}) => request(`storage-alerts?days=${encodeURIComponent(days)}`),
  runMaintenance: () => request("maintenance/run", { method: "POST" }),
};
