/* ============================================================================
 * Greed Island V2 — Local vs Server Dual-Runtime Parity Suite (Layer 4)
 *
 * Replays identical seeded action scripts against BOTH production runtimes:
 *   1. Local browser backend (`src/storage/local-game-api.js`)
 *   2. Server HTTP runtime (`server/shared.mjs` + in-memory SQLite `NodeDatabase`)
 *
 * Catches dual-backend drift (like commit 3dc092e), divergent error codes,
 * divergent coin/XP/collection deltas, and local-to-cloud archive import bugs.
 * ============================================================================ */

import test from "node:test";
import assert from "node:assert/strict";
import { ADVENTURE_ROUTES } from "../../src/adventure-actions.js";
import { createRuntime, DEFAULTS } from "../../server/shared.mjs";
import { NodeDatabase } from "../../server/node-db.mjs";
import { GameApiError } from "../../src/storage/errors.js";
import { createMemorySnapshotStore } from "../../src/storage/index.js";
import { createLocalGameApi } from "../../src/storage/local-game-api.js";
import { PACK_LADDER_IDS } from "../../src/pack-ladder.js";
import {
  CATALOG,
  DEFAULT_VERIFY_NOW,
  createVerifyHarness,
  mulberry32,
} from "./invariants.mjs";

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;

