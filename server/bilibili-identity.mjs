/* ============================================================================
 * SERVER-SIDE BILIBILI TOY IDENTITY VERIFIER (ES256 JWKS + Verify Fallback)
 *
 * Implements both official server-side verification strategies from the
 * Bilibili Toy SDK specification (`toy.getIdentityToken()`):
 *   1. Local ES256 signature verification via JWKS (`https://api.bilibili.com/x/toy/open/identity/jwks`)
 *      validating alg=ES256, iss=https://api.bilibili.com/x/toy, aud=toy:<TOY_ID>, exp, and jti anti-replay.
 *   2. Remote回源 verification via `GET https://api.bilibili.com/x/toy/open/identity/verify?id=<TOY_ID>&token=<JWT>`.
 * ============================================================================ */

import { createPublicKey, verify as cryptoVerify } from "node:crypto";

export const BILIBILI_TOY_ISSUER = "https://api.bilibili.com/x/toy";
export const BILIBILI_TOY_JWKS_URL = "https://api.bilibili.com/x/toy/open/identity/jwks";
export const BILIBILI_TOY_VERIFY_URL = "https://api.bilibili.com/x/toy/open/identity/verify";

function base64UrlToBuffer(str) {
  const normalized = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

function parseJsonSegment(seg) {
  return JSON.parse(base64UrlToBuffer(seg).toString("utf8"));
}

export class BilibiliIdentityError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BilibiliIdentityError";
    this.code = code;
  }
}

