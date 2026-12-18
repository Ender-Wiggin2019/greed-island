import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import {
  BILIBILI_TOY_ISSUER,
  BilibiliIdentityError,
  createBilibiliIdentityVerifier,
} from "./bilibili-identity.mjs";

function b64u(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function makeEs256Jwt(privateKey, header, payload) {
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(payload));
  const sig = cryptoSign("sha256", Buffer.from(`${h}.${p}`, "utf8"), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${h}.${p}.${b64u(sig)}`;
}

test("Bilibili identity verifier validates ES256 JWKS tokens, rejects tampering/expiry/aud, and blocks jti replay", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k-2026", use: "sig", alg: "ES256" };
  const nowMs = 1_766_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);

  const verifier = createBilibiliIdentityVerifier({
    toyId: "900123",
    staticJwks: [jwk],
    now: () => nowMs,
  });

  const validJwt = makeEs256Jwt(
    privateKey,
    { alg: "ES256", typ: "JWT", kid: "k-2026" },
    {
      iss: BILIBILI_TOY_ISSUER,
      aud: "toy:900123",
      sub: "toy_open_abc123",
      iat: nowSec - 10,
      exp: nowSec + 600,
      jti: "jti-unique-1",
    },
  );

  const ok = await verifier.verifyLocal(validJwt);
  assert.equal(ok.valid, true);
  assert.equal(ok.toyOpenId, "toy_open_abc123");

  // Replaying same jti is blocked
  await assert.rejects(
    () => verifier.verifyLocal(validJwt),
    (err) => err instanceof BilibiliIdentityError && err.code === "TOKEN_REPLAY",
  );

  // Wrong aud rejected
  const wrongAud = makeEs256Jwt(
    privateKey,
    { alg: "ES256", kid: "k-2026" },
    { iss: BILIBILI_TOY_ISSUER, aud: "toy:OTHER", sub: "u1", exp: nowSec + 600, jti: "jti-2" },
  );
  await assert.rejects(
    () => verifier.verifyLocal(wrongAud),
    (err) => err?.code === "TOKEN_AUD",
  );

  // Expired token rejected
  const expired = makeEs256Jwt(
    privateKey,
    { alg: "ES256", kid: "k-2026" },
    { iss: BILIBILI_TOY_ISSUER, aud: "toy:900123", sub: "u1", exp: nowSec - 120, jti: "jti-3" },
  );
  await assert.rejects(
    () => verifier.verifyLocal(expired),
    (err) => err?.code === "TOKEN_EXPIRED",
  );

  // Tampered payload rejected
  const segs = validJwt.split(".");
  segs[1] = b64u(JSON.stringify({ iss: BILIBILI_TOY_ISSUER, aud: "toy:900123", sub: "attacker", exp: nowSec + 600, jti: "jti-4" }));
  await assert.rejects(
    () => verifier.verifyLocal(segs.join(".")),
    (err) => err?.code === "TOKEN_INVALID_SIG",
  );
});

test("Bilibili identity verifier supports remote verify endpoint fallback", async () => {
  const verifier = createBilibiliIdentityVerifier({
    toyId: "900123",
    fetchImpl: async (url) => {
      assert.match(url, /id=900123/);
      assert.match(url, /token=sample-jwt/);
      return {
        ok: true,
        status: 200,
        json: async () => ({ code: 0, data: { valid: true, toy_open_id: "open_remote_77" } }),
      };
    },
  });

  const res = await verifier.verifyRemote("sample-jwt");
  assert.deepEqual(res, { valid: true, toyOpenId: "open_remote_77" });
});
