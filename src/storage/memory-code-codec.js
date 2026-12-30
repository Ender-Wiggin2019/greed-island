/* Unified Lossless Memory Code v2 (subVersion = 2) Binary Serialization Engine.
 *
 * Architecture:
 *   1. Deterministic paired encode/decode sections over a single synchronous
 *      32-bit rANS entropy stream (`compact-rans.js`) backed by frozen
 *      append-only schema dictionaries (`memory-code-schema.js`).
 *   2. Hypergeometric combinatorial bitmaps for all card/registry subsets
 *      (exact log2(C(N, k)) bits regardless of sparsity).
 *   3. Cross-field predictive delta coding for `cardExp` (predicted from
 *      collection duplicate copies over the 110 growable cards, with automatic
 *      fallback to bounded direct mode when residuals are sparse).
 *   4. Millisecond-exact relative timestamps anchored to a single header clock.
 *   5. Universal Lossless Closure (Encode -> Reconstruct -> Minimal Residual Patch):
 *      After encoding the structured binary stream, the encoder reconstructs the
 *      decoded `bookState` via the exact same decoder and diffs it against the
 *      canonical input. Normal saves have ZERO residual (`hasOverflow = false`,
 *      0 extra bytes); any future unknown field, nested property, unknown enum,
 *      or in-flight match/battle is automatically captured into an LZ-compressed
 *      residual patch and merged back losslessly on decode.
 */

import { RISK_DICE_CHARGE, TORAEMON_POCKET } from "../game-rules.js";
import {
  compressAuxJson,
  createRansModel,
  decompressAuxJson,
  RansCodecError,
  RansDecoder,
  RansEncoder,
} from "./compact-rans.js";
import { CODEC_SCHEMA_V2 } from "./memory-code-schema.js";
import { sanitizeExtensions } from "@gi/runtime-contract/extensions";

const MAX_COINS = 10_000_000;
const MAX_COPIES_PER_VARIANT = 9999;
const MAX_LUCK = 100;
const MAX_PAID_PACKS = 1_000_000;
const MAX_EXP = 1_000_000;
const MAX_OVERFLOW_BYTES = 400_000;

// Domain-tuned static rANS probability models (baked into code -> 0 header bytes!)
const MODELS = Object.freeze({
  // Normal copy counts: 0->1, 1->2, 2->3, 3->4, 4->5, 5->6..7, 6->8..15, 7->16+
  normCopy: createRansModel([38, 22, 14, 10, 7, 5, 3, 1]),
  // Alt copy counts: 0->1, 1->2, 2->3, 3->4+
  altCopy: createRansModel([75, 16, 6, 3]),
  // cardExp copy-correlation residual: 0, +1, -1, +2, -2, +3, -3, escape
  expRes: createRansModel([72, 8, 5, 4, 3, 3, 2, 3]),
  // Direct cardExp fallback (0..18 + 19=escape)
  expDirect: createRansModel([20, 16, 12, 10, 9, 6, 5, 4, 5, 4, 3, 3, 5, 2, 2, 2, 2, 2, 14, 1]),
  // Sub-affix rank prior (A, S, SS)
  affixRank: createRansModel([52, 33, 15]),
  // Sub-affix unlocked count per affixed card: 0->1, 1->2, 2->3+
  affixCount: createRansModel([58, 38, 4]),
});