export function createBilibiliIdentityVerifier({
  toyId,
  jwksUrl = BILIBILI_TOY_JWKS_URL,
  verifyUrl = BILIBILI_TOY_VERIFY_URL,
  jwksTtlMs = 30 * 60_000,
  clockSkewSec = 30,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  staticJwks = null,
} = {}) {
  const cleanToyId = String(toyId ?? "").trim();
  if (!cleanToyId) {
    throw new Error("createBilibiliIdentityVerifier requires a non-empty toyId");
  }
  const expectedAud = `toy:${cleanToyId}`;
  let cachedKeys = null;
  let cachedAt = 0;
  const seenJtis = new Map(); // jti -> expiresAtMs

  function pruneJtis(nowMs) {
    if (seenJtis.size < 256) return;
    for (const [jti, expMs] of seenJtis.entries()) {
      if (expMs <= nowMs) seenJtis.delete(jti);
    }
  }

  async function loadJwks(force = false) {
    if (staticJwks) return staticJwks;
    const t = now();
    if (!force && cachedKeys && t - cachedAt < jwksTtlMs) return cachedKeys;
    if (typeof fetchImpl !== "function") {
      throw new BilibiliIdentityError("NO_FETCH", "fetch is unavailable to load Bilibili JWKS");
    }
    const res = await fetchImpl(jwksUrl, { method: "GET" });
    if (!res.ok) {
      throw new BilibiliIdentityError("JWKS_FETCH_FAILED", `Failed to fetch JWKS (${res.status})`);
    }
    const body = await res.json();
    const keys = Array.isArray(body?.keys) ? body.keys : Array.isArray(body?.data?.keys) ? body.data.keys : null;
    if (!keys || keys.length === 0) {
      throw new BilibiliIdentityError("JWKS_EMPTY", "JWKS response contained no keys");
    }
    cachedKeys = keys;
    cachedAt = t;
    return cachedKeys;
  }

  function findKeyObject(keys, kid) {
    const match = kid ? keys.find((k) => k?.kid === kid) : keys[0];
    if (!match) return null;
    return createPublicKey({ key: match, format: "jwk" });
  }

  /**
   * Verifies a Bilibili Toy ES256 identity JWT locally using JWKS.
   * Returns `{ valid: true, toyOpenId, jti, exp, iat }`.
   */
  async function verifyLocal(token, { enforceUniqueJti = true } = {}) {
    const raw = String(token ?? "").trim();
    const parts = raw.split(".");
    if (parts.length !== 3) {
      throw new BilibiliIdentityError("TOKEN_MALFORMED", "Identity token must be a 3-segment JWT");
    }
    let header;
    let payload;
    try {
      header = parseJsonSegment(parts[0]);
      payload = parseJsonSegment(parts[1]);
    } catch {
      throw new BilibiliIdentityError("TOKEN_MALFORMED", "Failed to decode JWT segments");
    }

    if (header?.alg !== "ES256") {
      throw new BilibiliIdentityError("TOKEN_ALG", `Unsupported JWT algorithm: ${String(header?.alg)}`);
    }
    if (payload?.iss !== BILIBILI_TOY_ISSUER) {
      throw new BilibiliIdentityError("TOKEN_ISS", "JWT issuer mismatch");
    }
    const audMatches = Array.isArray(payload?.aud)
      ? payload.aud.includes(expectedAud)
      : payload?.aud === expectedAud;
    if (!audMatches) {
      throw new BilibiliIdentityError("TOKEN_AUD", "JWT audience mismatch");
    }
    const nowSec = Math.floor(now() / 1000);
    if (!Number.isFinite(Number(payload?.exp)) || Number(payload.exp) + clockSkewSec < nowSec) {
      throw new BilibiliIdentityError("TOKEN_EXPIRED", "Identity token has expired");
    }
    if (payload?.nbf !== undefined && Number(payload.nbf) - clockSkewSec > nowSec) {
      throw new BilibiliIdentityError("TOKEN_NOT_YET_VALID", "Identity token not yet valid");
    }
    const toyOpenId = typeof payload?.sub === "string" && payload.sub.trim() ? payload.sub.trim() : null;
    if (!toyOpenId) {
      throw new BilibiliIdentityError("TOKEN_NO_SUB", "Identity token missing subject (toyOpenId)");
    }

    let keys = await loadJwks(false);
    let pubKey = findKeyObject(keys, header.kid);
    if (!pubKey && !staticJwks) {
      // Key rotation refresh
      keys = await loadJwks(true);
      pubKey = findKeyObject(keys, header.kid);
    }
    if (!pubKey) {
      throw new BilibiliIdentityError("JWKS_KID_NOT_FOUND", `No matching JWKS key for kid=${String(header.kid)}`);
    }

    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, "utf8");
    const sigBytes = base64UrlToBuffer(parts[2]);
    // RFC 7515 JWS ES256 uses raw IEEE P1363 (R||S) 64-byte signature encoding
    const ok = cryptoVerify("sha256", signingInput, { key: pubKey, dsaEncoding: "ieee-p1363" }, sigBytes);
    if (!ok) {
      throw new BilibiliIdentityError("TOKEN_INVALID_SIG", "JWT ES256 signature verification failed");
    }

    const jti = typeof payload?.jti === "string" && payload.jti ? payload.jti : null;
    if (enforceUniqueJti && jti) {
      const nowMs = now();
      pruneJtis(nowMs);
      const prevExp = seenJtis.get(jti);
      if (prevExp && prevExp > nowMs) {
        throw new BilibiliIdentityError("TOKEN_REPLAY", "Identity token jti has already been consumed");
      }
      seenJtis.set(jti, (Number(payload.exp) + clockSkewSec) * 1000);
    }

    return {
      valid: true,
      toyOpenId,
      jti,
      exp: Number(payload.exp),
      iat: Number(payload.iat) || null,
    };
  }

  /**
   * Verifies a token by calling Bilibili's remote verify endpoint directly.
   */
  async function verifyRemote(token) {
    const raw = String(token ?? "").trim();
    if (!raw) throw new BilibiliIdentityError("TOKEN_MALFORMED", "Empty token");
    if (typeof fetchImpl !== "function") {
      throw new BilibiliIdentityError("NO_FETCH", "fetch is unavailable for remote verify");
    }
    const url = `${verifyUrl}?id=${encodeURIComponent(cleanToyId)}&token=${encodeURIComponent(raw)}`;
    const res = await fetchImpl(url, { method: "GET" });
    if (!res.ok) {
      throw new BilibiliIdentityError("VERIFY_HTTP_ERROR", `Verify endpoint returned ${res.status}`);
    }
    const body = await res.json();
    if (body?.code !== 0 || body?.data?.valid !== true || !body?.data?.toy_open_id) {
      throw new BilibiliIdentityError("TOKEN_REJECTED", "Remote verify rejected identity token");
    }
    return {
      valid: true,
      toyOpenId: String(body.data.toy_open_id),
    };
  }

  return { verifyLocal, verifyRemote };
}
