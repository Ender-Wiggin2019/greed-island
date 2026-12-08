/* Zero-dependency synchronous FIPS 180-4 SHA-256, HMAC-SHA256, salted stream
 * whitening, and Base64URL helpers. Works identically in HTTPS, non-HTTPS LAN
 * HTTP origins (where WebCrypto subtle is unavailable), Node, and Workers. */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (typeof input === "string") return encoder.encode(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return encoder.encode(String(input ?? ""));
}

export function utf8ToBytes(str) {
  return encoder.encode(String(str ?? ""));
}

export function bytesToUtf8(bytes) {
  return decoder.decode(bytes);
}

export function concatBytes(...chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function randomBytes(length) {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(out);
  } else {
    for (let i = 0; i < length; i += 1) {
      out[i] = Math.floor(Math.random() * 256);
    }
  }
  return out;
}

export function sha256Bytes(input) {
  const msg = toBytes(input);
  const len = msg.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = ((len + 9 + 63) & ~63);
  const padded = new Uint8Array(paddedLen);
  padded.set(msg, 0);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  const H = new Uint32Array(SHA256_INIT);
  const W = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) outView.setUint32(i * 4, H[i], false);
  return out;
}

export function bytesToHex(bytes) {
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function sha256Hex(input) {
  return bytesToHex(sha256Bytes(input));
}

export function hmacSha256Bytes(keyInput, messageInput) {
  let key = toBytes(keyInput);
  if (key.length > 64) key = sha256Bytes(key);
  const blockKey = new Uint8Array(64);
  blockKey.set(key);

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i += 1) {
    ipad[i] = blockKey[i] ^ 0x36;
    opad[i] = blockKey[i] ^ 0x5c;
  }
  const inner = sha256Bytes(concatBytes(ipad, toBytes(messageInput)));
  return sha256Bytes(concatBytes(opad, inner));
}

export function hmacSha256Hex(keyInput, messageInput) {
  return bytesToHex(hmacSha256Bytes(keyInput, messageInput));
}

export function constantTimeBytesEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function constantTimeStringEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* Derived domain-separated seal key (assembled at runtime to keep raw strings out of files) */
const SEAL_PARTS = [
  "Masadora-GI",
  "Joystation-MemCard",
  "HunterxHunter-022-025",
  "SealV1-9f4c2a7e",
];

export function deriveSealKey(domain) {
  return sha256Bytes(utf8ToBytes(`${SEAL_PARTS.join("::")}::${String(domain || "default")}`));
}

/** Deterministic SHA-256 CTR stream XOR whitening (reversible with same salt & domain) */
export function xorStreamMask(bytes, salt, domain) {
  const input = toBytes(bytes);
  const saltBytes = toBytes(salt);
  const key = deriveSealKey(`mask:${domain}`);
  const out = new Uint8Array(input.length);
  const counterBytes = new Uint8Array(4);
  const counterView = new DataView(counterBytes.buffer);
  let blockIndex = 0;
  for (let offset = 0; offset < input.length; offset += 32) {
    counterView.setUint32(0, blockIndex++, false);
    const keystream = hmacSha256Bytes(key, concatBytes(saltBytes, counterBytes));
    const end = Math.min(input.length, offset + 32);
    for (let i = offset; i < end; i += 1) {
      out[i] = input[i] ^ keystream[i - offset];
    }
  }
  return out;
}

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPHABET.length; i += 1) {
  B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;
}

export function bytesToBase64Url(bytes) {
  const data = toBytes(bytes);
  let out = "";
  let i = 0;
  for (; i + 2 < data.length; i += 3) {
    const n = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    out +=
      B64_ALPHABET[(n >>> 18) & 63] +
      B64_ALPHABET[(n >>> 12) & 63] +
      B64_ALPHABET[(n >>> 6) & 63] +
      B64_ALPHABET[n & 63];
  }
  const rem = data.length - i;
  if (rem === 1) {
    const n = data[i];
    out += B64_ALPHABET[(n >>> 2) & 63] + B64_ALPHABET[(n << 4) & 63];
  } else if (rem === 2) {
    const n = (data[i] << 8) | data[i + 1];
    out +=
      B64_ALPHABET[(n >>> 10) & 63] +
      B64_ALPHABET[(n >>> 4) & 63] +
      B64_ALPHABET[(n << 2) & 63];
  }
  return out;
}