const NO_DIFF = Symbol("NO_DIFF");
const DEL_SENTINEL = "\u0000$GI_DEL$";
const REPL_KEY = "\u0000$GI_REPL$";

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isSafeNonNegInt(v, max = Number.MAX_SAFE_INTEGER) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function sameJsonValue(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!sameJsonValue(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || !sameJsonValue(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

function sameStringSet(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  const sa = new Set(a.map(String));
  const sb = new Set(b.map(String));
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

function sameAffixUnlockedSet(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const key = (u) => (isPlainObject(u) ? `${u.id}|${String(u.rank || "").toUpperCase()}` : "");
  const sa = new Set(a.map(key));
  const sb = new Set(b.map(key));
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

/**
 * Computes the minimal lossless patch `P` such that `applyResidualPatch(base, P)`
 * reproduces every key & value present in `target` (respecting canonical set-order
 * equivalence only for catalog sets & `v5Affixes[cid].unlocked`).
 */
export function computeResidualPatch(target, base, path = "") {
  if (Object.is(target, base)) return NO_DIFF;
  if (target === undefined) return NO_DIFF;

  // Set-order-invariant canonical arrays (matches GI2 v1 semantics!)
  if (
    path === ".catalogUnlocked" ||
    path === ".catalogAltUnlocked" ||
    path === ".catalogStereoUnlocked"
  ) {
    if (sameStringSet(target, base)) return NO_DIFF;
    return target;
  }
  if (path.startsWith(".v5Affixes.") && path.endsWith(".unlocked")) {
    if (sameAffixUnlockedSet(target, base)) return NO_DIFF;
    return target;
  }

  if (Array.isArray(target)) {
    return sameJsonValue(target, base) ? NO_DIFF : target;
  }
  if (isPlainObject(target)) {
    if (!isPlainObject(base)) {
      return { [REPL_KEY]: target };
    }
    const patch = {};
    let changed = false;
    for (const key of Object.keys(target)) {
      const tv = target[key];
      if (tv === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(base, key)) {
        patch[key] = tv;
        changed = true;
      } else {
        const sub = computeResidualPatch(tv, base[key], `${path}.${key}`);
        if (sub !== NO_DIFF) {
          patch[key] = sub;
          changed = true;
        }
      }
    }
    // Check keys present in `base` that are NOT in `target`:
    // At top-level (`path === ""`), partial input objects in tests may omit standard
    // empty default subsystems; inside nested records/maps (like `widgets`, `consumables`,
    // `records`, `custom`, `minigames`, `freePacks`, `spellsUsed`, `stock`, `v5Affixes`,
    // `cardExp`, `presets`), extra keys in `base` must be explicitly deleted.
    if (path !== "") {
      for (const key of Object.keys(base)) {
        if (base[key] === undefined) continue;
        if (!Object.prototype.hasOwnProperty.call(target, key) || target[key] === undefined) {
          patch[key] = DEL_SENTINEL;
          changed = true;
        }
      }
    }
    return changed ? patch : NO_DIFF;
  }
  // Primitive mismatch (or object replaced by primitive)
  if (isPlainObject(base)) {
    return { [REPL_KEY]: target };
  }
  return target;
}

export function applyResidualPatch(base, patch) {
  if (patch === undefined || patch === NO_DIFF) return base;
  if (isPlainObject(patch) && Object.prototype.hasOwnProperty.call(patch, REPL_KEY)) {
    return patch[REPL_KEY];
  }
  if (isPlainObject(patch) && isPlainObject(base)) {
    const out = { ...base };
    for (const [key, val] of Object.entries(patch)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (val === DEL_SENTINEL) {
        delete out[key];
      } else if (isPlainObject(val) && !Object.prototype.hasOwnProperty.call(val, REPL_KEY) && isPlainObject(out[key])) {
        out[key] = applyResidualPatch(out[key], val);
      } else if (isPlainObject(val) && Object.prototype.hasOwnProperty.call(val, REPL_KEY)) {
        out[key] = val[REPL_KEY];
      } else {
        out[key] = val;
      }
    }
    return out;
  }
  return patch;
}

function collectAnchorTimestamp(input, book) {
  const candidates = [];
  const push = (v) => {
    if (typeof v === "number" && Number.isSafeInteger(v) && v > 0) candidates.push(v);
  };
  push(input.coinAccrualAt);
  push(input.diceAccrualAt);
  if (book) {
    push(book.eventGauge?.waitingSince);
    push(book.altMeter?.lastAccrualAt);
    push(book.sleepClock?.lastActionAt);
    push(book.islandMap?.unlockedAt);
    if (isPlainObject(book.widgets)) {
      for (const w of Object.values(book.widgets)) {
        if (!isPlainObject(w)) continue;
        push(w.accrualAt);
        push(w.cooldownUntil);
        push(w.lastTriggeredAt);
        push(w.custom?.arriveAt);
        push(w.custom?.repairUntil);
      }
    }
    if (isPlainObject(book.designatedTrials?.records)) {
      for (const rec of Object.values(book.designatedTrials.records)) {
        if (!isPlainObject(rec)) continue;
        push(rec.discoveredAt);
        push(rec.lastFinishedAt);
      }
    }
    if (isPlainObject(book.consumables)) {
      for (const c of Object.values(book.consumables)) {
        if (isPlainObject(c)) push(c.repairDoneAt);
      }
    }
    if (Array.isArray(book.activeOverlays)) {
      for (const o of book.activeOverlays) {
        if (isPlainObject(o)) push(o.expiresAt);
      }
    }
    if (isPlainObject(book.vaults)) {
      for (const v of Object.values(book.vaults)) {
        if (isPlainObject(v)) push(v.anchor);
      }
    }
  }
  if (candidates.length === 0) return 0;
  let max = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    if (candidates[i] > max) max = candidates[i];
  }
  return max;
}

function writeCardExpSection(enc, schema, countsMap, ownedAnyIdx, cardExp) {
  const expMap = isPlainObject(cardExp) ? cardExp : {};
  const nonZeroAll = [];
  for (let i = 0; i < schema.COLLECTIBLE_IDS.length; i += 1) {
    const id = schema.COLLECTIBLE_IDS[i];
    const v = Math.floor(Number(expMap[id]) || 0);
    if (v > 0 && v <= MAX_EXP) nonZeroAll.push([i, id, v]);
  }
  enc.putBit(nonZeroAll.length > 0, 2200);
  if (nonZeroAll.length === 0) return;

  const ownedGrowable = schema.GROWABLE_SPECS.filter((g) => countsMap.has(g.id));
  const allInOwnedGrowable = nonZeroAll.every(
    ([, id]) => schema.GROWABLE_BY_ID.has(id) && countsMap.has(id),
  );

  if (allInOwnedGrowable && ownedGrowable.length > 0) {
    const residuals = ownedGrowable.map((g) => {
      const e = countsMap.get(g.id);
      const normalUnits = schema.subVersion >= 7 ? 2 : 1;
      const altUnits = schema.subVersion >= 7 ? 6 : 3;
      const pred = Math.min(g.maxExp, normalUnits * Math.max(0, e.normal - 1) + (e.normal > 0 ? altUnits * e.alt : altUnits * Math.max(0, e.alt - 1)));
      const actual = Math.floor(Number(expMap[g.id]) || 0);
      return actual - pred;
    });
    let zeroCount = 0;
    for (const r of residuals) if (r === 0) zeroCount += 1;
    if (zeroCount / residuals.length >= 0.45) {
      enc.putUniform(0, 3); // Mode 0: copy-correlated predictive residual
      for (const r of residuals) {
        if (r === 0) enc.putSymbol(0, MODELS.expRes);
        else if (r === 1) enc.putSymbol(1, MODELS.expRes);
        else if (r === -1) enc.putSymbol(2, MODELS.expRes);
        else if (r === 2) enc.putSymbol(3, MODELS.expRes);
        else if (r === -2) enc.putSymbol(4, MODELS.expRes);
        else if (r === 3) enc.putSymbol(5, MODELS.expRes);
        else if (r === -3) enc.putSymbol(6, MODELS.expRes);
        else {
          enc.putSymbol(7, MODELS.expRes);
          enc.putBit(r > 0, 2048);
          enc.putVarUInt(Math.abs(r) - 4);
        }
      }
      return;
    }
    enc.putUniform(1, 3); // Mode 1: bounded per-card maxExp over owned growable cards
    const nzPos = [];
    for (let i = 0; i < ownedGrowable.length; i += 1) {
      if (Math.floor(Number(expMap[ownedGrowable[i].id]) || 0) > 0) nzPos.push(i);
    }
    enc.putIndexSet(nzPos, ownedGrowable.length);
    for (const pos of nzPos) {
      const g = ownedGrowable[pos];
      const v = Math.floor(Number(expMap[g.id]) || 0);
      if (v <= g.maxExp) {
        enc.putUniform(v - 1, g.maxExp + 1);
      } else {
        enc.putUniform(g.maxExp, g.maxExp + 1);
        enc.putVarUInt(v - g.maxExp - 1);
      }
    }
    return;
  }

  enc.putUniform(2, 3); // Mode 2: general fallback across all 166 collectible cards
  enc.putIndexSet(nonZeroAll.map((x) => x[0]), schema.COLLECTIBLE_IDS.length);
  for (const [, , v] of nonZeroAll) {
    if (v <= 18) {
      enc.putSymbol(v, MODELS.expDirect);
    } else {
      enc.putSymbol(19, MODELS.expDirect);
      enc.putVarUInt(v - 19);
    }
  }
}

function readCardExpSection(dec, schema, countsMap) {
  const cardExp = {};
  if (!dec.getBit(2200)) return cardExp;
  const mode = dec.getUniform(3);
  if (mode === 0) {
    const ownedGrowable = schema.GROWABLE_SPECS.filter((g) => countsMap.has(g.id));
    for (const g of ownedGrowable) {
      const e = countsMap.get(g.id);
      const normalUnits = schema.subVersion >= 7 ? 2 : 1;
      const altUnits = schema.subVersion >= 7 ? 6 : 3;
      const pred = Math.min(g.maxExp, normalUnits * Math.max(0, e.normal - 1) + (e.normal > 0 ? altUnits * e.alt : altUnits * Math.max(0, e.alt - 1)));
      const sym = dec.getSymbol(MODELS.expRes);
      let r = 0;
      if (sym === 1) r = 1;
      else if (sym === 2) r = -1;
      else if (sym === 3) r = 2;
      else if (sym === 4) r = -2;
      else if (sym === 5) r = 3;
      else if (sym === 6) r = -3;
      else if (sym === 7) {
        const pos = dec.getBit(2048);
        const mag = dec.getVarUInt(MAX_EXP) + 4;
        r = pos ? mag : -mag;
      }
      const actual = pred + r;
      if (actual < 0 || actual > MAX_EXP) {
        throw new RansCodecError("RANS_OUT_OF_BOUNDS", "卡牌经验残差越界。");
      }
      if (actual > 0) cardExp[g.id] = actual;
    }
    return cardExp;
  }
  if (mode === 1) {
    const ownedGrowable = schema.GROWABLE_SPECS.filter((g) => countsMap.has(g.id));
    const nzPos = dec.getIndexSet(ownedGrowable.length);
    for (const pos of nzPos) {
      const g = ownedGrowable[pos];
      const raw = dec.getUniform(g.maxExp + 1);
      const v = raw < g.maxExp ? raw + 1 : g.maxExp + 1 + dec.getVarUInt(MAX_EXP);
      if (v <= 0 || v > MAX_EXP) {
        throw new RansCodecError("RANS_OUT_OF_BOUNDS", "卡牌经验越界。");
      }
      cardExp[g.id] = v;
    }
    return cardExp;
  }
  const indices = dec.getIndexSet(schema.COLLECTIBLE_IDS.length);
  for (const idx of indices) {
    const sym = dec.getSymbol(MODELS.expDirect);
    const v = sym < 19 ? sym : 19 + dec.getVarUInt(MAX_EXP);
    if (v <= 0 || v > MAX_EXP) {
      throw new RansCodecError("RANS_OUT_OF_BOUNDS", "卡牌经验越界。");
    }
    cardExp[schema.COLLECTIBLE_IDS[idx]] = v;
  }
  return cardExp;
}

function normalizePackableAffixEntry(entry, schema) {
  if (!isPlainObject(entry) || !Array.isArray(entry.unlocked) || entry.unlocked.length === 0) return null;
  const byId = new Map();
  for (const u of entry.unlocked) {
    if (!isPlainObject(u)) return null;
    const id = String(u.id || "");
    const rank = String(u.rank || "").toUpperCase();
    if (!schema.SUB_AFFIX_INDEX.has(id) || !schema.SUB_AFFIX_RANK_INDEX.has(rank)) return null;
    if (byId.has(id)) return null; // duplicate id -> let overflow preserve verbatim
    byId.set(id, { id, rank });
  }
  const eqRaw = Array.isArray(entry.equipped) ? entry.equipped.map(String) : [];
  const ordered = [];
  const seen = new Set();
  for (const eqId of eqRaw) {
    if (!byId.has(eqId) || seen.has(eqId)) return null; // stale/unknown equipped -> overflow
    ordered.push({ ...byId.get(eqId), eq: true });
    seen.add(eqId);
  }
  for (const u of entry.unlocked) {
    const id = String(u.id || "");
    if (!seen.has(id)) {
      ordered.push({ ...byId.get(id), eq: false });
      seen.add(id);
    }
  }
  if (ordered.length === 0 || ordered.length > 7) return null;
  return ordered;
}

function writeAffixesSection(enc, schema, countsMap, ownedAnyIdx, v5Affixes) {
  const affMap = isPlainObject(v5Affixes) ? v5Affixes : {};
  const entries = [];
  for (let i = 0; i < schema.COLLECTIBLE_IDS.length; i += 1) {
    const id = schema.COLLECTIBLE_IDS[i];
    const ordered = normalizePackableAffixEntry(affMap[id], schema);
    if (ordered) entries.push([i, ordered]);
  }
  enc.putBit(entries.length > 0, 2048);
  if (entries.length === 0) return;

  const ownedPos = new Map(ownedAnyIdx.map((cIdx, pos) => [cIdx, pos]));
  const allOwned = entries.every(([cIdx]) => ownedPos.has(cIdx));
  enc.putBit(allOwned, 3800);
  if (allOwned) {
    enc.putIndexSet(entries.map(([cIdx]) => ownedPos.get(cIdx)), ownedAnyIdx.length);
  } else {
    enc.putIndexSet(entries.map(([cIdx]) => cIdx), schema.COLLECTIBLE_IDS.length);
  }

  for (const [cIdx, ordered] of entries) {
    const cid = schema.COLLECTIBLE_IDS[cIdx];
    const hasAlt = (countsMap.get(cid)?.alt || 0) > 0;
    const n = ordered.length;
    if (n === 1) {
      enc.putSymbol(0, MODELS.affixCount);
      enc.putUniform(schema.SUB_AFFIX_INDEX.get(ordered[0].id), schema.SUB_AFFIX_IDS.length);
      enc.putSymbol(schema.SUB_AFFIX_RANK_INDEX.get(ordered[0].rank), MODELS.affixRank);
      enc.putBit(ordered[0].eq, 3950);
    } else if (n === 2) {
      enc.putSymbol(1, MODELS.affixCount);
      const i1 = schema.SUB_AFFIX_INDEX.get(ordered[0].id);
      const i2Raw = schema.SUB_AFFIX_INDEX.get(ordered[1].id);
      const i2 = i2Raw > i1 ? i2Raw - 1 : i2Raw;
      enc.putUniform(i1, schema.SUB_AFFIX_IDS.length);
      enc.putUniform(i2, schema.SUB_AFFIX_IDS.length - 1);
      enc.putSymbol(schema.SUB_AFFIX_RANK_INDEX.get(ordered[0].rank), MODELS.affixRank);
      enc.putSymbol(schema.SUB_AFFIX_RANK_INDEX.get(ordered[1].rank), MODELS.affixRank);
      const expectedEq = hasAlt ? 2 : 1;
      const actualEq = (ordered[0].eq ? 1 : 0) + (ordered[1].eq ? 1 : 0);
      enc.putBit(actualEq === expectedEq, 3700);
      if (actualEq !== expectedEq) enc.putUniform(actualEq, 3);
    } else {
      enc.putSymbol(2, MODELS.affixCount);
      enc.putUniform(n - 3, schema.SUB_AFFIX_IDS.length - 2);
      const pool = schema.SUB_AFFIX_IDS.slice();
      for (const a of ordered) {
        const pIdx = pool.indexOf(a.id);
        enc.putUniform(pIdx, pool.length);
        pool.splice(pIdx, 1);
        enc.putSymbol(schema.SUB_AFFIX_RANK_INDEX.get(a.rank), MODELS.affixRank);
        enc.putBit(a.eq, 2048);
      }
    }
  }
}

function readAffixesSection(dec, schema, countsMap, ownedAnyIdx) {
  const v5Affixes = {};
  if (!dec.getBit(2048)) return v5Affixes;
  const allOwned = dec.getBit(3800);
  const cardIndices = allOwned
    ? dec.getIndexSet(ownedAnyIdx.length).map((pos) => ownedAnyIdx[pos])
    : dec.getIndexSet(schema.COLLECTIBLE_IDS.length);

  for (const cIdx of cardIndices) {
    const cid = schema.COLLECTIBLE_IDS[cIdx];
    const hasAlt = (countsMap.get(cid)?.alt || 0) > 0;
    const countKind = dec.getSymbol(MODELS.affixCount);
    const unlocked = [];
    const equipped = [];
    if (countKind === 0) {
      const id = schema.SUB_AFFIX_IDS[dec.getUniform(schema.SUB_AFFIX_IDS.length)];
      const rank = schema.SUB_AFFIX_RANKS[dec.getSymbol(MODELS.affixRank)];
      const eq = dec.getBit(3950);
      unlocked.push({ id, rank });
      if (eq) equipped.push(id);
    } else if (countKind === 1) {
      const i1 = dec.getUniform(schema.SUB_AFFIX_IDS.length);
      const i2Off = dec.getUniform(schema.SUB_AFFIX_IDS.length - 1);
      const i2 = i2Off >= i1 ? i2Off + 1 : i2Off;
      const r1 = schema.SUB_AFFIX_RANKS[dec.getSymbol(MODELS.affixRank)];
      const r2 = schema.SUB_AFFIX_RANKS[dec.getSymbol(MODELS.affixRank)];
      const id1 = schema.SUB_AFFIX_IDS[i1];
      const id2 = schema.SUB_AFFIX_IDS[i2];
      const expectedEq = hasAlt ? 2 : 1;
      const eqCount = dec.getBit(3700) ? expectedEq : dec.getUniform(3);
      unlocked.push({ id: id1, rank: r1 }, { id: id2, rank: r2 });
      if (eqCount >= 1) equipped.push(id1);
      if (eqCount >= 2) equipped.push(id2);
    } else {
      const n = 3 + dec.getUniform(schema.SUB_AFFIX_IDS.length - 2);
      const pool = schema.SUB_AFFIX_IDS.slice();
      for (let k = 0; k < n; k += 1) {
        const pIdx = dec.getUniform(pool.length);
        const id = pool.splice(pIdx, 1)[0];
        const rank = schema.SUB_AFFIX_RANKS[dec.getSymbol(MODELS.affixRank)];
        const eq = dec.getBit(2048);
        unlocked.push({ id, rank });
        if (eq) equipped.push(id);
      }
    }
    v5Affixes[cid] = { unlocked, equipped };
  }
  return v5Affixes;
}

function writeDeckCardList(enc, schema, ownedAnyIdx, deck) {
  const list = Array.isArray(deck) ? deck.map(String).filter((id) => schema.COLLECTIBLE_INDEX.has(id)) : [];
  const unique = [...new Set(list)];
  enc.putVarUInt(unique.length);
  if (unique.length === 0) return;
  const ownedSet = new Set(ownedAnyIdx.map((i) => schema.COLLECTIBLE_IDS[i]));
  const allOwned = unique.every((id) => ownedSet.has(id)) && ownedAnyIdx.length >= unique.length;
  enc.putBit(allOwned, 3800);
  const pool = allOwned ? ownedAnyIdx.slice() : schema.COLLECTIBLE_IDS.map((_, i) => i);
  for (const id of unique) {
    const cIdx = schema.COLLECTIBLE_INDEX.get(id);
    const pIdx = pool.indexOf(cIdx);
    enc.putUniform(pIdx, pool.length);
    pool.splice(pIdx, 1);
  }
}

function readDeckCardList(dec, schema, ownedAnyIdx) {
  const len = dec.getVarUInt(schema.COLLECTIBLE_IDS.length);
  if (len === 0) return [];
  const allOwned = dec.getBit(3800);
  const pool = allOwned ? ownedAnyIdx.slice() : schema.COLLECTIBLE_IDS.map((_, i) => i);
  if (len > pool.length) {
    throw new RansCodecError("RANS_OUT_OF_BOUNDS", "编队卡牌数量越界。");
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    const pIdx = dec.getUniform(pool.length);
    const cIdx = pool.splice(pIdx, 1)[0];
    out.push(schema.COLLECTIBLE_IDS[cIdx]);
  }
  return out;
}

function writeBookStateBinary(enc, schema, book, countsMap, ownedAnyIdx, anchorMs) {
  // --- A. Versions, rev, pass, boolean flags ---
  const bVer = Number(book.bookVersion) >= 2 ? Math.floor(Number(book.bookVersion)) : 2;
  const rVer = isSafeNonNegInt(book.rulesVersion) ? book.rulesVersion : 4;
  const sVer = isSafeNonNegInt(book.schemaVersion) ? book.schemaVersion : 6;
  const defaultGrowthVersion = schema.subVersion >= 7 ? 4 : schema.subVersion >= 6 ? 3 : 2;
  const gVer = isSafeNonNegInt(book.growthVersion) ? book.growthVersion : defaultGrowthVersion;
  const stdVersions = bVer === 2 && rVer === 4 && sVer === 6 && gVer === defaultGrowthVersion;
  enc.putBit(stdVersions, 3600);
  if (!stdVersions) {
    enc.putVarUInt(bVer);
    enc.putVarUInt(rVer);
    enc.putVarUInt(sVer);
    enc.putVarUInt(gVer);
  }
  enc.putVarUInt(isSafeNonNegInt(book.rev) ? book.rev : 0);

  // islandPass tri-state: 0=omitted, 1=null, 2={name, portrait}
  if (book.islandPass === undefined) {
    enc.putUniform(0, 3);
  } else if (book.islandPass === null) {
    enc.putUniform(1, 3);
  } else if (
    isPlainObject(book.islandPass) &&
    typeof book.islandPass.name === "string" &&
    schema.PORTRAIT_INDEX.has(String(book.islandPass.portrait || ""))
  ) {
    enc.putUniform(2, 3);
    enc.putUniform(schema.PORTRAIT_INDEX.get(String(book.islandPass.portrait)), schema.PORTRAIT_IDS.length);
    enc.putString(book.islandPass.name);
  } else {
    enc.putUniform(1, 3); // non-standard pass -> caught by residual
  }

  enc.putBit(Boolean(book.firstSpellPackOpened), 2048);
  enc.putBit(Boolean(book.firstSpellDuelCompleted), 2048);
  enc.putBit(Boolean(book.blankMapCompleted), 1200);
  enc.putBit(Boolean(book.villagerHealed), 1200);
  const tutStep = isPlainObject(book.tutorial) ? schema.TUTORIAL_STEP_INDEX.get(String(book.tutorial.step || "")) : undefined;
  enc.putUniform(tutStep !== undefined ? tutStep : 3, schema.TUTORIAL_STEPS.length);

  // --- B. Permanent dex deltas & stereo ---
  const stereoSet = new Set(
    (Array.isArray(book.catalogStereoUnlocked) ? book.catalogStereoUnlocked : [])
      .map(String)
      .filter((id) => schema.STEREO_INDEX.has(id)),
  );
  const stereoIndices = [...stereoSet].map((id) => schema.STEREO_INDEX.get(id)).sort((a, b) => a - b);
  const extraCatIndices = [...new Set(
    (Array.isArray(book.catalogUnlocked) ? book.catalogUnlocked : [])
      .map(String)
      .filter((id) => schema.COLLECTIBLE_INDEX.has(id) && !countsMap.has(id) && !stereoSet.has(id)),
  )]
    .map((id) => schema.COLLECTIBLE_INDEX.get(id))
    .sort((a, b) => a - b);
  const extraAltIndices = [...new Set(
    (Array.isArray(book.catalogAltUnlocked) ? book.catalogAltUnlocked : [])
      .map(String)
      .filter((id) => schema.COLLECTIBLE_INDEX.has(id) && !(countsMap.get(id)?.alt > 0) && !stereoSet.has(id)),
  )]
    .map((id) => schema.COLLECTIBLE_INDEX.get(id))
    .sort((a, b) => a - b);

  enc.putIndexSet(stereoIndices, schema.STEREO_IDS.length);
  enc.putBit(extraCatIndices.length > 0, 300);
  if (extraCatIndices.length > 0) enc.putIndexSet(extraCatIndices, schema.COLLECTIBLE_IDS.length);
  enc.putBit(extraAltIndices.length > 0, 300);
  if (extraAltIndices.length > 0) enc.putIndexSet(extraAltIndices, schema.COLLECTIBLE_IDS.length);

  // --- C. Card EXP & v5Affixes ---
  writeCardExpSection(enc, schema, countsMap, ownedAnyIdx, book.cardExp);
  writeAffixesSection(enc, schema, countsMap, ownedAnyIdx, book.v5Affixes);

  // --- D. Presets & Deck ---
  const hasStdPresets =
    isPlainObject(book.presets) &&
    schema.PRESET_IDS.every((pid) => isPlainObject(book.presets[pid])) &&
    Object.keys(book.presets).every((k) => schema.PRESET_INDEX.has(k));
  enc.putBit(hasStdPresets, 3600);
  if (hasStdPresets) {
    const activeIdx = schema.PRESET_INDEX.get(String(book.activePresetId || "preset_1")) ?? 0;
    const duelIdx = book.duelPresetId !== undefined && schema.PRESET_INDEX.has(String(book.duelPresetId))
      ? schema.PRESET_INDEX.get(String(book.duelPresetId)) + 1
      : 0;
    const anyPresetNonDefault =
      activeIdx !== 0 ||
      duelIdx !== 0 ||
      schema.PRESET_IDS.some((pid) => {
        const p = book.presets[pid];
        return p.name !== schema.DEFAULT_PRESET_NAMES[pid] || (Array.isArray(p.deck) && p.deck.length > 0);
      });
    enc.putBit(anyPresetNonDefault, 2400);
    if (anyPresetNonDefault) {
      enc.putUniform(activeIdx, schema.PRESET_IDS.length);
      enc.putUniform(duelIdx, schema.PRESET_IDS.length + 1);
      for (const pid of schema.PRESET_IDS) {
        const p = book.presets[pid];
        const isCustomName = typeof p.name === "string" && p.name !== schema.DEFAULT_PRESET_NAMES[pid];
        enc.putBit(isCustomName, 1200);
        if (isCustomName) enc.putString(p.name);
        writeDeckCardList(enc, schema, ownedAnyIdx, p.deck);
      }
    }
    // Check if `deck` differs from activePreset.deck (normally identical -> 0 bits!)
    const activeDeck = book.presets[schema.PRESET_IDS[activeIdx]]?.deck || [];
    const deckDiffers = Array.isArray(book.deck) && !sameJsonValue(book.deck, activeDeck);
    enc.putBit(deckDiffers, 128);
    if (deckDiffers) writeDeckCardList(enc, schema, ownedAnyIdx, book.deck);
  } else {
    writeDeckCardList(enc, schema, ownedAnyIdx, book.deck);
  }

  // --- E. Packs, Vouchers, EventGauge & Main Story ---
  const uPacks = new Set((Array.isArray(book.unlockedPacks) ? book.unlockedPacks : ["relic"]).map(String));
  const defaultUnlocked = uPacks.size === 1 && uPacks.has("relic");
  enc.putBit(!defaultUnlocked, 2048);
  if (!defaultUnlocked) {
    for (const pid of schema.PACK_IDS) enc.putBit(uPacks.has(pid), 2048);
  }
  const pendingIdx = (Array.isArray(book.pendingUnlocks) ? book.pendingUnlocks : [])
    .map((id) => schema.PACK_INDEX.get(String(id)))
    .filter((i) => i !== undefined)
    .sort((a, b) => a - b);
  enc.putBit(pendingIdx.length > 0, 400);
  if (pendingIdx.length > 0) enc.putIndexSet([...new Set(pendingIdx)], schema.PACK_IDS.length);

  const fp = isPlainObject(book.freePacks) ? book.freePacks : {};
  const fpIdx = schema.PACK_IDS
    .map((pid, i) => (isSafeNonNegInt(fp[pid], 9999) && fp[pid] > 0 ? i : -1))
    .filter((i) => i >= 0);
  enc.putBit(fpIdx.length > 0, 1600);
  if (fpIdx.length > 0) {
    enc.putIndexSet(fpIdx, schema.PACK_IDS.length);
    for (const i of fpIdx) enc.putVarUInt(fp[schema.PACK_IDS[i]] - 1);
  }

  const eg = isPlainObject(book.eventGauge) ? book.eventGauge : null;
  const egDone = new Set((Array.isArray(eg?.completedMainStoryIds) ? eg.completedMainStoryIds : []).map(String));
  const knownEgDone = [...egDone].filter((id) => schema.STORY_INDEX.has(id));
  const egNonDefault = Boolean(
    eg &&
      ((eg.current || 0) > 0 ||
        (eg.overflowStored || 0) > 0 ||
        eg.ready ||
        eg.spotlightActive ||
        eg.lockedNextType != null ||
        eg.nextMainStoryId != null ||
        knownEgDone.length > 0 ||
        eg.chapter7Journeys !== undefined ||
        eg.waitingSince !== undefined),
  );
  enc.putBit(egNonDefault, 2048);
  if (egNonDefault) {
    enc.putUniform(Math.max(0, Math.min(100, Math.floor(Number(eg.current) || 0))), 101);
    enc.putVarUInt(isSafeNonNegInt(eg.overflowStored, 1000) ? eg.overflowStored : 0);
    const stdCaps = (eg.max ?? 100) === 100 && (eg.maxOverflow ?? 2) === 2;
    enc.putBit(stdCaps, 3900);
    if (!stdCaps) {
      enc.putVarUInt(isSafeNonNegInt(eg.max, 10_000) ? eg.max : 100);
      enc.putVarUInt(isSafeNonNegInt(eg.maxOverflow, 10_000) ? eg.maxOverflow : 2);
    }
    enc.putBit(Boolean(eg.ready), 1200);
    enc.putBit(Boolean(eg.spotlightActive), 600);
    const lt = eg.lockedNextType === "fortune" ? 1 : eg.lockedNextType === "duel" ? 2 : eg.lockedNextType === "story" ? 3 : 0;
    enc.putUniform(lt, 4);
    const nextIdx = eg.nextMainStoryId != null && schema.STORY_INDEX.has(String(eg.nextMainStoryId))
      ? schema.STORY_INDEX.get(String(eg.nextMainStoryId)) + 1
      : 0;
    enc.putUniform(nextIdx, schema.STORY_IDS.length + 1);
    // Main stories are usually a contiguous prefix; fallback to 11-bit bitmap if non-contiguous
    let prefixLen = 0;
    for (const sid of schema.STORY_IDS) {
      if (egDone.has(sid)) prefixLen += 1;
      else break;
    }
    const isPrefix = prefixLen === knownEgDone.length;
    enc.putBit(isPrefix, 3400);
    if (isPrefix) {
      enc.putUniform(prefixLen, schema.STORY_IDS.length + 1);
    } else {
      for (const sid of schema.STORY_IDS) enc.putBit(egDone.has(sid), 2048);
    }
    enc.putBit(eg.chapter7Journeys !== undefined, 800);
    if (eg.chapter7Journeys !== undefined) {
      enc.putVarUInt(isSafeNonNegInt(eg.chapter7Journeys, 10_000) ? eg.chapter7Journeys : 0);
    }
    enc.putBit(eg.waitingSince !== undefined, 800);
    if (eg.waitingSince !== undefined) {
      enc.putRelativeTimestamp(eg.waitingSince, anchorMs, { nullable: true, preferPast: true });
    }
  }

  // --- F. Progression Registries (GM, Series, Severed, Spells, Guide, Misc) ---
  const gmSet = new Set((Array.isArray(book.gmUnlocked) ? book.gmUnlocked : []).map(String));
  const gmCount = schema.GM_IDS.filter((id) => gmSet.has(id)).length;
  enc.putBit(gmCount > 0, 800);
  if (gmCount > 0) for (const id of schema.GM_IDS) enc.putBit(gmSet.has(id), 2048);

  const seriesIdx = [...new Set((Array.isArray(book.seriesRewardsClaimed) ? book.seriesRewardsClaimed : []).map(String))]
    .map((id) => schema.SERIES_INDEX.get(id))
    .filter((i) => i !== undefined)
    .sort((a, b) => a - b);
  enc.putBit(seriesIdx.length > 0, 1000);
  if (seriesIdx.length > 0) enc.putIndexSet(seriesIdx, schema.SERIES_IDS.length);

  const sevIdx = [...new Set((Array.isArray(book.severed) ? book.severed : []).map(String))]
    .map((id) => schema.COLLECTIBLE_INDEX.get(id))
    .filter((i) => i !== undefined)
    .sort((a, b) => a - b);
  enc.putBit(sevIdx.length > 0, 600);
  if (sevIdx.length > 0) enc.putIndexSet(sevIdx, schema.COLLECTIBLE_IDS.length);

  const spellsMap = isPlainObject(book.spellsUsed) ? book.spellsUsed : {};
  const spellIdx = schema.SPELL_IDS
    .map((id, i) => (isSafeNonNegInt(spellsMap[id], 99_999) && spellsMap[id] > 0 ? i : -1))
    .filter((i) => i >= 0);
  enc.putBit(spellIdx.length > 0, 1200);
  if (spellIdx.length > 0) {
    enc.putIndexSet(spellIdx, schema.SPELL_IDS.length);
    for (const i of spellIdx) enc.putVarUInt(spellsMap[schema.SPELL_IDS[i]] - 1);
  }

  const guideIdx = [...new Set((Array.isArray(book.guideClaimedSteps) ? book.guideClaimedSteps : []).map(String))]
    .map((id) => schema.GUIDE_STEP_INDEX.get(id))
    .filter((i) => i !== undefined)
    .sort((a, b) => a - b);
  enc.putBit(guideIdx.length > 0, 1200);
  if (guideIdx.length > 0) enc.putIndexSet(guideIdx, schema.GUIDE_STEP_IDS.length);

  const hasMisc = Boolean(
    (book.wishesUsed || 0) > 0 ||
      (book.storyPackCounter || 0) > 0 ||
      (book.blankMapProgress || 0) > 0 ||
      book.cushionTargetId != null ||
      (Array.isArray(book.discoveredEggs) && book.discoveredEggs.length > 0) ||
      (Array.isArray(book.knownOpponents) && book.knownOpponents.length > 0) ||
      (Array.isArray(book.gmExcludedIds) && book.gmExcludedIds.length > 0),
  );
  enc.putBit(hasMisc, 1400);
  if (hasMisc) {
    enc.putVarUInt(isSafeNonNegInt(book.wishesUsed, 99_999) ? book.wishesUsed : 0);
    enc.putVarUInt(isSafeNonNegInt(book.storyPackCounter, 99_999) ? book.storyPackCounter : 0);
    enc.putVarUInt(isSafeNonNegInt(book.blankMapProgress, 999) ? book.blankMapProgress : 0);
    const hasCushion = book.cushionTargetId != null && schema.COLLECTIBLE_INDEX.has(String(book.cushionTargetId));
    enc.putBit(hasCushion, 1000);
    if (hasCushion) enc.putUniform(schema.COLLECTIBLE_INDEX.get(String(book.cushionTargetId)), schema.COLLECTIBLE_IDS.length);

    const eggIdx = [...new Set((Array.isArray(book.discoveredEggs) ? book.discoveredEggs : []).map(String))]
      .map((id) => schema.EGG_INDEX.get(id))
      .filter((i) => i !== undefined)
      .sort((a, b) => a - b);
    enc.putBit(eggIdx.length > 0, 1000);
    if (eggIdx.length > 0) enc.putIndexSet(eggIdx, schema.EGG_IDS.length);

    const npcKnownIdx = [...new Set((Array.isArray(book.knownOpponents) ? book.knownOpponents : []).map(String))]
      .map((id) => schema.NPC_INDEX.get(id))
      .filter((i) => i !== undefined)
      .sort((a, b) => a - b);
    enc.putBit(npcKnownIdx.length > 0, 1000);
    if (npcKnownIdx.length > 0) enc.putIndexSet(npcKnownIdx, schema.NPC_IDS.length);

    const npcExclIdx = [...new Set((Array.isArray(book.gmExcludedIds) ? book.gmExcludedIds : []).map(String))]
      .map((id) => schema.NPC_INDEX.get(id))
      .filter((i) => i !== undefined)
      .sort((a, b) => a - b);
    enc.putBit(npcExclIdx.length > 0, 500);
    if (npcExclIdx.length > 0) enc.putIndexSet(npcExclIdx, schema.NPC_IDS.length);
  }

  // --- G. Island Map ---
  const im = isPlainObject(book.islandMap) ? book.islandMap : null;
  const imNonDefault = Boolean(
    im &&
      (im.unlocked ||
        im.unlockedAt != null ||
        (im.gateVersion ?? 2) !== 2 ||
        (Array.isArray(im.unlockedSites) && im.unlockedSites.length > 0) ||
        (Array.isArray(im.achievements) && im.achievements.length > 0) ||
        (isPlainObject(im.rps) &&
          ((im.rps.championships || 0) > 0 ||
            (im.rps.clearedStage || 0) > 0 ||
            (im.rps.roundsWon || 0) > 0 ||
            (im.rps.matchesPlayed || 0) > 0 ||
            (im.rps.currentStreak || 0) > 0 ||
            (im.rps.bestStreak || 0) > 0)) ||
        (isPlainObject(im.minigames) && Object.keys(im.minigames).length > 0)),
  );
  enc.putBit(imNonDefault, 1800);
  if (imNonDefault) {
    enc.putBit(Boolean(im.unlocked), 3600);
    enc.putRelativeTimestamp(im.unlockedAt ?? null, anchorMs, { nullable: true, preferPast: true });
    const gv = isSafeNonNegInt(im.gateVersion, 99) ? im.gateVersion : 2;
    enc.putBit(gv === 2, 3800);
    if (gv !== 2) enc.putVarUInt(gv);
    const sites = new Set((Array.isArray(im.unlockedSites) ? im.unlockedSites : []).map(String));
    for (const sid of schema.SITE_IDS) enc.putBit(sites.has(sid), 2048);
    const achs = new Set((Array.isArray(im.achievements) ? im.achievements : []).map(String));
    for (const aid of schema.ACHIEVEMENT_IDS) enc.putBit(achs.has(aid), 2048);
    const r = isPlainObject(im.rps) ? im.rps : {};
    enc.putUniform(Math.max(0, Math.min(3, Math.floor(Number(r.clearedStage) || 0))), 4);
    enc.putVarUInt(isSafeNonNegInt(r.championships, 999_999) ? r.championships : 0);
    enc.putVarUInt(isSafeNonNegInt(r.roundsWon, 999_999) ? r.roundsWon : 0);
    enc.putVarUInt(isSafeNonNegInt(r.matchesPlayed, 999_999) ? r.matchesPlayed : 0);
    enc.putVarUInt(isSafeNonNegInt(r.currentStreak, 999_999) ? r.currentStreak : 0);
    enc.putVarUInt(isSafeNonNegInt(r.bestStreak, 999_999) ? r.bestStreak : 0);
    const mgs = isPlainObject(im.minigames) ? im.minigames : {};
    for (const sid of schema.GENERIC_MINIGAME_SITE_IDS) {
      const m = isPlainObject(mgs[sid]) ? mgs[sid] : null;
      enc.putBit(Boolean(m), 1600);
      if (m) {
        enc.putUniform(Math.max(0, Math.min(3, Math.floor(Number(m.clearedStage) || 0))), 4);
        enc.putVarUInt(isSafeNonNegInt(m.wins, 999_999) ? m.wins : 0);
        enc.putVarUInt(isSafeNonNegInt(m.plays, 999_999) ? m.plays : 0);
      }
    }
  }

  // --- H. Designated Trials (12 fixed trials, bit-exact timestamps!) ---
  const dt = isPlainObject(book.designatedTrials) ? book.designatedTrials : null;
  const dtDiscSet = new Set((Array.isArray(dt?.discovered) ? dt.discovered : []).map(String));
  const dtRecKeys = isPlainObject(dt?.records) ? Object.keys(dt.records) : [];
  const dtActiveIdx = schema.TRIAL_IDS
    .map((tid, i) => (dtDiscSet.has(tid) || dtRecKeys.includes(tid) ? i : -1))
    .filter((i) => i >= 0);
  const dtNonDefault = Boolean(
    dt &&
      (dtActiveIdx.length > 0 ||
        dt.lastTriggeredAtEvents != null ||
        dt.pendingTrialId != null ||
        dt.pendingFromJourney ||
        (dt.pendingStage ?? 1) !== 1),
  );
  enc.putBit(dtNonDefault, 1400);
  if (dtNonDefault) {
    enc.putIndexSet(dtActiveIdx, schema.TRIAL_IDS.length);
    for (const i of dtActiveIdx) {
      const tid = schema.TRIAL_IDS[i];
      const rec = isPlainObject(dt.records?.[tid]) ? dt.records[tid] : null;
      enc.putBit(dtDiscSet.has(tid), 3800);
      enc.putBit(Boolean(rec), 3800);
      if (rec) {
        enc.putUniform(Math.max(0, Math.min(3, Math.floor(Number(rec.clearedStage) || 0))), 4);
        enc.putVarUInt(isSafeNonNegInt(rec.plays, 999_999) ? rec.plays : 0);
        enc.putVarUInt(isSafeNonNegInt(rec.wins, 999_999) ? rec.wins : 0);
        enc.putRelativeTimestamp(rec.discoveredAt ?? null, anchorMs, { nullable: true, preferPast: true });
        enc.putRelativeTimestamp(rec.lastFinishedAt ?? null, anchorMs, { nullable: true, preferPast: true });
      }
    }
    enc.putBit(dt.lastTriggeredAtEvents != null, 1800);
    if (dt.lastTriggeredAtEvents != null) {
      enc.putVarUInt(isSafeNonNegInt(dt.lastTriggeredAtEvents, 999_999) ? dt.lastTriggeredAtEvents : 0);
    }
    const pendingKnown = dt.pendingTrialId != null && schema.TRIAL_INDEX.has(String(dt.pendingTrialId));
    enc.putBit(pendingKnown, 400);
    if (pendingKnown) {
      enc.putUniform(schema.TRIAL_INDEX.get(String(dt.pendingTrialId)), schema.TRIAL_IDS.length);
    }
    enc.putBit(Boolean(dt.pendingFromJourney), 400);
    enc.putUniform(Math.max(0, Math.min(2, Math.floor(Number(dt.pendingStage ?? 1)) - 1)), 3);
  }

  // --- I. Widgets (63 fixed widgets, bit-exact timestamps + known custom fields!) ---
  const wMap = isPlainObject(book.widgets) ? book.widgets : {};
  const wIdx = schema.WIDGET_IDS
    .map((wid, i) => (isPlainObject(wMap[wid]) ? i : -1))
    .filter((i) => i >= 0);
  enc.putBit(wIdx.length > 0, 2048);
  if (wIdx.length > 0) {
    enc.putIndexSet(wIdx, schema.WIDGET_IDS.length);
    for (const i of wIdx) {
      const w = wMap[schema.WIDGET_IDS[i]];
      const hasStance = typeof w.stance === "string";
      const hasTarget = w.targetCardId !== undefined;
      const hasProg = isSafeNonNegInt(w.progress, 999_999) && w.progress > 0;
      const hasChg = isSafeNonNegInt(w.charges, 999) && w.charges > 0;
      const hasMaxChg = isSafeNonNegInt(w.maxCharges, 999);
      const hasAcc = isSafeNonNegInt(w.accrualAt) && w.accrualAt > 0;
      const hasCd = isSafeNonNegInt(w.cooldownUntil) && w.cooldownUntil > 0;
      const hasTrig = isSafeNonNegInt(w.lastTriggeredAt) && w.lastTriggeredAt > 0;
      const hasHatched = w.hatched === true;
      const hasCustom = isPlainObject(w.custom) && Object.keys(w.custom).some((k) => schema.WIDGET_CUSTOM_INDEX.has(k));

      enc.putBit(hasHatched, 900);
      enc.putBit(hasProg, 1200);
      enc.putBit(hasChg, 1400);
      enc.putBit(hasAcc, 3000);
      enc.putBit(hasCd, 800);
      enc.putBit(hasTrig, 1200);
      enc.putBit(hasCustom, 1000);
      enc.putBit(hasStance || hasTarget || hasMaxChg, 200);

      if (hasProg) enc.putVarUInt(w.progress);
      if (hasChg) enc.putVarUInt(w.charges);
      if (hasAcc) enc.putRelativeTimestamp(w.accrualAt, anchorMs, { nullable: false, preferPast: true });
      if (hasCd) enc.putRelativeTimestamp(w.cooldownUntil, anchorMs, { nullable: false, preferPast: false });
      if (hasTrig) enc.putRelativeTimestamp(w.lastTriggeredAt, anchorMs, { nullable: false, preferPast: true });
      if (hasCustom) {
        const cust = w.custom;
        const cKeys = schema.WIDGET_CUSTOM_KEYS
          .map((k, ci) => (Object.prototype.hasOwnProperty.call(cust, k) && cust[k] !== undefined ? ci : -1))
          .filter((ci) => ci >= 0);
        enc.putIndexSet(cKeys, schema.WIDGET_CUSTOM_KEYS.length);
        for (const ci of cKeys) {
          const k = schema.WIDGET_CUSTOM_KEYS[ci];
          const val = cust[k];
          if (k === "isPaused" || k === "broken") {
            enc.putBit(Boolean(val), 2048);
          } else if (k === "arriveAt" || k === "repairUntil") {
            enc.putRelativeTimestamp(val ?? null, anchorMs, { nullable: true, preferPast: false });
          } else if (k === "repairTargetId" || k === "reservedCardId") {
            const knownCard = val != null && schema.COLLECTIBLE_INDEX.has(String(val));
            enc.putBit(knownCard, 3000);
            if (knownCard) enc.putUniform(schema.COLLECTIBLE_INDEX.get(String(val)), schema.COLLECTIBLE_IDS.length);
          } else if (k === "pausedElapsedMs") {
            // Exact ms: split into sec + subMs so whole-second paused durations save bits!
            const safeMs = isSafeNonNegInt(val) ? val : 0;
            const sec = Math.floor(safeMs / 1000);
            const subMs = safeMs - sec * 1000;
            enc.putVarUInt(sec);
            enc.putBit(subMs > 0, 500);
            if (subMs > 0) enc.putUniform(subMs, 1000);
          } else {
            enc.putSignedInt(Number.isSafeInteger(Number(val)) ? Math.floor(Number(val)) : 0);
          }
        }
      }
      if (hasStance || hasTarget || hasMaxChg) {
        enc.putBit(hasStance, 1000);
        if (hasStance) enc.putString(w.stance);
        enc.putBit(hasTarget, 1000);
        if (hasTarget) {
          const knownT = w.targetCardId != null && schema.COLLECTIBLE_INDEX.has(String(w.targetCardId));
          enc.putBit(knownT, 3000);
          if (knownT) enc.putUniform(schema.COLLECTIBLE_INDEX.get(String(w.targetCardId)), schema.COLLECTIBLE_IDS.length);
        }
        enc.putBit(hasMaxChg, 1000);
        if (hasMaxChg) enc.putVarUInt(w.maxCharges);
      }
    }
  }

  // --- J. Consumables (11 fixed) & Active Overlays ---
  const consMap = isPlainObject(book.consumables) ? book.consumables : {};
  const consIdx = schema.CONSUMABLE_SPECS
    .map((spec, i) => (isPlainObject(consMap[spec.id]) ? i : -1))
    .filter((i) => i >= 0);
  enc.putBit(consIdx.length > 0, 1400);
  if (consIdx.length > 0) {
    enc.putIndexSet(consIdx, schema.CONSUMABLE_SPECS.length);
    for (const i of consIdx) {
      const spec = schema.CONSUMABLE_SPECS[i];
      const c = consMap[spec.id];
      const isDefault =
        c.remaining === spec.baseMax &&
        c.max === spec.baseMax &&
        c.lockedByRepair === false &&
        c.repairLocked === undefined &&
        c.repairDoneAt === undefined;
      enc.putBit(isDefault, 2800);
      if (!isDefault) {
        enc.putVarUInt(isSafeNonNegInt(c.remaining, 999) ? c.remaining : 0);
        const stdMax = c.max === spec.baseMax;
        enc.putBit(stdMax, 3400);
        if (!stdMax) enc.putVarUInt(isSafeNonNegInt(c.max, 999) ? c.max : spec.baseMax);
        // Preserve exact locked flag key (`lockedByRepair` vs legacy `repairLocked`)
        const lockStyle =
          Object.prototype.hasOwnProperty.call(c, "repairLocked") && !Object.prototype.hasOwnProperty.call(c, "lockedByRepair")
            ? 1
            : Object.prototype.hasOwnProperty.call(c, "lockedByRepair")
              ? 0
              : 2;
        enc.putUniform(lockStyle, 3);
        if (lockStyle === 0) enc.putBit(Boolean(c.lockedByRepair), 600);
        else if (lockStyle === 1) enc.putBit(Boolean(c.repairLocked), 600);
        enc.putBit(c.repairDoneAt !== undefined, 500);
        if (c.repairDoneAt !== undefined) {
          enc.putRelativeTimestamp(c.repairDoneAt, anchorMs, { nullable: true, preferPast: false });
        }
      }
    }
  }

  const ovs = Array.isArray(book.activeOverlays) ? book.activeOverlays : [];
  enc.putBit(ovs.length > 0, 800);
  if (ovs.length > 0) {
    enc.putVarUInt(ovs.length);
    for (const o of ovs) {
      const obj = isPlainObject(o) ? o : {};
      const kindIdx = schema.OVERLAY_KIND_INDEX.get(String(obj.kind || ""));
      enc.putUniform(kindIdx !== undefined ? kindIdx : schema.OVERLAY_KINDS.length, schema.OVERLAY_KINDS.length + 1);
      if (kindIdx === undefined) enc.putString(String(obj.kind || ""));
      enc.putBit(typeof obj.id === "string", 3600);
      if (typeof obj.id === "string") enc.putString(obj.id);
      const knownCard = typeof obj.cardId === "string" && schema.COLLECTIBLE_INDEX.has(obj.cardId);
      enc.putBit(knownCard, 3200);
      if (knownCard) enc.putUniform(schema.COLLECTIBLE_INDEX.get(obj.cardId), schema.COLLECTIBLE_IDS.length);
      enc.putBit(typeof obj.label === "string", 2400);
      if (typeof obj.label === "string") enc.putString(obj.label);
      enc.putBit(typeof obj.detail === "string", 2400);
      if (typeof obj.detail === "string") enc.putString(obj.detail);
      const accIdx = schema.OVERLAY_ACCENT_INDEX.get(String(obj.accent || ""));
      enc.putUniform(accIdx !== undefined ? accIdx + 1 : 0, schema.OVERLAY_ACCENTS.length + 1);
      const hasTarget = obj.targetCardId !== undefined;
      enc.putBit(hasTarget, 2800);
      if (hasTarget) {
        const knownT = obj.targetCardId != null && schema.COLLECTIBLE_INDEX.has(String(obj.targetCardId));
        enc.putBit(knownT, 3200);
        if (knownT) enc.putUniform(schema.COLLECTIBLE_INDEX.get(String(obj.targetCardId)), schema.COLLECTIBLE_IDS.length);
      }
      const presetIdx = obj.presetId !== undefined && schema.PRESET_INDEX.has(String(obj.presetId))
        ? schema.PRESET_INDEX.get(String(obj.presetId)) + 1
        : 0;
      enc.putUniform(presetIdx, schema.PRESET_IDS.length + 1);
      enc.putBit(obj.expiresAt !== undefined, 2800);
      if (obj.expiresAt !== undefined) {
        enc.putRelativeTimestamp(obj.expiresAt, anchorMs, { nullable: true, preferPast: false });
      }
      enc.putBit(isSafeNonNegInt(obj.chargesLeft, 999), 400);
      if (isSafeNonNegInt(obj.chargesLeft, 999)) enc.putVarUInt(obj.chargesLeft);
      enc.putBit(isSafeNonNegInt(obj.value, 999_999), 400);
      if (isSafeNonNegInt(obj.value, 999_999)) enc.putVarUInt(obj.value);
    }
  }

  // --- K. TradeShop, Economy, AltMeter, SleepClock, Stats, CardAdjustmentNotices ---
  const ts = isPlainObject(book.tradeShop) ? book.tradeShop : null;
  enc.putBit(Boolean(ts), 1200);
  if (ts) {
    enc.putYmdDate(ts.day || null);
    enc.putVarUInt(isSafeNonNegInt(ts.revision, 999_999) ? ts.revision : 0);
    const pv = isSafeNonNegInt(ts.priceVersion, 99) ? ts.priceVersion : 2;
    enc.putBit(pv === 2, 3600);
    if (pv !== 2) enc.putVarUInt(pv);
    for (const itemId of schema.TRADE_ITEM_IDS) {
      enc.putBit(Boolean(ts.stock?.[itemId]), 1600);
    }
    enc.putBit(Boolean(ts.heavenEquipped), 1400);
    const offers = Array.isArray(ts.offers) ? ts.offers.slice(0, 3) : [];
    enc.putUniform(offers.length, 4);
    for (const o of offers) {
      const cIdx = schema.COLLECTIBLE_INDEX.get(String(o?.cardId || "")) ?? 0;
      enc.putUniform(cIdx, schema.COLLECTIBLE_IDS.length);
      enc.putBit(o?.variant === "alt", 1400);
      enc.putBit(Boolean(o?.sold), 1200);
      const price = isSafeNonNegInt(o?.price, 999_999) ? o.price : 0;
      const div10 = price % 10 === 0;
      enc.putBit(div10, 3600);
      enc.putVarUInt(div10 ? price / 10 : price);
    }
  }

  const ec = isPlainObject(book.economy) ? book.economy : null;
  const ecIsDefault = Boolean(
    !ec ||
      (ec.availableCents === 2500 &&
        (ec.rubySpend || 0) === 0 &&
        (ec.stamps || 0) === 0 &&
        Object.keys(ec).length === 3),
  );
  enc.putBit(!ecIsDefault, 1800);
  if (!ecIsDefault) {
    enc.putBit(isSafeNonNegInt(ec.availableCents, 99_999_999), 3800);
    if (isSafeNonNegInt(ec.availableCents, 99_999_999)) enc.putVarUInt(ec.availableCents);
    enc.putVarUInt(isSafeNonNegInt(ec.rubySpend, 99_999_999) ? ec.rubySpend : 0);
    enc.putVarUInt(isSafeNonNegInt(ec.stamps, 999) ? ec.stamps : 0);
  }

  const am = isPlainObject(book.altMeter) ? book.altMeter : null;
  const amNonDefault = Boolean(am && ((am.value || 0) > 0 || (am.max ?? 100) !== 100 || (am.lastAccrualAt || 0) > 0));
  enc.putBit(amNonDefault, 1400);
  if (amNonDefault) {
    enc.putVarUInt(isSafeNonNegInt(am.value, 10_000) ? am.value : 0);
    const stdMax = (am.max ?? 100) === 100;
    enc.putBit(stdMax, 3900);
    if (!stdMax) enc.putVarUInt(isSafeNonNegInt(am.max, 10_000) ? am.max : 100);
    enc.putRelativeTimestamp(am.lastAccrualAt || 0, anchorMs, { nullable: false, preferPast: true });
  }

  const sc = isPlainObject(book.sleepClock) ? book.sleepClock : null;
  const scNonDefault = Boolean(
    sc &&
      ((sc.lastActionAt || 0) > 0 ||
        sc.lastClaimDay != null ||
        (sc.claimableCoins || 0) > 0 ||
        sc.violatedMidnightDay !== undefined ||
        sc.eligibleDay !== undefined),
  );
  enc.putBit(scNonDefault, 1400);
  if (scNonDefault) {
    enc.putRelativeTimestamp(sc.lastActionAt || 0, anchorMs, { nullable: false, preferPast: true });
    enc.putYmdDate(sc.lastClaimDay ?? null);
    enc.putVarUInt(isSafeNonNegInt(sc.claimableCoins, 999_999) ? sc.claimableCoins : 0);
    enc.putBit(sc.violatedMidnightDay !== undefined, 300);
    if (sc.violatedMidnightDay !== undefined) enc.putYmdDate(sc.violatedMidnightDay ?? null);
    enc.putBit(sc.eligibleDay !== undefined, 300);
    if (sc.eligibleDay !== undefined) enc.putYmdDate(sc.eligibleDay ?? null);
  }

  const st = isPlainObject(book.stats) ? book.stats : null;
  const stNZ = st
    ? schema.STAT_KEYS
        .map((k, i) => (isSafeNonNegInt(st[k], 1e12) && st[k] > 0 ? i : -1))
        .filter((i) => i >= 0)
    : [];
  enc.putBit(stNZ.length > 0, 2200);
  if (stNZ.length > 0) {
    enc.putIndexSet(stNZ, schema.STAT_KEYS.length);
    for (const i of stNZ) enc.putVarUInt(st[schema.STAT_KEYS[i]]);
  }

  const notices = isPlainObject(book.cardAdjustmentNotices) ? book.cardAdjustmentNotices : null;
  const anyNoticeActive = Boolean(
    notices &&
      schema.OWNER_RELEASES.some((r) => {
        const n = notices[r.id];
        return isPlainObject(n) && (n.seen === true || (Array.isArray(n.cardIds) && n.cardIds.length > 0));
      }),
  );
  enc.putBit(anyNoticeActive, 1000);
  if (anyNoticeActive) {
    for (const r of schema.OWNER_RELEASES) {
      const n = notices[r.id];
      const held = Boolean(Array.isArray(n?.cardIds) && n.cardIds.length > 0);
      const seen = Boolean(n?.seen === true);
      enc.putBit(held, 1200);
      enc.putBit(seen, 1200);
    }
  }

  // --- L. Legacy v4 fields (0 bits beyond 1 flag in normal v6 saves!) ---
  const hasVaults = isPlainObject(book.vaults) && Object.keys(book.vaults).some((k) => schema.VAULT_INDEX.has(k));
  const hasLastPack = isPlainObject(book.lastPack) && (book.lastPack.id != null || (book.lastPack.streak || 0) > 0);
  const hasEffects = isPlainObject(book.effects) && (
    book.effects.signpost != null ||
    (book.effects.nextPack?.extraCards || 0) > 0 ||
    Boolean(book.effects.nextPack?.unownedBoost) ||
    book.effects.clue != null
  );
  const hasAdv = isPlainObject(book.adventure) && (
    (book.adventure.goldDust || 0) > 0 ||
    book.adventure.lastNpc != null ||
    (Array.isArray(book.adventure.visited) && book.adventure.visited.length > 0) ||
    (Array.isArray(book.adventure.met) && book.adventure.met.length > 0)
  );
  const hasLegacyMisc = Boolean(
    hasVaults ||
      hasLastPack ||
      hasEffects ||
      hasAdv ||
      (book.diceStreak || 0) > 0 ||
      (book.settledPacks || 0) > 0 ||
      (book.deckSwitchCooldownUntil || 0) > 0,
  );
  enc.putBit(hasLegacyMisc, 400);
  if (hasLegacyMisc) {
    enc.putBit(hasVaults, 2048);
    if (hasVaults) {
      const vIdx = schema.VAULT_IDS
        .map((vid, i) => (isPlainObject(book.vaults[vid]) ? i : -1))
        .filter((i) => i >= 0);
      enc.putIndexSet(vIdx, schema.VAULT_IDS.length);
      for (const i of vIdx) {
        const v = book.vaults[schema.VAULT_IDS[i]];
        enc.putRelativeTimestamp(v.anchor ?? null, anchorMs, { nullable: true, preferPast: true });
        // banked can carry up to 6 fractional digits (`r2(banked * 1e4) / 1e4`)
        const bankedScaled = Math.round((Number(v.banked) || 0) * 1_000_000);
        const isWhole = bankedScaled % 1_000_000 === 0;
        enc.putBit(isWhole, 3400);
        enc.putVarUInt(Math.max(0, isWhole ? bankedScaled / 1_000_000 : bankedScaled));
        enc.putVarUInt(isSafeNonNegInt(v.packs, 1e9) ? v.packs : 0);
        enc.putVarUInt(isSafeNonNegInt(v.stored, 1e7) ? v.stored : 0);
      }
    }
    enc.putBit(hasLastPack, 1200);
    if (hasLastPack) {
      const pIdx = book.lastPack.id != null ? schema.PACK_INDEX.get(String(book.lastPack.id)) : undefined;
      enc.putUniform(pIdx !== undefined ? pIdx + 1 : 0, schema.PACK_IDS.length + 1);
      enc.putVarUInt(isSafeNonNegInt(book.lastPack.streak, 999) ? book.lastPack.streak : 0);
    }
    enc.putBit(hasEffects, 800);
    if (hasEffects) {
      const sp = book.effects.signpost;
      const hasSp = isPlainObject(sp) && schema.COLLECTIBLE_INDEX.has(String(sp.cardId || ""));
      enc.putBit(hasSp, 1000);
      if (hasSp) {
        enc.putUniform(schema.COLLECTIBLE_INDEX.get(String(sp.cardId)), schema.COLLECTIBLE_IDS.length);
        enc.putVarUInt(isSafeNonNegInt(sp.packsLeft, 100) ? sp.packsLeft : 0);
      }
      enc.putVarUInt(isSafeNonNegInt(book.effects.nextPack?.extraCards, 99) ? book.effects.nextPack.extraCards : 0);
      enc.putBit(Boolean(book.effects.nextPack?.unownedBoost), 1000);
      const sources = Array.isArray(book.effects.nextPack?.extraSources) ? book.effects.nextPack.extraSources : [];
      enc.putVarUInt(sources.length);
      for (const s of sources) enc.putString(String(s));
      enc.putBit(book.effects.clue != null, 500);
      if (book.effects.clue != null) enc.putString(String(book.effects.clue));
    }
    enc.putBit(hasAdv, 1200);
    if (hasAdv) {
      enc.putVarUInt(isSafeNonNegInt(book.adventure.goldDust, 1e6) ? book.adventure.goldDust : 0);
      enc.putBit(book.adventure.lastNpc != null, 1200);
      if (book.adventure.lastNpc != null) enc.putString(String(book.adventure.lastNpc));
      const vis = Array.isArray(book.adventure.visited) ? book.adventure.visited : [];
      enc.putVarUInt(vis.length);
      for (const s of vis) enc.putString(String(s));
      const met = Array.isArray(book.adventure.met) ? book.adventure.met : [];
      enc.putVarUInt(met.length);
      for (const s of met) enc.putString(String(s));
    }
    enc.putVarUInt(isSafeNonNegInt(book.diceStreak, 999) ? book.diceStreak : 0);
    enc.putVarUInt(isSafeNonNegInt(book.settledPacks, 1e12) ? book.settledPacks : 0);
    enc.putRelativeTimestamp(book.deckSwitchCooldownUntil || 0, anchorMs, { nullable: false, preferPast: false });
  }

  // --- M. Nen Arena / Rhythm Duel (subVersion >= 3 only; v2 stream stays bit-identical) ---
  if (schema.subVersion >= 3) {
    writeNenArenaSection(enc, schema, book.nenArena);
  }
  // --- N. 066 Slimming Applied Targets (subVersion >= 6 only) ---
  if (schema.subVersion >= 6) {
    const slimIdx = [...new Set((Array.isArray(book.slimmingAppliedIds) ? book.slimmingAppliedIds : []).map(String))]
      .map((id) => schema.COLLECTIBLE_INDEX.get(id))
      .filter((i) => i !== undefined)
      .sort((a, b) => a - b);
    enc.putBit(slimIdx.length > 0, 1000);
    if (slimIdx.length > 0) enc.putIndexSet(slimIdx, schema.COLLECTIBLE_IDS.length);
  }
}

function isDefaultNenArena(raw) {
  if (!isPlainObject(raw)) return false;
  if (raw.match != null) return false;
  if (!Array.isArray(raw.duels) || raw.duels.length > 0) return false;
  const p = raw.profile;
  if (!isPlainObject(p)) return false;
  const keys = Object.keys(p);
  const allowed = new Set(["done", "seen", "wins", "gear", "journey", "gmStolen", "gmRepeats"]);
  if (keys.some((k) => !allowed.has(k))) return false;
  return (
    Array.isArray(p.done) && p.done.length === 0 &&
    p.seen === 0 &&
    Array.isArray(p.wins) && p.wins.length === 0 &&
    p.gear === null &&
    p.journey === true &&
    Array.isArray(p.gmStolen) && p.gmStolen.length === 0 &&
    p.gmRepeats === 0
  );
}

function writeNenArenaSection(enc, schema, raw) {
  if (!isPlainObject(raw)) {
    enc.putUniform(0, 3);
    return;
  }
  if (isDefaultNenArena(raw)) {
    enc.putUniform(1, 3);
    return;
  }
  enc.putUniform(2, 3);
  const p = isPlainObject(raw.profile) ? raw.profile : {};

  const idxOf = (arr, indexMap) =>
    [...new Set((Array.isArray(arr) ? arr : []).map((x) => indexMap.get(String(x))).filter((i) => i !== undefined))]
      .sort((a, b) => a - b);

  enc.putIndexSet(idxOf(p.done, schema.NEN_DONE_INDEX), schema.NEN_DONE_IDS.length);
  const seen = isSafeNonNegInt(p.seen, 3) ? p.seen : 0;
  enc.putUniform(seen, 4);
  enc.putIndexSet(idxOf(p.wins, schema.NEN_RIVAL_INDEX), schema.NEN_RIVAL_IDS.length);

  const gearIdx = p.gear != null ? schema.NEN_GEAR_INDEX.get(String(p.gear)) : undefined;
  enc.putUniform(gearIdx !== undefined ? gearIdx + 1 : 0, schema.NEN_GEAR_IDS.length + 1);

  enc.putBit(p.journey === true, 3600);
  enc.putBit(p.legacySeal === true, 256);
  const hasFirstDigit = Number.isInteger(p.firstDigit) && p.firstDigit >= 0 && p.firstDigit <= 9;
  enc.putUniform(hasFirstDigit ? p.firstDigit + 1 : 0, 11);

  const knownIdx = idxOf(p.known, schema.NEN_RIVAL_INDEX);
  enc.putBit(knownIdx.length > 0, 1600);
  if (knownIdx.length > 0) enc.putIndexSet(knownIdx, schema.NEN_RIVAL_IDS.length);

  const invitesIdx = idxOf(p.invites, schema.NEN_GUIDE_INDEX);
  enc.putBit(invitesIdx.length > 0, 1200);
  if (invitesIdx.length > 0) enc.putIndexSet(invitesIdx, schema.NEN_GUIDE_IDS.length);

  const readIdx = idxOf(p.read, schema.NEN_GUIDE_INDEX);
  enc.putBit(readIdx.length > 0, 1200);
  if (readIdx.length > 0) enc.putIndexSet(readIdx, schema.NEN_GUIDE_IDS.length);

  const medalIdx = idxOf(p.duelMedals, schema.NEN_MEDAL_INDEX);
  enc.putBit(medalIdx.length > 0, 800);
  if (medalIdx.length > 0) enc.putIndexSet(medalIdx, schema.NEN_MEDAL_IDS.length);

  const findIndices = (Array.isArray(p.finds) ? p.finds : [])
    .map((id) => schema.COLLECTIBLE_INDEX.get(String(id)))
    .filter((i) => i !== undefined);
  enc.putBit(findIndices.length > 0, 800);
  if (findIndices.length > 0) {
    enc.putVarUInt(findIndices.length);
    for (const ci of findIndices) enc.putUniform(ci, schema.COLLECTIBLE_IDS.length);
  }

  const cleanIdx = idxOf(p.clean, schema.NEN_RECORD_INDEX);
  enc.putBit(cleanIdx.length > 0, 800);
  if (cleanIdx.length > 0) enc.putIndexSet(cleanIdx, schema.NEN_RECORD_IDS.length);

  const rematchEntries = [];
  if (isPlainObject(p.rematches)) {
    for (const [rid, entry] of Object.entries(p.rematches)) {
      const ri = schema.NEN_RECORD_INDEX.get(String(rid));
      if (ri === undefined || !isPlainObject(entry)) continue;
      rematchEntries.push([ri, entry]);
    }
    rematchEntries.sort((a, b) => a[0] - b[0]);
  }
  enc.putBit(rematchEntries.length > 0, 600);
  if (rematchEntries.length > 0) {
    enc.putIndexSet(rematchEntries.map(([ri]) => ri), schema.NEN_RECORD_IDS.length);
    for (const [, entry] of rematchEntries) {
      enc.putVarUInt(isSafeNonNegInt(entry.n, 999_999) ? entry.n : 1);
      const isPending = entry.pending === true;
      enc.putBit(isPending, 1200);
      const cardIndices = isPending && Array.isArray(entry.cards)
        ? entry.cards.map((id) => schema.COLLECTIBLE_INDEX.get(String(id))).filter((i) => i !== undefined)
        : [];
      enc.putVarUInt(cardIndices.length);
      for (const ci of cardIndices) enc.putUniform(ci, schema.COLLECTIBLE_IDS.length);
    }
  }

  const gmStolenIdx = idxOf(p.gmStolen, schema.GM_INDEX);
  enc.putBit(gmStolenIdx.length > 0, 600);
  if (gmStolenIdx.length > 0) enc.putIndexSet(gmStolenIdx, schema.GM_IDS.length);

  enc.putVarUInt(isSafeNonNegInt(p.gmRepeats, 999_999) ? p.gmRepeats : 0);

  const legacyGmIdx = idxOf(p.legacyGm, schema.GM_INDEX);
  enc.putBit(legacyGmIdx.length > 0, 256);
  if (legacyGmIdx.length > 0) enc.putIndexSet(legacyGmIdx, schema.GM_IDS.length);

  const duels = (Array.isArray(raw.duels) ? raw.duels : []).filter(
    (d) => isPlainObject(d) && schema.NEN_RIVAL_INDEX.has(String(d.id)),
  );
  enc.putVarUInt(duels.length);
  for (const d of duels) {
    enc.putUniform(schema.NEN_RIVAL_INDEX.get(String(d.id)), schema.NEN_RIVAL_IDS.length);
    enc.putBit(d.mode === "clash", 1600);
    enc.putBit(d.advantage === true, 400);
  }
}

function readNenArenaSection(dec, schema) {
  const mode = dec.getUniform(3);
  if (mode === 0) return undefined;
  if (mode === 1) {
    return {
      profile: {
        done: [],
        seen: 0,
        wins: [],
        gear: null,
        journey: true,
        gmStolen: [],
        gmRepeats: 0,
      },
      match: null,
      duels: [],
    };
  }
  const done = dec.getIndexSet(schema.NEN_DONE_IDS.length).map((i) => schema.NEN_DONE_IDS[i]);
  const seen = dec.getUniform(4);
  const wins = dec.getIndexSet(schema.NEN_RIVAL_IDS.length).map((i) => schema.NEN_RIVAL_IDS[i]);
  const gearCode = dec.getUniform(schema.NEN_GEAR_IDS.length + 1);
  const gear = gearCode > 0 ? schema.NEN_GEAR_IDS[gearCode - 1] : null;
  const journey = dec.getBit(3600);
  const legacySeal = dec.getBit(256);
  const firstDigitCode = dec.getUniform(11);
  const known = dec.getBit(1600)
    ? dec.getIndexSet(schema.NEN_RIVAL_IDS.length).map((i) => schema.NEN_RIVAL_IDS[i])
    : null;
  const invites = dec.getBit(1200)
    ? dec.getIndexSet(schema.NEN_GUIDE_IDS.length).map((i) => schema.NEN_GUIDE_IDS[i])
    : null;
  const read = dec.getBit(1200)
    ? dec.getIndexSet(schema.NEN_GUIDE_IDS.length).map((i) => schema.NEN_GUIDE_IDS[i])
    : null;
  const duelMedals = dec.getBit(800)
    ? dec.getIndexSet(schema.NEN_MEDAL_IDS.length).map((i) => schema.NEN_MEDAL_IDS[i])
    : null;
  let finds = null;
  if (dec.getBit(800)) {
    const fLen = dec.getVarUInt(schema.COLLECTIBLE_IDS.length);
    finds = [];
    for (let i = 0; i < fLen; i += 1) {
      finds.push(schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)]);
    }
  }
  const clean = dec.getBit(800)
    ? dec.getIndexSet(schema.NEN_RECORD_IDS.length).map((i) => schema.NEN_RECORD_IDS[i])
    : null;
  let rematches = null;
  if (dec.getBit(600)) {
    const rKeys = dec.getIndexSet(schema.NEN_RECORD_IDS.length);
    rematches = {};
    for (const ri of rKeys) {
      const n = dec.getVarUInt(999_999);
      const pending = dec.getBit(1200);
      const cLen = dec.getVarUInt(schema.COLLECTIBLE_IDS.length);
      const cards = [];
      for (let i = 0; i < cLen; i += 1) {
        cards.push(schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)]);
      }
      rematches[schema.NEN_RECORD_IDS[ri]] = { n, pending, cards };
    }
  }
  const gmStolen = dec.getBit(600)
    ? dec.getIndexSet(schema.GM_IDS.length).map((i) => schema.GM_IDS[i])
    : [];
  const gmRepeats = dec.getVarUInt(999_999);
  const legacyGm = dec.getBit(256)
    ? dec.getIndexSet(schema.GM_IDS.length).map((i) => schema.GM_IDS[i])
    : null;

  const duelLen = dec.getVarUInt(schema.NEN_RIVAL_IDS.length);
  const duels = [];
  for (let i = 0; i < duelLen; i += 1) {
    const id = schema.NEN_RIVAL_IDS[dec.getUniform(schema.NEN_RIVAL_IDS.length)];
    const modeStr = dec.getBit(1600) ? "clash" : "magnet";
    const advantage = dec.getBit(400);
    duels.push({ id, mode: modeStr, advantage });
  }

  const profile = {
    done,
    seen,
    wins,
    gear,
    ...(known ? { known } : {}),
    ...(invites ? { invites } : {}),
    ...(read ? { read } : {}),
    ...(journey ? { journey: true } : {}),
    ...(legacySeal ? { legacySeal: true } : {}),
    ...(firstDigitCode > 0 ? { firstDigit: firstDigitCode - 1 } : {}),
    ...(duelMedals ? { duelMedals } : {}),
    ...(finds ? { finds } : {}),
    ...(clean ? { clean } : {}),
    ...(rematches ? { rematches } : {}),
    gmStolen,
    gmRepeats,
    ...(legacyGm ? { legacyGm } : {}),
  };

  return { profile, match: null, duels };
}

