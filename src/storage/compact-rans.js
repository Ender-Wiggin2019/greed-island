/* Zero-dependency synchronous 32-bit rANS (Range Asymmetric Numeral Systems)
 * entropy codec + hypergeometric combinatorial bitmap primitives.
 *
 * Works identically in browsers (including iOS Safari and plain-HTTP LAN),
 * Node.js, and Cloudflare Workers (no Buffer, no WebCrypto, no async streams).
 *
 * Math invariants (M = 4096 = 2^12, L = 2^20, byte renorm b = 256):
 *   - State `x` strictly stays in [2^20, 2^28 - 1] (always positive < 2^28).
 *   - Exact bit-level invertibility; decoding finishes iff `x === RANS_L` and
 *     all input bytes are consumed (`pos === bytes.length`).
 */

import { bytesToUtf8, utf8ToBytes } from "./crypto-seal.js";
import { CompactCodecError, lzCompress, lzDecompress } from "./compact-lz.js";

const RANS_BITS = 12;
export const RANS_SCALE = 1 << RANS_BITS; // 4096
const RANS_MASK = RANS_SCALE - 1;
const RANS_L = 1 << 20; // 1_048_576
const RANS_MAX_X = RANS_L * 256; // 2^28
const RANS_RENORM_UNIT = (RANS_L >>> RANS_BITS) * 256; // 65536
const MAX_VARUINT_DIGITS = 19; // 8^18 > 2^53 - 1
const MAX_COMPACT_STRING_LEN = 4096;
const EPOCH_2025_SEC = 1735689600; // 2025-01-01T00:00:00Z
const EPOCH_2025_DAY_MS = EPOCH_2025_SEC * 1000;
const REL_SEC_WINDOW = 1 << 30; // ~34 years from 2025

export class RansCodecError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RansCodecError";
    this.code = code;
  }
}

/**
 * Builds a normalized 12-bit static rANS probability table from relative weights.
 * Every symbol is guaranteed freq >= 1 and sum(freqs) === RANS_SCALE (4096).
 */
export function createRansModel(weights) {
  if (!Array.isArray(weights) || weights.length === 0 || weights.length > 256) {
    throw new RansCodecError("RANS_BAD_MODEL", "Invalid rANS model size.");
  }
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const w = Number(weights[i]);
    if (!Number.isFinite(w) || w <= 0) {
      throw new RansCodecError("RANS_BAD_MODEL", "Invalid rANS model weight.");
    }
    sum += w;
  }
  const freqs = new Uint16Array(weights.length);
  let total = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const f = Math.max(1, Math.floor((weights[i] / sum) * RANS_SCALE));
    freqs[i] = f;
    total += f;
  }
  let diff = RANS_SCALE - total;
  let idx = 0;
  while (diff > 0) {
    freqs[idx % freqs.length] += 1;
    diff -= 1;
    idx += 1;
  }
  while (diff < 0) {
    const slot = idx % freqs.length;
    if (freqs[slot] > 1) {
      freqs[slot] -= 1;
      diff += 1;
    }
    idx += 1;
  }
  const cum = new Uint16Array(freqs.length + 1);
  for (let i = 0; i < freqs.length; i += 1) {
    cum[i + 1] = cum[i] + freqs[i];
  }
  const symTable = new Uint8Array(RANS_SCALE);
  for (let s = 0; s < freqs.length; s += 1) {
    for (let x = cum[s]; x < cum[s + 1]; x += 1) {
      symTable[x] = s;
    }
  }
  return Object.freeze({ size: freqs.length, freqs, cum, symTable });
}

const UNIFORM_MODEL_CACHE = new Map();

export function getUniformModel(range) {
  const n = Math.floor(Number(range));
  if (n < 2 || n > 256) {
    throw new RansCodecError("RANS_BAD_RANGE", `Uniform rANS range out of bounds: ${range}`);
  }
  let model = UNIFORM_MODEL_CACHE.get(n);
  if (!model) {
    model = createRansModel(new Array(n).fill(1));
    UNIFORM_MODEL_CACHE.set(n, model);
  }
  return model;
}

// Skewed 4-bit continuation digit model (0..7 final, 8..15 continue).
const VARUINT_MODEL = createRansModel([
  28, 18, 12, 9, 7, 6, 5, 4,
  24, 16, 12, 10, 9, 8, 7, 6,
]);

export class RansEncoder {
  constructor() {
    this._starts = [];
    this._freqs = [];
  }