function createServerHarness({ seed = 1, startNow = DEFAULT_VERIFY_NOW } = {}) {
  let clock = startNow;
  const db = new NodeDatabase(":memory:");
  let rng = mulberry32(seed);
  const runtime = createRuntime({
    db,
    config: { ...DEFAULTS },
    getCards: async () => CATALOG,
    secureCookies: false,
    corsOrigins: "",
    adminUsernames: "Ender",
    staticResponse: () => new Response("Not Found", { status: 404 }),
    now: () => clock,
    random: () => rng(),
  });

  let cookie = "";

  async function call(route, { method = "GET", body, headers = {} } = {}) {
    const reqHeaders = new Headers(headers);
    if (cookie) reqHeaders.set("cookie", cookie);
    if (body !== undefined) reqHeaders.set("content-type", "application/json");
    const req = new Request(`http://verify.local/api/${route}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const res = await runtime(req);
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";", 1)[0];
      if (/Max-Age=0/u.test(setCookie)) cookie = "";
      else cookie = pair;
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: json?.error?.code ?? "HTTP_ERROR",
        message: json?.error?.message ?? text,
      };
    }
    return { ok: true, status: res.status, data: json };
  }

  return {
    call,
    tick: (ms) => { clock += ms; },
    setNow: (ms) => { clock = ms; },
    setSeed: (s) => { rng = mulberry32(s); },
    now: () => clock,
    close: () => db.close(),
  };
}

function createLocalDriver({ seed = 1, startNow = DEFAULT_VERIFY_NOW, initialStore = null } = {}) {
  let clock = startNow;
  let rng = mulberry32(seed);
  const store = initialStore ?? createMemorySnapshotStore(null);
  const api = createLocalGameApi({ store, now: () => clock, random: () => rng() });

  async function call(route, { method = "GET", body, headers = {} } = {}) {
    try {
      const data = await api(route, { method, body, headers });
      return { ok: true, status: 200, data };
    } catch (err) {
      if (err instanceof GameApiError) {
        return {
          ok: false,
          status: err.status || 400,
          code: err.code || "API_ERROR",
          message: err.message,
        };
      }
      throw err;
    }
  }

  return {
    api,
    call,
    tick: (ms) => { clock += ms; },
    setNow: (ms) => { clock = ms; },
    setSeed: (s) => { rng = mulberry32(s); },
    now: () => clock,
  };
}

/** Normalize core gameplay state from GET auth/me + GET collection for strict comparison. */
async function readNormalizedState(driver) {
  const me = await driver.call("auth/me", { method: "GET" });
  const col = await driver.call("collection", { method: "GET" });
  assert.equal(me.ok, true, `auth/me failed: ${me.code}`);
  assert.equal(col.ok, true, `collection failed: ${col.code}`);

  const bs = me.data.bookState || {};
  const collectionMap = {};
  for (const item of col.data.items || col.data.cards || []) {
    const key = `${item.cardId ?? item.id}|${item.variant || "normal"}`;
    collectionMap[key] = item.copies;
  }
  return {
    coins: me.data.coins,
    luck: me.data.luck,
    paidPacksCount: me.data.paidPacksCount,
    deck: bs.deck || [],
    cardExp: bs.cardExp || {},
    freePacks: bs.freePacks || {},
    unlockedPacks: [...(bs.unlockedPacks || [])].sort(),
    catalogUnlocked: [...(bs.catalogUnlocked || [])].sort(),
    catalogAltUnlocked: [...(bs.catalogAltUnlocked || [])].sort(),
    eventsDone: bs.stats?.eventsDone ?? 0,
    diceCharges: me.data.dice?.charges ?? 0,
    collection: collectionMap,
  };
}

let parityStepSeq = 1;

async function stepBoth(local, server, label, route, opts = {}) {
  const stepSeed = 10_000 + parityStepSeq++;
  local.setSeed(stepSeed);
  server.setSeed(stepSeed);
  const [lRes, sRes] = await Promise.all([local.call(route, opts), server.call(route, opts)]);
  assert.equal(
    lRes.ok,
    sRes.ok,
    `[${label}] Local (${lRes.ok ? "ok" : lRes.code}) vs Server (${sRes.ok ? "ok" : sRes.code}) outcome diverged on ${route}`,
  );
  if (!lRes.ok) {
    assert.equal(
      lRes.code,
      sRes.code,
      `[${label}] Error code diverged on ${route}: local=${lRes.code} server=${sRes.code}`,
    );
    assert.equal(
      lRes.status,
      sRes.status,
      `[${label}] HTTP status diverged on ${route}: local=${lRes.status} server=${sRes.status}`,
    );
  }
  const [lState, sState] = await Promise.all([readNormalizedState(local), readNormalizedState(server)]);
  assert.deepStrictEqual(lState, sState, `[${label}] State diverged after ${route}`);
  return { lRes, sRes, state: lState };
}

/* ============================================================================
 * 1. Fresh Twin-Play Session Parity (auth -> starter -> book -> packs -> widget -> RPS)
 * ============================================================================ */
test("Layer-4 Parity [TWIN_SESSION]: Local and Server produce identical state across fresh gameplay", async () => {
  const SEED = 2026;
  const local = createLocalDriver({ seed: SEED });
  const server = createServerHarness({ seed: SEED });

  try {
    // 1. Guest sign-in
    const [lg, sg] = await Promise.all([
      local.call("auth/guest", { method: "POST", body: {} }),
      server.call("auth/guest", { method: "POST", body: {} }),
    ]);
    assert.equal(lg.ok, true);
    assert.equal(sg.ok, true);

    // 2. Starter open + idempotent replay
    await stepBoth(local, server, "starter-open", "starter/open", {
      method: "POST",
      body: { idempotencyKey: "parity-starter-1" },
    });
    const replay = await stepBoth(local, server, "starter-replay", "starter/open", {
      method: "POST",
      body: { idempotencyKey: "parity-starter-1" },
    });
    assert.equal(replay.lRes.data.replayed, true);
    assert.equal(replay.sRes.data.replayed, true);

    // 3. Equip starter 022 & claim after 15m
    await stepBoth(local, server, "equip-022", "book/deck", {
      method: "POST",
      body: { deck: ["022"] },
    });
    local.tick(15 * MIN_MS);
    server.tick(15 * MIN_MS);
    await stepBoth(local, server, "claim-022", "widgets/interact", {
      method: "POST",
      body: { cardId: "022", action: "primary" },
    });

    // 4. Open 5 paid relic packs + 1 idempotent replay
    for (let i = 1; i <= 5; i += 1) {
      await stepBoth(local, server, `relic-pack-${i}`, "packs/relic/open", {
        method: "POST",
        body: { idempotencyKey: `parity-relic-${i}` },
      });
    }
    await stepBoth(local, server, "relic-pack-replay", "packs/relic/open", {
      method: "POST",
      body: { idempotencyKey: "parity-relic-5" },
    });

    // 5. Rename preset, bind cushion, RPS start + play
    await stepBoth(local, server, "rename-preset", "presets/rename", {
      method: "POST",
      body: { presetId: "preset_1", name: "双端校验" },
    });
    await stepBoth(local, server, "bind-cushion", "book/bind-cushion", {
      method: "POST",
      body: { targetCardId: "022" },
    });
    if (ADVENTURE_ROUTES.includes("map/rps-start") && ADVENTURE_ROUTES.includes("map/rps-play")) {
      await stepBoth(local, server, "rps-start", "map/rps-start", { method: "POST", body: {} });
      await stepBoth(local, server, "rps-play", "map/rps-play", { method: "POST", body: { hand: "rock" } });
    }
  } finally {
    server.close();
  }
});

/* ============================================================================
 * 2. Cloud Import + Risky Dice (025) + Consumable Repair (032 -> 036) + Deck Swap Parity
 *    Directly guards against commit 3dc092e / b19ea36 dual-backend regressions!
 * ============================================================================ */
test("Layer-4 Parity [CLOUD_IMPORT_AND_DICE]: Local-to-cloud import, Risky Dice cooldown & XP, and 036 repair match 100%", async () => {
  const SEED = 777;
  const h = createVerifyHarness({
    coins: 500,
    luck: 10,
    collection: {
      "022|normal": 2,
      "025|normal": 1,
      "032|normal": 1,
      "036|normal": 1,
      "048|normal": 1,
    },
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: ["022", "025", "032", "036", "048"],
      consumables: { "032": { remaining: 1, max: 5, lockedByRepair: false } },
      deck: ["022", "025", "032", "036"],
    },
    seed: SEED,
    startNow: DEFAULT_VERIFY_NOW,
  });

  // Export local archive and import into server so both runtimes start identically!
  const exported = await h.api.exportMemoryCard();
  const server = createServerHarness({ seed: SEED, startNow: DEFAULT_VERIFY_NOW });
  const local = createLocalDriver({
    seed: SEED,
    startNow: DEFAULT_VERIFY_NOW,
    initialStore: h.store,
  });

  try {
    const sg = await server.call("auth/guest", { method: "POST", body: {} });
    assert.equal(sg.ok, true);
    const imp = await server.call("save/import-cloud", {
      method: "POST",
      body: { payload: JSON.stringify(exported.archive) },
    });
    assert.equal(imp.ok, true, `import-cloud failed: ${imp.code} ${imp.message}`);

    // Re-sync deterministic RNG streams by setting identical state & deck
    const [l0, s0] = await Promise.all([readNormalizedState(local), readNormalizedState(server)]);
    assert.deepStrictEqual(l0, s0, "Initial state diverged right after save/import-cloud");

    // Roll 025 Risky Dice -> verify identical luck/coins/charges AND zero unintended XP on both backends
    const roll = await stepBoth(local, server, "risk-dice-1", "luck/event", {
      method: "POST",
      body: { event: "risk_dice" },
    });
    assert.equal(roll.state.cardExp["025"] || 0, 0, "025 Risky Dice must never gain cardExp from rolling");

    // Unequip and re-equip 025 -> recharge clock must survive deck swap on BOTH backends (3dc092e regression!)
    await stepBoth(local, server, "unequip-025", "book/deck", {
      method: "POST",
      body: { deck: ["022", "032", "036"] },
    });
    await stepBoth(local, server, "reequip-025", "book/deck", {
      method: "POST",
      body: { deck: ["022", "025", "032", "036"] },
    });

    // Deplete last charge of 032 黄莺糖 -> stays at 0/5 -> submit to 036 Repair Shop -> repair after 6h
    await stepBoth(local, server, "use-last-032", "widgets/interact", {
      method: "POST",
      body: { cardId: "032", action: "use", targetCardId: "022" },
    });
    await stepBoth(local, server, "submit-032-repair", "widgets/interact", {
      method: "POST",
      body: { cardId: "036", targetCardId: "032" },
    });
    local.tick(6 * HOUR_MS);
    server.tick(6 * HOUR_MS);
    await stepBoth(local, server, "claim-032-repair", "widgets/interact", {
      method: "POST",
      body: { cardId: "036", action: "repair_claim" },
    });
  } finally {
    server.close();
  }
});

/* ============================================================================
 * 3. Error-Code & Status Parity Matrix
 * ============================================================================ */
test("Layer-4 Parity [ERROR_CODES]: Local and Server reject invalid actions with identical HTTP status & error codes", async () => {
  const local = createLocalDriver({ seed: 99 });
  const server = createServerHarness({ seed: 99 });

  try {
    await Promise.all([
      local.call("auth/guest", { method: "POST", body: {} }),
      server.call("auth/guest", { method: "POST", body: {} }),
    ]);
    await stepBoth(local, server, "starter", "starter/open", {
      method: "POST",
      body: { idempotencyKey: "err-starter" },
    });

    const invalidCases = [
      ["locked-pack", "packs/stereo_art/open", { idempotencyKey: "err-locked" }],
      ["unknown-pack", "packs/__missing__/open", {}],
      ["idempotency-conflict", "packs/relic/open", { idempotencyKey: "err-starter" }],
      ["duplicate-deck", "book/deck", { deck: ["022", "022"] }],
      ["unowned-deck-card", "book/deck", { deck: ["015"] }],
      ["dice-locked", "luck/event", { event: "risk_dice" }],
      ["invalid-luck-event", "luck/event", { event: "__invalid__" }],
      ["invalid-cushion", "book/bind-cushion", { targetCardId: "014" }],
      ...(ADVENTURE_ROUTES.includes("map/rps-play")
        ? [["invalid-rps-hand", "map/rps-play", { hand: "lizard" }]]
        : []),
      ["invalid-ack", "adventure/ack", { kind: "__invalid__" }],
      ["unowned-widget", "widgets/interact", { cardId: "015", choice: "coins" }],
    ];

    for (const [label, route, body] of invalidCases) {
      const res = await stepBoth(local, server, label, route, { method: "POST", body });
      assert.equal(res.lRes.ok, false, `Expected ${label} (${route}) to fail on both backends`);
    }
  } finally {
    server.close();
  }
});