function readBookStateBinary(dec, schema, countsMap, ownedAnyIdx, anchorMs) {
  // --- A. Versions, rev, pass, boolean flags ---
  let bookVersion = 2;
  let rulesVersion = 4;
  let schemaVersion = 6;
  let growthVersion = schema.subVersion >= 7 ? 4 : schema.subVersion >= 6 ? 3 : 2;
  if (!dec.getBit(3600)) {
    bookVersion = dec.getVarUInt(999);
    rulesVersion = dec.getVarUInt(999);
    schemaVersion = dec.getVarUInt(999);
    growthVersion = dec.getVarUInt(999);
  }
  const rev = dec.getVarUInt();

  const passMode = dec.getUniform(3);
  let islandPass;
  if (passMode === 1) {
    islandPass = null;
  } else if (passMode === 2) {
    const portrait = schema.PORTRAIT_IDS[dec.getUniform(schema.PORTRAIT_IDS.length)];
    const name = dec.getString(64);
    islandPass = { name, portrait };
  }

  const firstSpellPackOpened = dec.getBit(2048);
  const firstSpellDuelCompleted = dec.getBit(2048);
  const blankMapCompleted = dec.getBit(1200);
  const villagerHealed = dec.getBit(1200);
  const tutorialStep = schema.TUTORIAL_STEPS[dec.getUniform(schema.TUTORIAL_STEPS.length)];

  // --- B. Permanent dex deltas & stereo ---
  const stereoIndices = dec.getIndexSet(schema.STEREO_IDS.length);
  const catalogStereoUnlocked = stereoIndices
    .map((i) => schema.STEREO_IDS[i])
    .sort((a, b) => schema.COLLECTIBLE_INDEX.get(a) - schema.COLLECTIBLE_INDEX.get(b));
  const extraCat = dec.getBit(300)
    ? dec.getIndexSet(schema.COLLECTIBLE_IDS.length).map((i) => schema.COLLECTIBLE_IDS[i])
    : [];
  const extraAlt = dec.getBit(300)
    ? dec.getIndexSet(schema.COLLECTIBLE_IDS.length).map((i) => schema.COLLECTIBLE_IDS[i])
    : [];

  const physicalOwned = [];
  const physicalAlts = [];
  for (const [cid, { normal, alt }] of countsMap.entries()) {
    if (normal > 0 || alt > 0) physicalOwned.push(cid);
    if (alt > 0) physicalAlts.push(cid);
  }
  const catalogUnlocked = [...new Set([...physicalOwned, ...extraCat, ...catalogStereoUnlocked])];
  const catalogAltUnlocked = [...new Set([...physicalAlts, ...extraAlt, ...catalogStereoUnlocked])];

  // --- C. Card EXP & v5Affixes ---
  const cardExp = readCardExpSection(dec, schema, countsMap);
  const v5Affixes = readAffixesSection(dec, schema, countsMap, ownedAnyIdx);

  // --- D. Presets & Deck ---
  const hasStdPresets = dec.getBit(3600);
  let activePresetId = "preset_1";
  let duelPresetId;
  let presets;
  let deck;
  if (hasStdPresets) {
    presets = {
      preset_1: { id: "preset_1", name: schema.DEFAULT_PRESET_NAMES.preset_1, deck: [] },
      preset_2: { id: "preset_2", name: schema.DEFAULT_PRESET_NAMES.preset_2, deck: [] },
      preset_3: { id: "preset_3", name: schema.DEFAULT_PRESET_NAMES.preset_3, deck: [] },
    };
    if (dec.getBit(2400)) {
      activePresetId = schema.PRESET_IDS[dec.getUniform(schema.PRESET_IDS.length)];
      const duelIdx = dec.getUniform(schema.PRESET_IDS.length + 1);
      if (duelIdx > 0) duelPresetId = schema.PRESET_IDS[duelIdx - 1];
      for (const pid of schema.PRESET_IDS) {
        const name = dec.getBit(1200) ? dec.getString(64) : schema.DEFAULT_PRESET_NAMES[pid];
        const pDeck = readDeckCardList(dec, schema, ownedAnyIdx);
        presets[pid] = { id: pid, name, deck: pDeck };
      }
    }
    const deckDiffers = dec.getBit(128);
    deck = deckDiffers ? readDeckCardList(dec, schema, ownedAnyIdx) : [...presets[activePresetId].deck];
  } else {
    deck = readDeckCardList(dec, schema, ownedAnyIdx);
  }

  // --- E. Packs, Vouchers, EventGauge & Main Story ---
  let unlockedPacks;
  if (!dec.getBit(2048)) {
    unlockedPacks = ["relic"];
  } else {
    unlockedPacks = [];
    for (const pid of schema.PACK_IDS) {
      if (dec.getBit(2048)) unlockedPacks.push(pid);
    }
  }
  const pendingUnlocks = dec.getBit(400)
    ? dec.getIndexSet(schema.PACK_IDS.length).map((i) => schema.PACK_IDS[i])
    : [];

  const freePacks = {};
  if (dec.getBit(1600)) {
    const fpIdx = dec.getIndexSet(schema.PACK_IDS.length);
    for (const i of fpIdx) {
      freePacks[schema.PACK_IDS[i]] = dec.getVarUInt(9999) + 1;
    }
  }

  let eventGauge = {
    current: 0,
    max: 100,
    overflowStored: 0,
    maxOverflow: 2,
    ready: false,
    lockedNextType: null,
    nextMainStoryId: null,
    completedMainStoryIds: [],
    spotlightActive: false,
  };
  if (dec.getBit(2048)) {
    const current = dec.getUniform(101);
    const overflowStored = dec.getVarUInt(1000);
    let max = 100;
    let maxOverflow = 2;
    if (!dec.getBit(3900)) {
      max = dec.getVarUInt(10_000);
      maxOverflow = dec.getVarUInt(10_000);
    }
    const ready = dec.getBit(1200);
    const spotlightActive = dec.getBit(600);
    const ltCode = dec.getUniform(4);
    const lockedNextType = ltCode === 1 ? "fortune" : ltCode === 2 ? "duel" : ltCode === 3 ? "story" : null;
    const nextCode = dec.getUniform(schema.STORY_IDS.length + 1);
    const nextMainStoryId = nextCode > 0 ? schema.STORY_IDS[nextCode - 1] : null;
    const completedMainStoryIds = [];
    if (dec.getBit(3400)) {
      const prefixLen = dec.getUniform(schema.STORY_IDS.length + 1);
      for (let i = 0; i < prefixLen; i += 1) completedMainStoryIds.push(schema.STORY_IDS[i]);
    } else {
      for (const sid of schema.STORY_IDS) {
        if (dec.getBit(2048)) completedMainStoryIds.push(sid);
      }
    }
    eventGauge = {
      current,
      max,
      overflowStored,
      maxOverflow,
      ready,
      lockedNextType,
      nextMainStoryId,
      completedMainStoryIds,
      spotlightActive,
    };
    if (dec.getBit(800)) eventGauge.chapter7Journeys = dec.getVarUInt(10_000);
    if (dec.getBit(800)) {
      eventGauge.waitingSince = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
    }
  }

  // --- F. Progression Registries ---
  const gmUnlocked = [];
  if (dec.getBit(800)) {
    for (const id of schema.GM_IDS) if (dec.getBit(2048)) gmUnlocked.push(id);
  }
  const seriesRewardsClaimed = dec.getBit(1000)
    ? dec.getIndexSet(schema.SERIES_IDS.length).map((i) => schema.SERIES_IDS[i])
    : [];
  const severed = dec.getBit(600)
    ? dec.getIndexSet(schema.COLLECTIBLE_IDS.length).map((i) => schema.COLLECTIBLE_IDS[i])
    : [];
  const spellsUsed = {};
  if (dec.getBit(1200)) {
    const spIdx = dec.getIndexSet(schema.SPELL_IDS.length);
    for (const i of spIdx) spellsUsed[schema.SPELL_IDS[i]] = dec.getVarUInt(99_999) + 1;
  }
  const guideClaimedSteps = dec.getBit(1200)
    ? dec.getIndexSet(schema.GUIDE_STEP_IDS.length).map((i) => schema.GUIDE_STEP_IDS[i])
    : [];

  let wishesUsed = 0;
  let storyPackCounter = 0;
  let blankMapProgress = 0;
  let cushionTargetId = null;
  let discoveredEggs = [];
  let knownOpponents = [];
  let gmExcludedIds = [];
  if (dec.getBit(1400)) {
    wishesUsed = dec.getVarUInt(99_999);
    storyPackCounter = dec.getVarUInt(99_999);
    blankMapProgress = dec.getVarUInt(999);
    if (dec.getBit(1000)) {
      cushionTargetId = schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)];
    }
    if (dec.getBit(1000)) {
      discoveredEggs = dec.getIndexSet(schema.EGG_IDS.length).map((i) => schema.EGG_IDS[i]);
    }
    if (dec.getBit(1000)) {
      knownOpponents = dec.getIndexSet(schema.NPC_IDS.length).map((i) => schema.NPC_IDS[i]);
    }
    if (dec.getBit(500)) {
      gmExcludedIds = dec.getIndexSet(schema.NPC_IDS.length).map((i) => schema.NPC_IDS[i]);
    }
  }

  // --- G. Island Map ---
  let islandMap = {
    unlocked: false,
    unlockedAt: null,
    gateVersion: 2,
    unlockedSites: [],
    achievements: [],
    rps: {
      championships: 0,
      clearedStage: 0,
      roundsWon: 0,
      matchesPlayed: 0,
      currentStreak: 0,
      bestStreak: 0,
      activeMatch: null,
    },
    minigames: {},
  };
  if (dec.getBit(1800)) {
    const unlocked = dec.getBit(3600);
    const unlockedAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
    const gateVersion = dec.getBit(3800) ? 2 : dec.getVarUInt(99);
    const rawSites = [];
    for (const sid of schema.SITE_IDS) if (dec.getBit(2048)) rawSites.push(sid);
    // Keep canonical order with `masadora_shop` first when present (matching unlockIslandMapState)
    const unlockedSites = rawSites.includes("masadora_shop")
      ? ["masadora_shop", ...rawSites.filter((s) => s !== "masadora_shop")]
      : rawSites;
    const achievements = [];
    for (const aid of schema.ACHIEVEMENT_IDS) if (dec.getBit(2048)) achievements.push(aid);
    const clearedStage = dec.getUniform(4);
    const championships = dec.getVarUInt(999_999);
    const roundsWon = dec.getVarUInt(999_999);
    const matchesPlayed = dec.getVarUInt(999_999);
    const currentStreak = dec.getVarUInt(999_999);
    const bestStreak = dec.getVarUInt(999_999);
    const minigames = {};
    for (const sid of schema.GENERIC_MINIGAME_SITE_IDS) {
      if (dec.getBit(1600)) {
        const mgStage = dec.getUniform(4);
        const wins = dec.getVarUInt(999_999);
        const plays = dec.getVarUInt(999_999);
        minigames[sid] = { wins, plays, clearedStage: mgStage, activeMatch: null };
      }
    }
    islandMap = {
      unlocked,
      unlockedAt,
      gateVersion,
      unlockedSites,
      achievements,
      rps: {
        championships,
        clearedStage,
        roundsWon,
        matchesPlayed,
        currentStreak,
        bestStreak,
        activeMatch: null,
      },
      minigames,
    };
  }

  // --- H. Designated Trials ---
  let designatedTrials = {
    discovered: [],
    completed: [],
    records: {},
    lastTriggeredAtEvents: null,
    pendingTrialId: null,
    pendingFromJourney: false,
    pendingStage: 1,
    activeAttempt: null,
  };
  if (dec.getBit(1400)) {
    const dtActiveIdx = dec.getIndexSet(schema.TRIAL_IDS.length);
    const discovered = [];
    const completed = [];
    const records = {};
    for (const i of dtActiveIdx) {
      const tid = schema.TRIAL_IDS[i];
      const isDisc = dec.getBit(3800);
      const hasRec = dec.getBit(3800);
      if (isDisc) discovered.push(tid);
      if (hasRec) {
        const clearedStage = dec.getUniform(4);
        const plays = dec.getVarUInt(999_999);
        const wins = dec.getVarUInt(999_999);
        const discoveredAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
        const lastFinishedAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
        records[tid] = { discoveredAt, clearedStage, lastFinishedAt, plays, wins };
        if (clearedStage >= 1) completed.push(tid);
      }
    }
    const lastTriggeredAtEvents = dec.getBit(1800) ? dec.getVarUInt(999_999) : null;
    const pendingTrialId = dec.getBit(400) ? schema.TRIAL_IDS[dec.getUniform(schema.TRIAL_IDS.length)] : null;
    const pendingFromJourney = dec.getBit(400);
    const pendingStage = dec.getUniform(3) + 1;
    designatedTrials = {
      discovered,
      completed,
      records,
      lastTriggeredAtEvents,
      pendingTrialId,
      pendingFromJourney,
      pendingStage,
      activeAttempt: null,
    };
  }

  // --- I. Widgets ---
  const widgets = {};
  if (dec.getBit(2048)) {
    const wIdx = dec.getIndexSet(schema.WIDGET_IDS.length);
    for (const i of wIdx) {
      const wid = schema.WIDGET_IDS[i];
      const hatched = dec.getBit(900);
      const hasProg = dec.getBit(1200);
      const hasChg = dec.getBit(1400);
      const hasAcc = dec.getBit(3000);
      const hasCd = dec.getBit(800);
      const hasTrig = dec.getBit(1200);
      const hasCustom = dec.getBit(1000);
      const hasExtra = dec.getBit(200);

      const progress = hasProg ? dec.getVarUInt(999_999) : 0;
      const charges = hasChg ? dec.getVarUInt(999) : 0;
      const accrualAt = hasAcc ? dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: true }) : 0;
      const cooldownUntil = hasCd ? dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: false }) : 0;
      const lastTriggeredAt = hasTrig ? dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: true }) : 0;
      const custom = {};
      if (hasCustom) {
        const cKeys = dec.getIndexSet(schema.WIDGET_CUSTOM_KEYS.length);
        for (const ci of cKeys) {
          const k = schema.WIDGET_CUSTOM_KEYS[ci];
          if (k === "isPaused" || k === "broken") {
            custom[k] = dec.getBit(2048);
          } else if (k === "arriveAt" || k === "repairUntil") {
            custom[k] = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: false });
          } else if (k === "repairTargetId" || k === "reservedCardId") {
            custom[k] = dec.getBit(3000)
              ? schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)]
              : null;
          } else if (k === "pausedElapsedMs") {
            const sec = dec.getVarUInt(Math.floor(Number.MAX_SAFE_INTEGER / 1000));
            const subMs = dec.getBit(500) ? dec.getUniform(1000) : 0;
            custom[k] = sec * 1000 + subMs;
          } else {
            custom[k] = dec.getSignedInt();
          }
        }
      }
      const entry = {
        cardId: wid,
        progress,
        charges,
        accrualAt,
        cooldownUntil,
        lastTriggeredAt,
        hatched,
        custom,
      };
      if (hasExtra) {
        if (dec.getBit(1000)) entry.stance = dec.getString(64);
        if (dec.getBit(1000)) {
          entry.targetCardId = dec.getBit(3000)
            ? schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)]
            : null;
        }
        if (dec.getBit(1000)) entry.maxCharges = dec.getVarUInt(999);
      }
      widgets[wid] = entry;
    }
  }

  // --- J. Consumables & Overlays ---
  const consumables = {};
  if (dec.getBit(1400)) {
    const consIdx = dec.getIndexSet(schema.CONSUMABLE_SPECS.length);
    for (const i of consIdx) {
      const spec = schema.CONSUMABLE_SPECS[i];
      if (dec.getBit(2800)) {
        consumables[spec.id] = { remaining: spec.baseMax, max: spec.baseMax, lockedByRepair: false };
      } else {
        const remaining = dec.getVarUInt(999);
        const max = dec.getBit(3400) ? spec.baseMax : dec.getVarUInt(999);
        const lockStyle = dec.getUniform(3);
        const entry = { remaining, max };
        if (lockStyle === 0) entry.lockedByRepair = dec.getBit(600);
        else if (lockStyle === 1) entry.repairLocked = dec.getBit(600);
        if (dec.getBit(500)) {
          entry.repairDoneAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: false });
        }
        consumables[spec.id] = entry;
      }
    }
  }

  const activeOverlays = [];
  if (dec.getBit(800)) {
    const count = dec.getVarUInt(128);
    for (let i = 0; i < count; i += 1) {
      const kindIdx = dec.getUniform(schema.OVERLAY_KINDS.length + 1);
      const kind = kindIdx < schema.OVERLAY_KINDS.length ? schema.OVERLAY_KINDS[kindIdx] : dec.getString(64);
      const o = {};
      if (dec.getBit(3600)) o.id = dec.getString(128);
      if (dec.getBit(3200)) o.cardId = schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)];
      o.kind = kind;
      if (dec.getBit(2400)) o.label = dec.getString(128);
      if (dec.getBit(2400)) o.detail = dec.getString(256);
      const accCode = dec.getUniform(schema.OVERLAY_ACCENTS.length + 1);
      if (accCode > 0) o.accent = schema.OVERLAY_ACCENTS[accCode - 1];
      if (dec.getBit(2800)) {
        o.targetCardId = dec.getBit(3200)
          ? schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)]
          : null;
      }
      const presetCode = dec.getUniform(schema.PRESET_IDS.length + 1);
      if (presetCode > 0) o.presetId = schema.PRESET_IDS[presetCode - 1];
      if (dec.getBit(2800)) {
        o.expiresAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: false });
      }
      if (dec.getBit(400)) o.chargesLeft = dec.getVarUInt(999);
      if (dec.getBit(400)) o.value = dec.getVarUInt(999_999);
      activeOverlays.push(o);
    }
  }

  // --- K. TradeShop, Economy, AltMeter, SleepClock, Stats, CardAdjustmentNotices ---
  let tradeShop;
  if (dec.getBit(1200)) {
    const day = dec.getYmdDate() ?? "";
    const revision = dec.getVarUInt(999_999);
    const priceVersion = dec.getBit(3600) ? 2 : dec.getVarUInt(99);
    const stock = {};
    for (const itemId of schema.TRADE_ITEM_IDS) {
      if (dec.getBit(1600)) stock[itemId] = 1;
    }
    const heavenEquipped = dec.getBit(1400);
    const offerCount = dec.getUniform(4);
    const offers = [];
    for (let i = 0; i < offerCount; i += 1) {
      const cardId = schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)];
      const variant = dec.getBit(1400) ? "alt" : "normal";
      const sold = dec.getBit(1200);
      const div10 = dec.getBit(3600);
      const rawP = dec.getVarUInt(999_999);
      const price = div10 ? rawP * 10 : rawP;
      offers.push({ cardId, variant, price, sold });
    }
    tradeShop = { day, revision, priceVersion, offers, stock, heavenEquipped };
  }

  let economy = { availableCents: 2500, rubySpend: 0, stamps: 0 };
  if (dec.getBit(1800)) {
    const hasCents = dec.getBit(3800);
    const availableCents = hasCents ? dec.getVarUInt(99_999_999) : 2500;
    const rubySpend = dec.getVarUInt(99_999_999);
    const stamps = dec.getVarUInt(999);
    economy = { availableCents, rubySpend, stamps };
  }

  let altMeter = { value: 0, max: 100, lastAccrualAt: 0 };
  if (dec.getBit(1400)) {
    const value = dec.getVarUInt(10_000);
    const max = dec.getBit(3900) ? 100 : dec.getVarUInt(10_000);
    const lastAccrualAt = dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: true });
    altMeter = { value, max, lastAccrualAt };
  }

  let sleepClock = { lastActionAt: 0, lastClaimDay: null, claimableCoins: 0 };
  if (dec.getBit(1400)) {
    const lastActionAt = dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: true });
    const lastClaimDay = dec.getYmdDate();
    const claimableCoins = dec.getVarUInt(999_999);
    sleepClock = { lastActionAt, lastClaimDay, claimableCoins };
    if (dec.getBit(300)) sleepClock.violatedMidnightDay = dec.getYmdDate();
    if (dec.getBit(300)) sleepClock.eligibleDay = dec.getYmdDate();
  }

  const stats = {
    harvests: 0,
    harvestCoinsTotal: 0,
    bestHarvest: 0,
    lastHarvest: 0,
    widgetActions: 0,
    widgetCoinsTotal: 0,
    packCoinsSpent: 0,
    battlesWon: 0,
    eventsDone: 0,
    spellsCast: 0,
    newCards: 0,
  };
  if (dec.getBit(2200)) {
    const stNZ = dec.getIndexSet(schema.STAT_KEYS.length);
    for (const i of stNZ) {
      stats[schema.STAT_KEYS[i]] = dec.getVarUInt(1e12);
    }
  }

  const cardAdjustmentNotices = {};
  const anyNoticeActive = dec.getBit(1000);
  for (const r of schema.OWNER_RELEASES) {
    if (!anyNoticeActive) {
      cardAdjustmentNotices[r.id] = { cardIds: [], seen: false };
    } else {
      const held = dec.getBit(1200);
      const seen = dec.getBit(1200);
      cardAdjustmentNotices[r.id] = { cardIds: held ? [...r.cardIds] : [], seen };
    }
  }

  // --- L. Legacy v4 fields ---
  const vaults = {};
  let lastPack = { id: null, streak: 0 };
  let effects = { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null };
  let adventure = { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 };
  let diceStreak = 0;
  let settledPacks = 0;
  let deckSwitchCooldownUntil = 0;
  if (dec.getBit(400)) {
    if (dec.getBit(2048)) {
      const vIdx = dec.getIndexSet(schema.VAULT_IDS.length);
      for (const i of vIdx) {
        const anchor = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
        const isWhole = dec.getBit(3400);
        const bankedRaw = dec.getVarUInt(1e12);
        const banked = isWhole ? bankedRaw : bankedRaw / 1_000_000;
        const packs = dec.getVarUInt(1e9);
        const stored = dec.getVarUInt(1e7);
        vaults[schema.VAULT_IDS[i]] = { anchor, banked, packs, stored };
      }
    }
    if (dec.getBit(1200)) {
      const pCode = dec.getUniform(schema.PACK_IDS.length + 1);
      const id = pCode > 0 ? schema.PACK_IDS[pCode - 1] : null;
      const streak = dec.getVarUInt(999);
      lastPack = { id, streak };
    }
    if (dec.getBit(800)) {
      const signpost = dec.getBit(1000)
        ? {
            cardId: schema.COLLECTIBLE_IDS[dec.getUniform(schema.COLLECTIBLE_IDS.length)],
            packsLeft: dec.getVarUInt(100),
          }
        : null;
      const extraCards = dec.getVarUInt(99);
      const unownedBoost = dec.getBit(1000);
      const srcLen = dec.getVarUInt(32);
      const extraSources = [];
      for (let i = 0; i < srcLen; i += 1) extraSources.push(dec.getString(64));
      const clue = dec.getBit(500) ? dec.getString(256) : null;
      effects = {
        signpost,
        nextPack: {
          extraCards,
          unownedBoost,
          ...(extraSources.length > 0 ? { extraSources } : {}),
        },
        clue,
      };
    }
    if (dec.getBit(1200)) {
      const goldDust = dec.getVarUInt(1e6);
      const lastNpc = dec.getBit(1200) ? dec.getString(64) : null;
      const visLen = dec.getVarUInt(256);
      const visited = [];
      for (let i = 0; i < visLen; i += 1) visited.push(dec.getString(64));
      const metLen = dec.getVarUInt(256);
      const met = [];
      for (let i = 0; i < metLen; i += 1) met.push(dec.getString(64));
      adventure = { battle: null, event: null, relics: [], visited, met, lastNpc, goldDust };
    }
    diceStreak = dec.getVarUInt(999);
    settledPacks = dec.getVarUInt(1e12);
    deckSwitchCooldownUntil = dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: false });
  }

  const nenArena = schema.subVersion >= 3 ? readNenArenaSection(dec, schema) : undefined;
  let slimmingAppliedIds;
  if (schema.subVersion >= 6) {
    slimmingAppliedIds = dec.getBit(1000)
      ? dec.getIndexSet(schema.COLLECTIBLE_IDS.length).map((i) => schema.COLLECTIBLE_IDS[i])
      : [];
  }

  return {
    bookVersion,
    rulesVersion,
    schemaVersion,
    growthVersion,
    economy,
    rev,
    ...(islandPass !== undefined ? { islandPass } : {}),
    deck,
    growth: {},
    affixStacks: {},
    cardExp,
    vaults,
    severed,
    spellsUsed,
    wishesUsed,
    freePacks,
    unlockedPacks,
    pendingUnlocks,
    diceStreak,
    settledPacks,
    lastPack,
    effects,
    adventure,
    ...(nenArena !== undefined ? { nenArena } : {}),
    ...(slimmingAppliedIds !== undefined && slimmingAppliedIds.length > 0 ? { slimmingAppliedIds } : {}),
    stats,
    tutorial: { step: tutorialStep },
    shatteredLog: [],
    counters: {},
    roam: { seen: [] },
    guideClaimedSteps,
    seriesRewardsClaimed,
    betaMigration: null,
    activePresetId,
    ...(duelPresetId !== undefined ? { duelPresetId } : {}),
    ...(presets ? { presets } : {}),
    deckSwitchCooldownUntil,
    v5Affixes,
    widgets,
    activeTempBuffs: [],
    activeOverlays,
    firstSpellPackOpened,
    firstSpellDuelCompleted,
    eventGauge,
    cushionTargetId,
    altMeter,
    sleepClock,
    pendingEventPreview: null,
    storyPackCounter,
    blankMapProgress,
    blankMapCompleted,
    ...(tradeShop ? { tradeShop } : {}),
    islandMap,
    designatedTrials,
    villagerHealed,
    discoveredEggs,
    knownOpponents,
    gmUnlocked,
    gmExcludedIds,
    consumables,
    catalogUnlocked,
    catalogAltUnlocked,
    catalogStereoUnlocked,
    cardAdjustmentNotices,
  };
}