  _push(start, freq) {
    this._starts.push(start);
    this._freqs.push(freq);
  }

  putSymbol(sym, model) {
    const s = Math.floor(Number(sym));
    if (s < 0 || s >= model.size) {
      throw new RansCodecError("RANS_RANGE", `Symbol ${sym} out of range [0, ${model.size - 1}].`);
    }
    this._push(model.cum[s], model.freqs[s]);
  }

  putBit(bit, p1 = 2048) {
    const clampedP1 = Math.max(1, Math.min(RANS_SCALE - 1, Math.floor(p1)));
    const p0 = RANS_SCALE - clampedP1;
    if (bit) this._push(p0, clampedP1);
    else this._push(0, p0);
  }

  putUniform(val, range) {
    const r = Math.floor(Number(range));
    const v = Math.floor(Number(val));
    if (r <= 1) {
      if (v !== 0) throw new RansCodecError("RANS_RANGE", `Uniform value ${val} out of [0, 0].`);
      return;
    }
    if (v < 0 || v >= r) {
      throw new RansCodecError("RANS_RANGE", `Uniform value ${val} out of [0, ${r - 1}].`);
    }
    if (r <= 256) {
      this.putSymbol(v, getUniformModel(r));
      return;
    }
    const hiRange = Math.ceil(r / 256);
    const hi = Math.floor(v / 256);
    const lo = v - hi * 256;
    const loRange = hi === hiRange - 1 ? ((r - 1) % 256) + 1 : 256;
    this.putUniform(hi, hiRange);
    this.putUniform(lo, loRange);
  }

