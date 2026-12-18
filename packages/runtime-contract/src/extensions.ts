/* ============================================================================
 * GREED ISLAND · MEMORY CODE EXTENSIONS (Opaque Multi-Backend Protocol)
 *
 * Allows any backend/platform (e.g. `bilibili`, `web`, `wechat`, `itch`) to
 * attach namespaced, tamper-protected extension payloads to GI2 Memory Codes
 * and .gi-save.json archives while keeping universal game progress 100%
 * interoperable across all platforms.
 *
 * Guarantees:
 *   1. Universal progress (cards, coins, Book!, stereo dex, duels, map...) is
 *      always identical across platforms.
 *   2. Unknown namespaces are preserved opaquely during import/export so a
 *      Bilibili save moved to standalone Web and back never loses Bilibili-only
 *      unlocks, claimed offers, or vouchers.
 *   3. Empty extensions serialize to `null` (ZERO overhead on GI2 codes).
 * ============================================================================ */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type ExtensionNamespacePayload = { [key: string]: JsonValue };
export type MemoryExtensionsMap = Record<string, ExtensionNamespacePayload>;

export interface MemoryExtensionInterpreter<TDecoded = ExtensionNamespacePayload> {
  readonly namespace: string;
  decode(raw: ExtensionNamespacePayload | null): TDecoded;
  encode(data: TDecoded): ExtensionNamespacePayload | null;
  merge?(localRaw: ExtensionNamespacePayload | null, incomingRaw: ExtensionNamespacePayload | null): ExtensionNamespacePayload | null;
}

const NAMESPACE_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_NAMESPACES = 16;
const MAX_DEPTH = 8;
const MAX_JSON_BYTES = 32_768;

function sanitizeJsonValue(value: unknown, depth = 0): JsonValue | undefined {
  if (depth > MAX_DEPTH) return undefined;
  if (value === null) return null;
  const t = typeof value;
  if (t === "boolean") return value as boolean;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : undefined;
  if (t === "string") return value as string;
  if (Array.isArray(value)) {
    const out: JsonValue[] = [];
    for (const item of value) {
      const clean = sanitizeJsonValue(item, depth + 1);
      if (clean !== undefined) out.push(clean);
    }
    return out;
  }
  if (t === "object") {
    const out: { [key: string]: JsonValue } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!k || FORBIDDEN_KEYS.has(k)) continue;
      const clean = sanitizeJsonValue(v, depth + 1);
      if (clean !== undefined) out[k] = clean;
    }
    return out;
  }
  return undefined;
}

export function isValidExtensionNamespace(namespace: unknown): namespace is string {
  return (
    typeof namespace === "string" &&
    NAMESPACE_RE.test(namespace) &&
    !FORBIDDEN_KEYS.has(namespace)
  );
}

/**
 * Validates and deep-clones a raw `extensions` map. Returns `null` if empty so
 * saves without extensions incur zero bytes in GI2 memory codes.
 */
export function sanitizeExtensions(raw: unknown): MemoryExtensionsMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: MemoryExtensionsMap = {};
  let count = 0;
  for (const [ns, payload] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidExtensionNamespace(ns)) continue;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) continue;
    if (count >= MAX_NAMESPACES) break;
    const clean = sanitizeJsonValue(payload, 1);
    if (!clean || typeof clean !== "object" || Array.isArray(clean)) continue;
    if (Object.keys(clean).length === 0) continue;
    out[ns] = clean;
    count += 1;
  }
  if (count === 0) return null;
  const serialized = JSON.stringify(out);
  if (serialized.length > MAX_JSON_BYTES) {
    throw new Error(`Memory extensions exceed max size (${serialized.length} > ${MAX_JSON_BYTES})`);
  }
  return out;
}