/**
 * Encodes a complete normalized progress snapshot into the compact rANS binary
 * stream + optional zero-loss residual overflow patch.
 * Returns `{ ransBytes, overflowBytes, hasOverflow, diagnostics }`.
 */
export function encodeProgressV2Payload(
  {
    coins,
    luck,
    starterClaimed,
    starterWelcomeGranted,
    pocketCharges,
    diceCharges,
    coinAccrualAt,
    diceAccrualAt,
    paidPacksCount,
    claimedMilestones,
    username,
    portraitIndex,
    countsMap,
    catalogStereoUnlocked,
    bookState,
    legacyJoin,
    extensions = null,
  },
  schema = CODEC_SCHEMA_V2,
) {
  const hasBookState = isPlainObject(bookState);
  const hasLegacyJoin = isPlainObject(legacyJoin);
  const anchorMs = collectAnchorTimestamp({ coinAccrualAt, diceAccrualAt }, hasBookState ? bookState : null);

  const enc = new RansEncoder();

  // --- 1. Top-level Profile Header ---
  enc.putBit(Boolean(starterClaimed), 3800);
  enc.putBit(Boolean(starterWelcomeGranted), 3800);
  enc.putBit(hasBookState, 3800);
  enc.putBit(hasLegacyJoin, 400);
  enc.putUniform(Math.max(0, Math.min(MAX_LUCK, Math.floor(luck))), MAX_LUCK + 1);
  enc.putUniform(Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, Math.floor(pocketCharges))), TORAEMON_POCKET.maxCharges + 1);
  enc.putUniform(Math.max(0, Math.min(RISK_DICE_CHARGE.ownedMaxCharges, Math.floor(diceCharges))), RISK_DICE_CHARGE.ownedMaxCharges + 1);
  enc.putUniform(Math.max(0, Math.min(schema.PORTRAIT_IDS.length, Math.floor(portraitIndex))), schema.PORTRAIT_IDS.length + 1);
  const coinLimit = schema.maxCoins ?? MAX_COINS;
  enc.putVarUInt(Math.max(0, Math.min(coinLimit, Math.floor(coins))));
  enc.putVarUInt(Math.max(0, Math.min(MAX_PAID_PACKS, Math.floor(paidPacksCount))));
  enc.putAnchorMs(anchorMs);
  enc.putRelativeTimestamp(coinAccrualAt > 0 ? coinAccrualAt : null, anchorMs, { nullable: true, preferPast: true });
  enc.putRelativeTimestamp(diceAccrualAt != null && diceAccrualAt > 0 ? diceAccrualAt : null, anchorMs, { nullable: true, preferPast: true });

  const cleanUser = typeof username === "string" && username.trim() ? username.trim() : null;
  enc.putBit(Boolean(cleanUser), 800);
  if (cleanUser) enc.putString(cleanUser);

  // Claimed milestones (known bitset + optional unknown fallback)
  const msSet = new Set(Array.isArray(claimedMilestones) ? claimedMilestones : []);
  const unknownMilestones = [...msSet].filter((m) => !schema.MILESTONE_INDEX.has(m));
  for (const mid of schema.MILESTONE_IDS) enc.putBit(msSet.has(mid), 1600);
  enc.putBit(unknownMilestones.length > 0, 128);
  if (unknownMilestones.length > 0) {
    enc.putVarUInt(unknownMilestones.length);
    for (const m of unknownMilestones) enc.putString(m);
  }

  // --- 2. Collection (Hypergeometric combinatorial bitmaps + skewed copy priors) ---
  const ownedNormIdx = [];
  const ownedAltIdx = [];
  const ownedAnyIdx = [];
  for (let i = 0; i < schema.COLLECTIBLE_IDS.length; i += 1) {
    const e = countsMap.get(schema.COLLECTIBLE_IDS[i]);
    if (!e) continue;
    if (e.normal > 0) ownedNormIdx.push(i);
    if (e.alt > 0) ownedAltIdx.push(i);
    if (e.normal > 0 || e.alt > 0) ownedAnyIdx.push(i);
  }

  enc.putIndexSet(ownedNormIdx, schema.COLLECTIBLE_IDS.length);
  for (const i of ownedNormIdx) {
    const n = countsMap.get(schema.COLLECTIBLE_IDS[i]).normal;
    if (n <= 5) enc.putSymbol(n - 1, MODELS.normCopy);
    else if (n <= 7) {
      enc.putSymbol(5, MODELS.normCopy);
      enc.putUniform(n - 6, 2);
    } else if (n <= 15) {
      enc.putSymbol(6, MODELS.normCopy);
      enc.putUniform(n - 8, 8);
    } else {
      enc.putSymbol(7, MODELS.normCopy);
      enc.putVarUInt(n - 16);
    }
  }

  enc.putIndexSet(ownedAltIdx, schema.COLLECTIBLE_IDS.length);
  for (const i of ownedAltIdx) {
    const a = countsMap.get(schema.COLLECTIBLE_IDS[i]).alt;
    if (a <= 3) enc.putSymbol(a - 1, MODELS.altCopy);
    else {
      enc.putSymbol(3, MODELS.altCopy);
      enc.putVarUInt(a - 4);
    }
  }

  // --- 3. Legacy Join (native compact encoding for `{ grantCoins, joinedAt }`) ---
  if (hasLegacyJoin) {
    const stdLegacy =
      isSafeNonNegInt(legacyJoin.grantCoins, schema.maxCoins ?? MAX_COINS) &&
      (legacyJoin.joinedAt === undefined || isSafeNonNegInt(legacyJoin.joinedAt));
    enc.putBit(stdLegacy, 3600);
    if (stdLegacy) {
      enc.putVarUInt(legacyJoin.grantCoins);
      enc.putBit(legacyJoin.joinedAt !== undefined, 3200);
      if (legacyJoin.joinedAt !== undefined) {
        enc.putRelativeTimestamp(legacyJoin.joinedAt, anchorMs, { nullable: false, preferPast: true });
      }
    }
  }

  // --- 4. BookState (or standalone stereo list when bookState is absent) ---
  if (hasBookState) {
    writeBookStateBinary(enc, schema, bookState, countsMap, ownedAnyIdx, anchorMs);
  } else {
    const stereoIdx = [...new Set((Array.isArray(catalogStereoUnlocked) ? catalogStereoUnlocked : []).map(String))]
      .map((id) => schema.STEREO_INDEX.get(id))
      .filter((i) => i !== undefined)
      .sort((a, b) => a - b);
    enc.putIndexSet(stereoIdx, schema.STEREO_IDS.length);
  }

  const ransBytes = enc.finish();

  // --- 5. Universal Lossless Residual Verification ---
  // Decode the binary stream we just produced and diff against the canonical input!
  // Normal v6 states produce ZERO residual (`hasOverflow = false`, 0 extra bytes).
  // Any unknown future field, nested key, unknown enum, or in-flight match/battle
  // automatically flows into `overflowBytes` so NOTHING can ever be lost!
  const reconstructed = decodeProgressV2Binary(ransBytes, schema);
  const overflowDoc = {};
  let hasOverflow = false;

  if (hasBookState) {
    // Strip intentionally non-persisted keys (matching GI2 v1: `cardAffixes`, `betaMigration`)
    // and apply the canonical catalog invariant (physical ownership & stereo unlocks are
    // always part of permanent catalogUnlocked / catalogAltUnlocked).
    const targetBook = {};
    for (const [k, v] of Object.entries(bookState)) {
      if (k === "cardAffixes" || k === "betaMigration" || v === undefined) continue;
      targetBook[k] = v;
    }
    const physicalOwnedIds = [];
    const physicalAltIds = [];
    for (const [cid, { normal, alt }] of countsMap.entries()) {
      if (normal > 0 || alt > 0) physicalOwnedIds.push(cid);
      if (alt > 0) physicalAltIds.push(cid);
    }
    const stereoIdsForUnion = Array.isArray(bookState.catalogStereoUnlocked)
      ? bookState.catalogStereoUnlocked.map(String)
      : [];
    if (Array.isArray(targetBook.catalogUnlocked)) {
      targetBook.catalogUnlocked = [...new Set([...targetBook.catalogUnlocked.map(String), ...physicalOwnedIds, ...stereoIdsForUnion])];
    }
    if (Array.isArray(targetBook.catalogAltUnlocked)) {
      targetBook.catalogAltUnlocked = [...new Set([...targetBook.catalogAltUnlocked.map(String), ...physicalAltIds, ...stereoIdsForUnion])];
    }
    const bookPatch = computeResidualPatch(targetBook, reconstructed.bookState);
    if (bookPatch !== NO_DIFF) {
      overflowDoc.b = bookPatch;
      hasOverflow = true;
    }
  }

  if (hasLegacyJoin) {
    const legacyPatch = computeResidualPatch(legacyJoin, reconstructed.legacyJoin ?? {});
    if (legacyPatch !== NO_DIFF) {
      overflowDoc.l = legacyPatch;
      hasOverflow = true;
    }
  }

  const cleanExtensions = sanitizeExtensions(extensions);
  if (cleanExtensions) {
    overflowDoc.x = cleanExtensions;
    hasOverflow = true;
  }

  const overflowBytes = hasOverflow ? compressAuxJson(overflowDoc) : new Uint8Array(0);
  return {
    ransBytes,
    overflowBytes,
    hasOverflow,
    diagnostics: {
      ransBytes: ransBytes.length,
      overflowBytes: overflowBytes.length,
      hasOverflow,
      overflowKeys: hasOverflow ? Object.keys(overflowDoc.b || {}) : [],
      extensionNamespaces: cleanExtensions ? Object.keys(cleanExtensions) : [],
      overflowDoc: hasOverflow ? overflowDoc : null,
    },
  };
}