  /** Encodes any non-negative safe integer [0 .. Number.MAX_SAFE_INTEGER]. */
  putVarUInt(value) {
    let n = Math.floor(Number(value));
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new RansCodecError("RANS_RANGE", `Invalid varUInt value: ${value}`);
    }
    while (n >= 8) {
      this.putSymbol(8 + (n % 8), VARUINT_MODEL);
      n = Math.floor(n / 8);
    }
    this.putSymbol(n, VARUINT_MODEL);
  }

  /** Encodes any signed safe integer via sign + magnitude (supports full 53-bit range). */
  putSignedInt(value) {
    const n = Math.floor(Number(value));
    if (!Number.isSafeInteger(n)) {
      throw new RansCodecError("RANS_RANGE", `Invalid signed int value: ${value}`);
    }
    if (n === 0) {
      this.putBit(0, 1600);
      return;
    }
    this.putBit(1, 1600);
    this.putBit(n < 0 ? 1 : 0, 2048);
    this.putVarUInt(Math.abs(n) - 1);
  }

  /**
   * Hypergeometric combinatorial bitmap: achieves exact log2(C(N, k)) bits for
   * ANY subset cardinality k in [0..N], with 0 extra bits for empty or full sets.
   */
  putIndexSet(sortedUniqueIndices, totalN) {
    const n = Math.floor(Number(totalN));
    const list = sortedUniqueIndices;
    const k = list.length;
    this.putUniform(k, n + 1);
    if (k === 0 || k === n) return;
    let listPos = 0;
    let rem = k;
    for (let i = 0; i < n; i += 1) {
      const left = n - i;
      if (rem === 0 || rem === left) break;
      const p1 = Math.max(1, Math.min(RANS_SCALE - 1, Math.round((rem / left) * RANS_SCALE)));
      const hit = listPos < k && list[listPos] === i;
      this.putBit(hit, p1);
      if (hit) {
        listPos += 1;
        rem -= 1;
      }
    }
  }

  /** Encodes an absolute millisecond anchor timestamp losslessly. */
  putAnchorMs(anchorMs) {
    const safe = Math.floor(Number(anchorMs) || 0);
    if (safe === 0) {
      this.putBit(0, 3800);
      return;
    }
    this.putBit(1, 3800);
    const sec = Math.floor(safe / 1000);
    const subMs = safe - sec * 1000;
    const inWindow = sec >= EPOCH_2025_SEC && sec < EPOCH_2025_SEC + REL_SEC_WINDOW;
    this.putBit(inWindow, 3900);
    if (inWindow) {
      const off = sec - EPOCH_2025_SEC;
      this.putUniform((off >>> 24) & 0x3f, 64);
      this.putUniform((off >>> 16) & 0xff, 256);
      this.putUniform((off >>> 8) & 0xff, 256);
      this.putUniform(off & 0xff, 256);
    } else {
      this.putVarUInt(sec);
    }
    this.putBit(subMs > 0, 1200);
    if (subMs > 0) this.putUniform(subMs, 1000);
  }

  /**
   * Encodes an optional millisecond timestamp relative to `anchorMs`, 100% exact
   * to the millisecond. Whole-second deltas spend 0 sub-ms bits!
   * `mode`: "nullable" (null | number) or "zeroable" (0 | positive number).
   */
  putRelativeTimestamp(tsMs, anchorMs, { nullable = true, preferPast = true } = {}) {
    const isEmpty = nullable ? tsMs == null : !(Number(tsMs) > 0);
    if (isEmpty) {
      this.putBit(0, 2048);
      return;
    }
    const val = Math.floor(Number(tsMs));
    this.putBit(1, 2048);
    if (nullable && val === 0) {
      this.putBit(1, 300); // explicit 0 distinct from null
      return;
    }
    if (nullable) this.putBit(0, 300);
    const diff = preferPast ? anchorMs - val : val - anchorMs;
    const isExpectedSign = diff >= 0;
    this.putBit(isExpectedSign, 3600);
    const absDiff = Math.abs(diff);
    const absSec = Math.floor(absDiff / 1000);
    const subMs = absDiff - absSec * 1000;
    this.putVarUInt(absSec);
    this.putBit(subMs > 0, 1000);
    if (subMs > 0) this.putUniform(subMs, 1000);
  }

  /** Encodes a YYYY-MM-DD date string as a day offset from 2025-01-01 (lossless fallback). */
  putYmdDate(ymd) {
    if (!ymd) {
      this.putUniform(0, 3);
      return;
    }
    const str = String(ymd);
    if (/^\d{4}-\d{2}-\d{2}$/u.test(str)) {
      const parsed = Date.parse(`${str}T00:00:00Z`);
      if (Number.isFinite(parsed)) {
        const dayOff = Math.round((parsed - EPOCH_2025_DAY_MS) / 86_400_000);
        // Verify canonical round-trip before using compact date representation
        const check = new Date(EPOCH_2025_DAY_MS + dayOff * 86_400_000).toISOString().slice(0, 10);
        if (check === str && dayOff >= -3650 && dayOff <= 36500) {
          this.putUniform(1, 3);
          this.putSignedInt(dayOff);
          return;
        }
      }
    }
    this.putUniform(2, 3);
    this.putString(str);
  }

  /**
   * Compact lossless string encoder: CJK Unified Ideographs (U+4E00..U+9FFF)
   * use ~14.4 bits/char (40% smaller than UTF-8), ASCII uses 7 bits/char, and
   * any other UTF-16 code unit (including emoji surrogate pairs) round-trips losslessly.
   */
  putString(str) {
    const s = String(str ?? "");
    if (s.length > MAX_COMPACT_STRING_LEN) {
      throw new RansCodecError("RANS_OVERFLOW", "String exceeds compact codec limit.");
    }
    this.putVarUInt(s.length);
    for (let i = 0; i < s.length; i += 1) {
      const cp = s.charCodeAt(i);
      if (cp >= 0x4e00 && cp <= 0x9fff) {
        this.putBit(1, 2800);
        this.putUniform(cp - 0x4e00, 0x9fff - 0x4e00 + 1);
      } else if (cp < 128) {
        this.putBit(0, 2800);
        this.putBit(1, 3200);
        this.putUniform(cp, 128);
      } else {
        this.putBit(0, 2800);
        this.putBit(0, 3200);
        this.putUniform(cp >>> 8, 256);
        this.putUniform(cp & 0xff, 256);
      }
    }
  }

  putBytes(bytes) {
    const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.putVarUInt(src.length);
    for (let i = 0; i < src.length; i += 1) {
      this.putUniform(src[i], 256);
    }
  }

  /** Finalizes the rANS stream into a compact Uint8Array. */
  finish() {
    let x = RANS_L;
    const rev = [];
    const starts = this._starts;
    const freqs = this._freqs;
    for (let i = starts.length - 1; i >= 0; i -= 1) {
      const start = starts[i];
      const freq = freqs[i];
      const maxX = RANS_RENORM_UNIT * freq;
      while (x >= maxX) {
        rev.push(x & 0xff);
        x = Math.floor(x / 256);
      }
      x = Math.floor(x / freq) * RANS_SCALE + (x % freq) + start;
    }
    rev.push(x & 0xff, (x >>> 8) & 0xff, (x >>> 16) & 0xff, (x >>> 24) & 0xff);
    const out = new Uint8Array(rev.length);
    for (let i = 0; i < rev.length; i += 1) {
      out[i] = rev[rev.length - 1 - i];
    }
    return out;
  }
}