export function readExtensionNamespace<T = ExtensionNamespacePayload>(
  extensions: unknown,
  namespace: string,
  interpreter?: MemoryExtensionInterpreter<T>,
): T | null {
  const clean = sanitizeExtensions(extensions);
  const raw = clean && isValidExtensionNamespace(namespace) ? (clean[namespace] ?? null) : null;
  if (interpreter) return interpreter.decode(raw);
  return (raw as T | null) ?? null;
}

export function writeExtensionNamespace<T = ExtensionNamespacePayload>(
  extensions: unknown,
  namespace: string,
  value: T | null | undefined,
  interpreter?: MemoryExtensionInterpreter<T>,
): MemoryExtensionsMap | null {
  if (!isValidExtensionNamespace(namespace)) {
    throw new Error(`Invalid extension namespace: ${String(namespace)}`);
  }
  const base = sanitizeExtensions(extensions) ?? {};
  const encoded = value == null ? null : (interpreter ? interpreter.encode(value) : (value as unknown as ExtensionNamespacePayload));
  const cleanPayload = encoded ? sanitizeJsonValue(encoded, 1) : undefined;
  if (!cleanPayload || typeof cleanPayload !== "object" || Array.isArray(cleanPayload) || Object.keys(cleanPayload).length === 0) {
    delete base[namespace];
  } else {
    base[namespace] = cleanPayload;
  }
  return sanitizeExtensions(base);
}

/**
 * Merges extensions across an import or cross-platform restore:
 * - Incoming namespaces replace or merge with local ones via registered interpreters.
 * - `claimedOffers` maps inside any namespace are union-merged monotonically so
 *   already-claimed platform gifts cannot be double-claimed after round-tripping.
 * - Unknown namespaces from the incoming save are preserved opaquely.
 */
export function mergeExtensions(
  localRaw: unknown,
  incomingRaw: unknown,
  options: {
    preserveLocalUnknown?: boolean;
    interpreters?: ReadonlyMap<string, MemoryExtensionInterpreter<unknown>> | Record<string, MemoryExtensionInterpreter<unknown>>;
  } = {},
): MemoryExtensionsMap | null {
  const local = sanitizeExtensions(localRaw) ?? {};
  const incoming = sanitizeExtensions(incomingRaw) ?? {};
  const lookup = (ns: string): MemoryExtensionInterpreter<unknown> | undefined => {
    if (!options.interpreters) return undefined;
    if (options.interpreters instanceof Map) return options.interpreters.get(ns);
    return (options.interpreters as Record<string, MemoryExtensionInterpreter<unknown>>)[ns];
  };

  const keys = new Set<string>([
    ...Object.keys(incoming),
    ...(options.preserveLocalUnknown ? Object.keys(local) : []),
  ]);
  const merged: MemoryExtensionsMap = {};

  for (const ns of keys) {
    const l = local[ns] ?? null;
    const r = incoming[ns] ?? null;
    const interp = lookup(ns);
    if (interp?.merge) {
      const next = interp.merge(l, r);
      if (next && Object.keys(next).length > 0) merged[ns] = next;
      continue;
    }
    if (r && l) {
      // Default safe merge: incoming wins for fields, while `claimedOffers` stays monotonic union
      const next: ExtensionNamespacePayload = { ...r };
      const lc = l.claimedOffers;
      const rc = r.claimedOffers;
      if (lc && typeof lc === "object" && !Array.isArray(lc)) {
        next.claimedOffers = {
          ...lc,
          ...(rc && typeof rc === "object" && !Array.isArray(rc) ? rc : {}),
        };
      }
      merged[ns] = next;
    } else if (r) {
      merged[ns] = r;
    } else if (l && options.preserveLocalUnknown) {
      merged[ns] = l;
    }
  }

  return sanitizeExtensions(merged);
}

/** Standard shape used by platform reward/voucher extensions (interpretable by any backend). */
export interface PlatformVoucherExtension {
  v: 1;
  claimedOffers: Record<string, { claimedAt: number; rewards?: JsonValue }>;
  vouchers: Record<string, number>;
  cosmetics?: string[];
  meta?: Record<string, JsonValue>;
}