/** Decodes the core rANS binary stream (without applying any overflow patch yet). */
export function decodeProgressV2Binary(ransBytes, schema = CODEC_SCHEMA_V2) {
  const dec = new RansDecoder(ransBytes);

  const starterClaimed = dec.getBit(3800);
  const starterWelcomeGranted = dec.getBit(3800);
  const hasBookState = dec.getBit(3800);
  const hasLegacyJoin = dec.getBit(400);
  const luck = dec.getUniform(MAX_LUCK + 1);
  const pocketCharges = dec.getUniform(TORAEMON_POCKET.maxCharges + 1);
  const diceCharges = dec.getUniform(RISK_DICE_CHARGE.ownedMaxCharges + 1);
  const portraitIndex = dec.getUniform(schema.PORTRAIT_IDS.length + 1);
  const coinLimit = schema.maxCoins ?? MAX_COINS;
  const coins = dec.getVarUInt(coinLimit);
  const paidPacksCount = dec.getVarUInt(MAX_PAID_PACKS);
  const anchorMs = dec.getAnchorMs();
  const coinAccrualAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
  const diceAccrualAt = dec.getRelativeTimestamp(anchorMs, { nullable: true, preferPast: true });
  const username = dec.getBit(800) ? dec.getString(64) : null;

  const claimedMilestones = [];
  for (const mid of schema.MILESTONE_IDS) {
    if (dec.getBit(1600)) claimedMilestones.push(mid);
  }
  if (dec.getBit(128)) {
    const extraMsCount = dec.getVarUInt(16);
    for (let i = 0; i < extraMsCount; i += 1) claimedMilestones.push(dec.getString(64));
  }

  // Collection
  const countsMap = new Map();
  const ownedNormIdx = dec.getIndexSet(schema.COLLECTIBLE_IDS.length);
  for (const i of ownedNormIdx) {
    const sym = dec.getSymbol(MODELS.normCopy);
    let n;
    if (sym <= 4) n = sym + 1;
    else if (sym === 5) n = 6 + dec.getUniform(2);
    else if (sym === 6) n = 8 + dec.getUniform(8);
    else n = 16 + dec.getVarUInt(MAX_COPIES_PER_VARIANT);
    if (n <= 0 || n > MAX_COPIES_PER_VARIANT) {
      throw new RansCodecError("RANS_OUT_OF_BOUNDS", "藏卡普通张数越界。");
    }
    countsMap.set(schema.COLLECTIBLE_IDS[i], { normal: n, alt: 0 });
  }

  const ownedAltIdx = dec.getIndexSet(schema.COLLECTIBLE_IDS.length);
  for (const i of ownedAltIdx) {
    const sym = dec.getSymbol(MODELS.altCopy);
    const a = sym <= 2 ? sym + 1 : 4 + dec.getVarUInt(MAX_COPIES_PER_VARIANT);
    if (a <= 0 || a > MAX_COPIES_PER_VARIANT) {
      throw new RansCodecError("RANS_OUT_OF_BOUNDS", "藏卡异画张数越界。");
    }
    const id = schema.COLLECTIBLE_IDS[i];
    const entry = countsMap.get(id) || { normal: 0, alt: 0 };
    entry.alt = a;
    countsMap.set(id, entry);
  }

  const ownedAnyIdx = [];
  for (let i = 0; i < schema.COLLECTIBLE_IDS.length; i += 1) {
    if (countsMap.has(schema.COLLECTIBLE_IDS[i])) ownedAnyIdx.push(i);
  }

  let legacyJoin = null;
  if (hasLegacyJoin) {
    if (dec.getBit(3600)) {
      const grantCoins = dec.getVarUInt(schema.maxCoins ?? MAX_COINS);
      legacyJoin = { grantCoins };
      if (dec.getBit(3200)) {
        legacyJoin.joinedAt = dec.getRelativeTimestamp(anchorMs, { nullable: false, preferPast: true });
      }
    } else {
      legacyJoin = {};
    }
  }

  let bookState = null;
  let catalogStereoUnlocked = [];
  if (hasBookState) {
    bookState = readBookStateBinary(dec, schema, countsMap, ownedAnyIdx, anchorMs);
    catalogStereoUnlocked = bookState.catalogStereoUnlocked;
  } else {
    catalogStereoUnlocked = dec
      .getIndexSet(schema.STEREO_IDS.length)
      .map((i) => schema.STEREO_IDS[i])
      .sort((a, b) => schema.COLLECTIBLE_INDEX.get(a) - schema.COLLECTIBLE_INDEX.get(b));
  }

  dec.assertFinished();

  return {
    starterClaimed,
    starterWelcomeGranted,
    hasBookState,
    hasLegacyJoin,
    luck,
    pocketCharges,
    diceCharges,
    portraitIndex,
    coins,
    paidPacksCount,
    coinAccrualAt,
    diceAccrualAt,
    username,
    claimedMilestones,
    countsMap,
    catalogStereoUnlocked,
    bookState,
    legacyJoin,
  };
}