export class RansDecoder {
  constructor(bytes) {
    const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (src.length < 4) {
      throw new RansCodecError("RANS_TRUNCATED", "rANS 数据长度不足。");
    }
    this._bytes = src;
    this._pos = 4;
    this._x = (((src[0] << 24) | (src[1] << 16) | (src[2] << 8) | src[3]) >>> 0);
    if (this._x < RANS_L || this._x >= RANS_MAX_X) {
      throw new RansCodecError("RANS_CORRUPT", "rANS 初始状态异常。");
    }
  }

  _renorm() {
    while (this._x < RANS_L) {
      if (this._pos >= this._bytes.length) {
        throw new RansCodecError("RANS_TRUNCATED", "rANS 数据提前截断。");
      }
      this._x = this._x * 256 + this._bytes[this._pos++];
    }
  }

  getSymbol(model) {
    const slot = this._x & RANS_MASK;
    const s = model.symTable[slot];
    this._x = model.freqs[s] * (this._x >>> RANS_BITS) + slot - model.cum[s];
    this._renorm();
    return s;
  }

  getBit(p1 = 2048) {
    const clampedP1 = Math.max(1, Math.min(RANS_SCALE - 1, Math.floor(p1)));
    const p0 = RANS_SCALE - clampedP1;
    const slot = this._x & RANS_MASK;
    if (slot < p0) {
      this._x = p0 * (this._x >>> RANS_BITS) + slot;
      this._renorm();
      return false;
    }
    this._x = clampedP1 * (this._x >>> RANS_BITS) + (slot - p0);
    this._renorm();
    return true;
  }

  getUniform(range) {
    const r = Math.floor(Number(range));
    if (r <= 1) return 0;
    if (r <= 256) return this.getSymbol(getUniformModel(r));
    const hiRange = Math.ceil(r / 256);
    const hi = this.getUniform(hiRange);
    const loRange = hi === hiRange - 1 ? ((r - 1) % 256) + 1 : 256;
    const lo = this.getUniform(loRange);
    return hi * 256 + lo;
  }

  getVarUInt(maxValue = Number.MAX_SAFE_INTEGER) {
    let val = 0;
    let mult = 1;
    for (let i = 0; i < MAX_VARUINT_DIGITS; i += 1) {
      const s = this.getSymbol(VARUINT_MODEL);
      if (s < 8) {
        const result = val + s * mult;
        if (!Number.isSafeInteger(result) || result < 0 || result > maxValue) {
          throw new RansCodecError("RANS_OUT_OF_BOUNDS", "rANS 变长整数越界。");
        }
        return result;
      }
      val += (s - 8) * mult;
      mult *= 8;
    }
    throw new RansCodecError("RANS_CORRUPT", "rANS 变长整数异常。");
  }

  getSignedInt() {
    if (!this.getBit(1600)) return 0;
    const neg = this.getBit(2048);
    const mag = this.getVarUInt() + 1;
    return neg ? -mag : mag;
  }

  getIndexSet(totalN) {
    const n = Math.floor(Number(totalN));
    const k = this.getUniform(n + 1);
    const out = [];
    if (k === 0) return out;
    if (k === n) {
      for (let i = 0; i < n; i += 1) out.push(i);
      return out;
    }
    let rem = k;
    for (let i = 0; i < n; i += 1) {
      const left = n - i;
      if (rem === 0) break;
      if (rem === left) {
        for (let j = i; j < n; j += 1) out.push(j);
        break;
      }
      const p1 = Math.max(1, Math.min(RANS_SCALE - 1, Math.round((rem / left) * RANS_SCALE)));
      if (this.getBit(p1)) {
        out.push(i);
        rem -= 1;
      }
    }
    return out;
  }

  getAnchorMs() {
    if (!this.getBit(3800)) return 0;
    const inWindow = this.getBit(3900);
    let sec;
    if (inWindow) {
      const b3 = this.getUniform(64);
      const b2 = this.getUniform(256);
      const b1 = this.getUniform(256);
      const b0 = this.getUniform(256);
      sec = EPOCH_2025_SEC + (((b3 << 24) | (b2 << 16) | (b1 << 8) | b0) >>> 0);
    } else {
      sec = this.getVarUInt(Math.floor(Number.MAX_SAFE_INTEGER / 1000));
    }
    const hasSubMs = this.getBit(1200);
    const subMs = hasSubMs ? this.getUniform(1000) : 0;
    return sec * 1000 + subMs;
  }