export function createStandardPlatformExtensionInterpreter(namespace: string): MemoryExtensionInterpreter<PlatformVoucherExtension> {
  return {
    namespace,
    decode(raw): PlatformVoucherExtension {
      const claimedOffers: PlatformVoucherExtension["claimedOffers"] = {};
      if (raw?.claimedOffers && typeof raw.claimedOffers === "object" && !Array.isArray(raw.claimedOffers)) {
        for (const [offerId, entry] of Object.entries(raw.claimedOffers)) {
          if (!offerId || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
          const claimedAt = Number((entry as Record<string, unknown>).claimedAt);
          claimedOffers[offerId] = {
            claimedAt: Number.isFinite(claimedAt) && claimedAt > 0 ? Math.floor(claimedAt) : 0,
            ...((entry as Record<string, unknown>).rewards !== undefined
              ? { rewards: (entry as Record<string, JsonValue>).rewards }
              : {}),
          };
        }
      }
      const vouchers: Record<string, number> = {};
      if (raw?.vouchers && typeof raw.vouchers === "object" && !Array.isArray(raw.vouchers)) {
        for (const [packId, rawCount] of Object.entries(raw.vouchers)) {
          const n = Math.floor(Number(rawCount) || 0);
          if (packId && n > 0) vouchers[packId] = Math.min(999, n);
        }
      }
      const cosmetics = Array.isArray(raw?.cosmetics)
        ? [...new Set(raw.cosmetics.map((x) => String(x || "").trim()).filter(Boolean))]
        : [];
      const meta = raw?.meta && typeof raw.meta === "object" && !Array.isArray(raw.meta)
        ? (raw.meta as Record<string, JsonValue>)
        : undefined;
      return {
        v: 1,
        claimedOffers,
        vouchers,
        ...(cosmetics.length > 0 ? { cosmetics } : {}),
        ...(meta ? { meta } : {}),
      };
    },
    encode(data): ExtensionNamespacePayload | null {
      const hasClaims = Object.keys(data.claimedOffers || {}).length > 0;
      const cleanVouchers: Record<string, number> = {};
      for (const [k, v] of Object.entries(data.vouchers || {})) {
        const n = Math.floor(Number(v) || 0);
        if (k && n > 0) cleanVouchers[k] = Math.min(999, n);
      }
      const hasVouchers = Object.keys(cleanVouchers).length > 0;
      const cosmetics = Array.isArray(data.cosmetics)
        ? [...new Set(data.cosmetics.map((x) => String(x || "").trim()).filter(Boolean))]
        : [];
      const hasMeta = Boolean(data.meta && Object.keys(data.meta).length > 0);
      if (!hasClaims && !hasVouchers && cosmetics.length === 0 && !hasMeta) return null;
      const out: ExtensionNamespacePayload = { v: 1 };
      if (hasClaims) out.claimedOffers = data.claimedOffers as unknown as JsonValue;
      if (hasVouchers) out.vouchers = cleanVouchers;
      if (cosmetics.length > 0) out.cosmetics = cosmetics;
      if (hasMeta && data.meta) out.meta = data.meta;
      return out;
    },
    merge(localRaw, incomingRaw) {
      const l = this.decode(localRaw);
      const r = this.decode(incomingRaw);
      const mergedVouchers: Record<string, number> = { ...r.vouchers };
      for (const [pid, n] of Object.entries(l.vouchers)) {
        if (mergedVouchers[pid] === undefined) mergedVouchers[pid] = n;
      }
      return this.encode({
        v: 1,
        claimedOffers: { ...l.claimedOffers, ...r.claimedOffers },
        vouchers: mergedVouchers,
        cosmetics: [...new Set([...(l.cosmetics ?? []), ...(r.cosmetics ?? [])])],
        meta: { ...(l.meta ?? {}), ...(r.meta ?? {}) },
      });
    },
  };
}