/**
 * Decodes both the rANS binary stream AND optional lossless overflow residual patch.
 */
export function decodeProgressV2Payload(ransBytes, overflowBytes = null, schema = CODEC_SCHEMA_V2) {
  const decoded = decodeProgressV2Binary(ransBytes, schema);
  decoded.extensions = null;
  if (overflowBytes && overflowBytes.length > 0) {
    const patchDoc = decompressAuxJson(overflowBytes, { maxBytes: MAX_OVERFLOW_BYTES });
    if (!isPlainObject(patchDoc)) {
      throw new RansCodecError("RANS_CORRUPT", "扩展数据格式异常。");
    }
    if (decoded.hasBookState && patchDoc.b !== undefined) {
      decoded.bookState = applyResidualPatch(decoded.bookState, patchDoc.b);
      decoded.bookState.betaMigration = null;
      if (Array.isArray(decoded.bookState.catalogStereoUnlocked)) {
        decoded.catalogStereoUnlocked = [...new Set(decoded.bookState.catalogStereoUnlocked.map(String))];
      }
    }
    if (decoded.hasLegacyJoin && patchDoc.l !== undefined) {
      decoded.legacyJoin = applyResidualPatch(decoded.legacyJoin ?? {}, patchDoc.l);
    }
    if (patchDoc.x !== undefined) {
      decoded.extensions = sanitizeExtensions(patchDoc.x);
    }
  }
  return decoded;
}
