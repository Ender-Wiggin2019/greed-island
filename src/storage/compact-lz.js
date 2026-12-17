/* Zero-dependency synchronous LZ77 byte codec for compact memory codes and
 * sealed save archives. Works identically across browsers (including iOS /
 * Safari / plain-HTTP LAN origins), Node, and Cloudflare Workers.
 *
 * Frame tokens:
 *   0xxxxxxx (0..127) : literal run of (token + 1) bytes (1..128)
 *   1lll dddd + dddddddd (+ varint extra len if lll == 7):
 *     distance = (((token & 0x0f) << 8) | nextByte) + 1  (1..4096)
 *     length   = lenCode + 3 (3..9), or 10 + varint if lenCode == 7
 */

const WINDOW_SIZE = 4096;
const HASH_BITS = 12;
const HASH_SIZE = 1 << HASH_BITS;
const HASH_MASK = HASH_SIZE - 1;
const MAX_CHAIN_STEPS = 64;
const MAX_MATCH_LEN = 264;
const DEFAULT_MAX_OUTPUT = 2_000_000;

export class CompactCodecError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CompactCodecError";
    this.code = code;
  }
}

export function lzCompress(input) {
  const src = input instanceof Uint8Array ? input : new Uint8Array(input);
  const n = src.length;
  if (n === 0) return new Uint8Array(0);

  const out = [];
  const head = new Int32Array(HASH_SIZE).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  let litStart = 0;

  const flushLiterals = (end) => {
    while (litStart < end) {
      const chunk = Math.min(128, end - litStart);
      out.push(chunk - 1);
      for (let k = 0; k < chunk; k += 1) {
        out.push(src[litStart + k]);
      }
      litStart += chunk;
    }
  };

  const hash3 = (p) => ((src[p] * 251 + src[p + 1] * 13 + src[p + 2]) & HASH_MASK);

  let i = 0;
  while (i < n) {
    let bestLen = 0;
    let bestDist = 0;

    if (i + 2 < n) {
      const h = hash3(i);
      let pos = head[h];
      prev[i] = pos;
      head[h] = i;

      let steps = 0;
      while (pos >= 0 && i - pos <= WINDOW_SIZE && steps < MAX_CHAIN_STEPS) {
        if (src[pos] === src[i] && src[pos + 1] === src[i + 1] && src[pos + 2] === src[i + 2]) {
          let len = 3;
          const maxLen = Math.min(n - i, MAX_MATCH_LEN);
          while (len < maxLen && src[pos + len] === src[i + len]) {
            len += 1;
          }
          if (len > bestLen) {
            bestLen = len;
            bestDist = i - pos;
            if (len >= 32) break;
          }
        }
        pos = prev[pos];
        steps += 1;
      }
    }

    if (bestLen >= 3) {
      flushLiterals(i);
      const distMinusOne = bestDist - 1;
      const lenCode = bestLen >= 10 ? 7 : bestLen - 3;
      out.push(0x80 | (lenCode << 4) | ((distMinusOne >>> 8) & 0x0f));
      out.push(distMinusOne & 0xff);
      if (lenCode === 7) {
        let extra = bestLen - 10;
        while (extra >= 0x80) {
          out.push((extra & 0x7f) | 0x80);
          extra = Math.floor(extra / 128);
        }
        out.push(extra & 0x7f);
      }
      for (let k = 1; k < bestLen && i + k + 2 < n; k += 1) {
        const hk = hash3(i + k);
        prev[i + k] = head[hk];
        head[hk] = i + k;
      }
      i += bestLen;
      litStart = i;
    } else {
      i += 1;
    }
  }

  flushLiterals(n);
  return new Uint8Array(out);
}

export function lzDecompress(input, { maxBytes = DEFAULT_MAX_OUTPUT } = {}) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const limit = Math.max(1, Math.floor(Number(maxBytes) || DEFAULT_MAX_OUTPUT));
  const out = [];
  let i = 0;

  while (i < data.length) {
    const token = data[i++];
    if ((token & 0x80) === 0) {
      const len = token + 1;
      if (i + len > data.length) {
        throw new CompactCodecError("LZ_TRUNCATED", "压缩数据不完整。");
      }
      if (out.length + len > limit) {
        throw new CompactCodecError("LZ_OVERFLOW", "压缩数据超出允许大小。");
      }
      for (let k = 0; k < len; k += 1) {
        out.push(data[i++]);
      }
    } else {
      if (i >= data.length) {
        throw new CompactCodecError("LZ_TRUNCATED", "压缩数据不完整。");
      }
      const lenCode = (token >>> 4) & 0x07;
      const dist = (((token & 0x0f) << 8) | data[i++]) + 1;
      let len = lenCode + 3;
      if (lenCode === 7) {
        let extra = 0;
        let shift = 0;
        let done = false;
        for (let b = 0; b < 4; b += 1) {
          if (i >= data.length) {
            throw new CompactCodecError("LZ_TRUNCATED", "压缩数据不完整。");
          }
          const byte = data[i++];
          extra += (byte & 0x7f) * Math.pow(2, shift);
          if ((byte & 0x80) === 0) {
            done = true;
            break;
          }
          shift += 7;
        }
        if (!done) {
          throw new CompactCodecError("LZ_CORRUPT", "压缩数据损坏。");
        }
        len = 10 + extra;
      }
      if (dist > out.length) {
        throw new CompactCodecError("LZ_CORRUPT", "压缩数据损坏。");
      }
      if (out.length + len > limit) {
        throw new CompactCodecError("LZ_OVERFLOW", "压缩数据超出允许大小。");
      }
      const start = out.length - dist;
      for (let k = 0; k < len; k += 1) {
        out.push(out[start + k]);
      }
    }
  }

  return new Uint8Array(out);
}