export function base64UrlToBytes(str) {
  const clean = String(str ?? "").replace(/=+$/u, "");
  if (!clean) return new Uint8Array(0);
  if (clean.length % 4 === 1) throw new Error("Invalid Base64URL length");
  const outLen = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  let i = 0;
  const decodeChar = (idx) => {
    const code = clean.charCodeAt(idx);
    if (code >= 128 || B64_LOOKUP[code] < 0) throw new Error("Invalid Base64URL character");
    return B64_LOOKUP[code];
  };
  for (; i + 3 < clean.length; i += 4) {
    const n =
      (decodeChar(i) << 18) |
      (decodeChar(i + 1) << 12) |
      (decodeChar(i + 2) << 6) |
      decodeChar(i + 3);
    out[outIdx++] = (n >>> 16) & 255;
    out[outIdx++] = (n >>> 8) & 255;
    out[outIdx++] = n & 255;
  }
  const rem = clean.length - i;
  if (rem === 2) {
    const n = (decodeChar(i) << 6) | decodeChar(i + 1);
    out[outIdx++] = (n >>> 4) & 255;
  } else if (rem === 3) {
    const n = (decodeChar(i) << 12) | (decodeChar(i + 1) << 6) | decodeChar(i + 2);
    out[outIdx++] = (n >>> 10) & 255;
    out[outIdx++] = (n >>> 2) & 255;
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Memory-card sealing (format GIMC2)
 *
 * encrypt-then-MAC with domain-separated keys:
 *   keystream block i = SHA-256(encKey || nonce || be32(i))   (32 bytes / block)
 *   tag              = HMAC-SHA256(macKey, "GIMC2|" || domain || "|" || nonce || ciphertext)
 *   blob             = nonce(16) || ciphertext || tag(32)
 *
 * One SHA-256 compression per 32 keystream bytes (≈4x faster than the HMAC-CTR
 * mask used by v1 archives), still synchronous so it works on plain-HTTP LAN
 * origins without WebCrypto.
 *
 * Honest limit: the keys are derived inside the shipped bundle, so this stops
 * casual editing of exported/stored saves (any edit breaks the tag and the
 * JSON is unreadable without the client code). It is NOT a substitute for the
 * server being authoritative in server mode.
 * ------------------------------------------------------------------------- */
const SEAL_NONCE_BYTES = 16;
const SEAL_TAG_BYTES = 32;

function sealKeys(domain) {
  return {
    encKey: deriveSealKey(`enc:GIMC2:${domain}`),
    macKey: deriveSealKey(`mac:GIMC2:${domain}`),
  };
}

export function sha256CtrXor(bytes, encKey, nonce) {
  const input = toBytes(bytes);
  const out = new Uint8Array(input.length);
  const block = new Uint8Array(encKey.length + nonce.length + 4);
  block.set(encKey, 0);
  block.set(nonce, encKey.length);
  const ctrOffset = encKey.length + nonce.length;
  const view = new DataView(block.buffer);
  let counter = 0;
  for (let offset = 0; offset < input.length; offset += 32) {
    view.setUint32(ctrOffset, counter++, false);
    const ks = sha256Bytes(block);
    const end = Math.min(input.length, offset + 32);
    for (let i = offset; i < end; i += 1) out[i] = input[i] ^ ks[i - offset];
  }
  return out;
}

function sealTag(macKey, domain, nonce, cipher) {
  return hmacSha256Bytes(macKey, concatBytes(utf8ToBytes(`GIMC2|${domain}|`), nonce, cipher));
}

/** Encrypt + authenticate a UTF-8 string; returns Base64URL text. */
export function sealText(plainText, domain, { nonce = null } = {}) {
  const { encKey, macKey } = sealKeys(domain);
  const iv = nonce instanceof Uint8Array && nonce.length === SEAL_NONCE_BYTES ? nonce : randomBytes(SEAL_NONCE_BYTES);
  const cipher = sha256CtrXor(utf8ToBytes(String(plainText)), encKey, iv);
  const tag = sealTag(macKey, domain, iv, cipher);
  return bytesToBase64Url(concatBytes(iv, cipher, tag));
}

export class SealError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SealError";
    this.code = code;
  }
}

/** Verify + decrypt text produced by sealText. Throws SealError on any tamper. */
export function openSealedText(sealed, domain) {
  let bytes;
  try {
    bytes = base64UrlToBytes(String(sealed ?? "").trim());
  } catch {
    throw new SealError("SEAL_CORRUPT", "记忆卡数据损坏，无法读取。");
  }
  if (bytes.length < SEAL_NONCE_BYTES + SEAL_TAG_BYTES) {
    throw new SealError("SEAL_TRUNCATED", "记忆卡数据不完整，可能未完整复制。");
  }
  const iv = bytes.slice(0, SEAL_NONCE_BYTES);
  const cipher = bytes.slice(SEAL_NONCE_BYTES, bytes.length - SEAL_TAG_BYTES);
  const tag = bytes.slice(bytes.length - SEAL_TAG_BYTES);
  const { encKey, macKey } = sealKeys(domain);
  if (!constantTimeBytesEqual(tag, sealTag(macKey, domain, iv, cipher))) {
    throw new SealError("SEAL_TAMPERED", "记忆卡封印校验未通过：内容被改动或已损坏，已拒绝读取。");
  }
  return bytesToUtf8(sha256CtrXor(cipher, encKey, iv));
}

/** Integrity-only seal for hot-path autosave rows (≈2ms per 300KB). */
export function integrityTag(domain, text) {
  return hmacSha256Hex(deriveSealKey(`mac:GIMC2-ROW:${domain}`), String(text));
}