  getRelativeTimestamp(anchorMs, { nullable = true, preferPast = true } = {}) {
    if (!this.getBit(2048)) return nullable ? null : 0;
    if (nullable && this.getBit(300)) return 0;
    const isExpectedSign = this.getBit(3600);
    const absSec = this.getVarUInt(Math.floor(Number.MAX_SAFE_INTEGER / 1000));
    const hasSubMs = this.getBit(1000);
    const subMs = hasSubMs ? this.getUniform(1000) : 0;
    const absDiff = absSec * 1000 + subMs;
    const diff = isExpectedSign ? absDiff : -absDiff;
    const value = preferPast ? anchorMs - diff : anchorMs + diff;
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RansCodecError("RANS_OUT_OF_BOUNDS", "rANS 时间戳越界。");
    }
    return value;
  }

  getYmdDate() {
    const mode = this.getUniform(3);
    if (mode === 0) return null;
    if (mode === 1) {
      const dayOff = this.getSignedInt();
      if (dayOff < -3650 || dayOff > 36500) {
        throw new RansCodecError("RANS_OUT_OF_BOUNDS", "rANS 日期越界。");
      }
      return new Date(EPOCH_2025_DAY_MS + dayOff * 86_400_000).toISOString().slice(0, 10);
    }
    return this.getString();
  }

  getString(maxLen = MAX_COMPACT_STRING_LEN) {
    const len = this.getVarUInt(maxLen);
    if (len === 0) return "";
    let out = "";
    for (let i = 0; i < len; i += 1) {
      let code;
      if (this.getBit(2800)) {
        code = 0x4e00 + this.getUniform(0x9fff - 0x4e00 + 1);
      } else if (this.getBit(3200)) {
        code = this.getUniform(128);
      } else {
        const hi = this.getUniform(256);
        const lo = this.getUniform(256);
        code = (hi << 8) | lo;
      }
      out += String.fromCharCode(code);
    }
    return out;
  }

  getBytes(maxLen = 512_000) {
    const len = this.getVarUInt(maxLen);
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      out[i] = this.getUniform(256);
    }
    return out;
  }

  /** Asserts exact EOF: final rANS state must return to RANS_L with zero unread bytes. */
  assertFinished() {
    if (this._pos !== this._bytes.length || this._x !== RANS_L) {
      throw new RansCodecError("RANS_TRAILING", "rANS 解码结束校验失败，数据不完整或含多余字节。");
    }
  }
}

/**
 * Unified lossless auxiliary blob compressor (used for rare overflow residual patches):
 * automatically selects LZ77 only when strictly smaller than raw UTF-8/bytes.
 */
export function compressAuxBlob(bytes) {
  const src = bytes instanceof Uint8Array ? bytes : utf8ToBytes(String(bytes ?? ""));
  const lz = lzCompress(src);
  const useLz = lz.length < src.length;
  const payload = useLz ? lz : src;
  const out = new Uint8Array(1 + payload.length);
  out[0] = useLz ? 1 : 0;
  out.set(payload, 1);
  return out;
}

export function decompressAuxBlob(bytes, { maxBytes = 400_000 } = {}) {
  const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (src.length < 1) {
    throw new RansCodecError("RANS_TRUNCATED", "扩展压缩数据不完整。");
  }
  const mode = src[0];
  const body = src.slice(1);
  if (mode === 0) {
    if (body.length > maxBytes) {
      throw new RansCodecError("RANS_OVERFLOW", "扩展数据超出允许上限。");
    }
    return body;
  }
  if (mode === 1) {
    try {
      return lzDecompress(body, { maxBytes });
    } catch (err) {
      if (err instanceof CompactCodecError) {
        throw new RansCodecError("RANS_CORRUPT", "扩展压缩数据受损。");
      }
      throw err;
    }
  }
  throw new RansCodecError("RANS_CORRUPT", "扩展压缩模式异常。");
}

export function compressAuxJson(obj) {
  return compressAuxBlob(utf8ToBytes(JSON.stringify(obj)));
}

export function decompressAuxJson(bytes, { maxBytes = 400_000 } = {}) {
  const plain = decompressAuxBlob(bytes, { maxBytes });
  return JSON.parse(bytesToUtf8(plain), (key, value) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
    return value;
  });
}
