import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  applyAdventureAction,
  prepareBookState,
} from "../adventure-actions.js";
import { createEmptyEventGauge } from "../domain/event-engine.ts";
import { GM_EASTER_EGG_SPECS } from "../domain/gm-eggs.ts";
import { buildTravelRoster } from "../spell-engine.js";

const catalogById = new Map(catalog.map((card) => [String(card.id), card]));
const NOW = 1_760_000_000_000;

function makeBook(gmUnlocked, extra = {}) {
  const collection = { "022|normal": 1 };
  const { bookState } = prepareBookState(
    {
      gmUnlocked: [...gmUnlocked],
      knownOpponents: ["rookie", "bounty"],
      eventGauge: { ...createEmptyEventGauge(), current: 0, ready: false },
      ...extra,
    },
    { collection, catalog, catalogById, now: NOW },
  );
  return { bookState, collection };
}

function gmToy(state, body, random = () => 0) {
  return applyAdventureAction("gm/toy", body, {
    ...state,
    catalog,
    catalogById,
    coins: 0,
    luck: 0,
    paidPacksCount: 0,
    now: NOW,
    random,
  });
}

test("GM cards expose only the intended existing entry points", () => {
  assert.equal(GM_EASTER_EGG_SPECS["-003"].uiEntry, "opponent");
  assert.equal(GM_EASTER_EGG_SPECS["-002"].uiEntry, "affix");
  assert.equal(GM_EASTER_EGG_SPECS["-001"].uiEntry, "foil");
  assert.equal(GM_EASTER_EGG_SPECS["-000"].uiEntry, "toy");
  assert.equal(GM_EASTER_EGG_SPECS["-002"].actionable, false);
  assert.equal(GM_EASTER_EGG_SPECS["-001"].actionable, false);
});

test("-003 uses a real opponent key, never the dead default event key, and is idempotent", () => {
  const state = makeBook(["-003"]);
  assert.ok(buildTravelRoster(state.bookState, "1039").some((entry) => entry.npcId === "bounty_hunter"));
  const first = gmToy(state, { cardId: "-003", targetId: "bounty" });
  assert.deepEqual(state.bookState.gmExcludedIds, ["bounty_hunter"]);
  assert.deepEqual(first.response.gmExcludedIds, ["bounty_hunter"]);
  assert.equal(state.bookState.gmExcludedIds.includes("neg_tax_audit"), false);
  assert.match(first.response.text, /bounty_hunter/);
  assert.equal(buildTravelRoster(state.bookState, "1039").some((entry) => entry.npcId === "bounty_hunter"), false);

  const repeat = gmToy(state, { cardId: "-003", targetId: "bounty" });
  assert.equal(repeat.changed, false);
  assert.deepEqual(state.bookState.gmExcludedIds, ["bounty_hunter"]);

  const restored = gmToy(state, { cardId: "-003", targetId: "bounty", remove: true });
  assert.equal(restored.changed, true);
  assert.deepEqual(state.bookState.gmExcludedIds, []);
  assert.ok(buildTravelRoster(state.bookState, "1039").some((entry) => entry.npcId === "bounty_hunter"));
});

test("-003 without a target chooses one valid roster opponent and never duplicates a blacklist entry", () => {
  const state = makeBook(["-003"], { knownOpponents: ["rookie"] });
  const first = gmToy(state, { cardId: "-003" }, () => 0);
  assert.equal(state.bookState.gmExcludedIds.length, 1);
  assert.equal(state.bookState.gmExcludedIds[0], "rookie");
  assert.match(first.response.text, /rookie/);

  const second = gmToy(state, { cardId: "-003" }, () => 0);
  assert.equal(state.bookState.gmExcludedIds.length, 2);
  assert.notEqual(state.bookState.gmExcludedIds[1], state.bookState.gmExcludedIds[0]);
  assert.equal(second.changed, true);
  assert.notEqual(second.response.text, first.response.text);
});

test("unlocked -000 primes the real event gauge once and repeated activation cannot mint a reward", () => {
  const state = makeBook(["-000"]);
  const first = gmToy(state, { cardId: "-000" });
  assert.equal(first.coinDelta, 0);
  assert.equal(state.bookState.eventGauge.current, state.bookState.eventGauge.max);
  assert.equal(state.bookState.eventGauge.ready, true);
  assert.equal(state.bookState.eventGauge.spotlightActive, true);

  const gauge = JSON.stringify(state.bookState.eventGauge);
  const second = gmToy(state, { cardId: "-000" });
  assert.equal(second.changed, false);
  assert.equal(second.coinDelta, 0);
  assert.equal(JSON.stringify(state.bookState.eventGauge), gauge);
});

test("-002 and -001 do not report a fake no-op success, while an ordinary save cannot invoke GM actions", () => {
  for (const cardId of ["-002", "-001"]) {
    const state = makeBook([cardId]);
    const before = JSON.stringify(state.bookState);
    assert.throws(
      () => gmToy(state, { cardId }),
      (error) => error?.code === "GM_TOY_UNAVAILABLE" && error?.status === 409,
    );
    assert.equal(JSON.stringify(state.bookState), before, cardId);
  }

  const ordinary = makeBook([]);
  assert.throws(
    () => gmToy(ordinary, { cardId: "-000" }),
    (error) => error?.code === "GM_LOCKED" && error?.status === 403,
  );
  assert.deepEqual(ordinary.bookState.gmUnlocked, []);
});

test("-003 rejects arbitrary event keys instead of persisting an ineffective exclusion", () => {
  const state = makeBook(["-003"]);
  const before = JSON.stringify(state.bookState);
  assert.throws(
    () => gmToy(state, { cardId: "-003", targetId: "neg_tax_audit" }),
    (error) => error?.code === "GM_TARGET_INVALID" && error?.status === 400,
  );
  assert.equal(JSON.stringify(state.bookState), before);
});
