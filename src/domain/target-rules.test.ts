import test from "node:test";
import assert from "node:assert/strict";
import { applyAdventureAction } from "../adventure-actions.js";
import { createEmptyBookState, isGameDeckCard } from "../book-engine.js";
import { battleAction, startBattle } from "../spell-engine.js";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "./cards-catalog.ts";
import { evaluateWidgetViews, interactWithWidget } from "./widgets-engine.ts";
import { ensureConsumableStock, useConsumableCard } from "./consumables.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { getCardGrowthSpec } from "../cards/core/growth-curves.ts";
import { presentTile } from "../widgets/widget-presentation.ts";

const NOW = 1_750_000_000_000;

function adventureCtx(bookState: Record<string, any>, collection: Record<string, number>) {
  return {
    bookState,
    collection,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    coins: 500,
    luck: 0,
    paidPacksCount: 0,
    now: NOW,
    random: () => 0.5,
  };
}

test("1010 uses each target card's real growth curve, including hatched eggs, for all 94 eligible targets", () => {
  const targets = CARD_CATALOG.filter(
    (card) => isGameDeckCard(card) && card.rank !== "SS" && !RESERVED_EVENT_CARD_IDS.has(card.id),
  );
  assert.equal(targets.length, 94);

  for (const card of targets) {
    const spec = getCardGrowthSpec(card.id);
    assert.ok(spec, `${card.id} must have a card-number growth spec`);
    const bookState = {
      ...createEmptyBookState(),
      schemaVersion: 6,
      cardExp: { [card.id]: Math.max(0, spec.maxExp - 1) },
      widgets: spec.hatchExp > 0
        ? { [card.id]: { cardId: card.id, progress: spec.hatchExp, hatched: true } }
        : {},
    } as Record<string, any>;
    const collection = { [`${card.id}|normal`]: 1, "1010|normal": 1 };

    applyAdventureAction("spells/cast", { spellId: "1010", cardId: card.id }, adventureCtx(bookState, collection) as never);
    assert.equal(bookState.cardExp[card.id] ?? 0, spec.maxExp, `${card.id} must reach its own max EXP`);
  }
});

test("1010 rejects SS and limited targets without spending the spell", () => {
  for (const cardId of ["001", "005"]) {
    const bookState = { ...createEmptyBookState(), schemaVersion: 6 } as Record<string, any>;
    const collection = { [`${cardId}|normal`]: 1, "1010|normal": 1 };
    assert.throws(
      () => applyAdventureAction("spells/cast", { spellId: "1010", cardId }, adventureCtx(bookState, collection) as never),
      (err: { code?: string }) => err.code === "SPELL_TARGET_INVALID",
    );
    assert.equal(bookState.spellsUsed?.["1010"] || 0, 0);
  }
});

test("1008 refuses an empty-hand exchange before consuming the spell", () => {
  const bookState = { ...createEmptyBookState(), schemaVersion: 6 } as Record<string, any>;
  const collection = { "1008|normal": 1 };
  const ctx = {
    collection,
    catalog: [...CARD_CATALOG],
    catalogById: CARD_CATALOG_BY_ID,
    now: NOW,
    random: () => 0.5,
  };
  const battle = startBattle(bookState, { mode: "magnet", npcId: "rookie" } as never, ctx as never);
  battle.loot.cards = [];
  battle.pouch.coins = 0;
  battle.pouch.cards = [{ id: "049", variant: "normal", rank: "A", type: "slot", revealed: true }];

  assert.throws(
    () => battleAction(bookState, { kind: "spell", spellId: "1008" }, ctx as never),
    (err: { code?: string }) => err.code === "SPELL_TARGET_INVALID",
  );
  assert.equal(bookState.spellsUsed?.["1008"] || 0, 0);
  assert.equal(battle.pouch.cards.length, 1);
});

test("1027 refuses to random-fallback when there is no previous opponent", () => {
  const bookState = { ...createEmptyBookState(), schemaVersion: 6 } as Record<string, any>;
  const collection = { "1027|normal": 1 };
  assert.throws(
    () => applyAdventureAction("spells/cast", { spellId: "1027" }, adventureCtx(bookState, collection) as never),
    (err: { code?: string }) => err.code === "SPELL_NO_TARGET",
  );
  assert.equal(bookState.spellsUsed?.["1027"] || 0, 0);
  assert.equal(bookState.adventure?.battle, null);

  bookState.adventure.lastNpc = "rookie";
  applyAdventureAction("spells/cast", { spellId: "1027" }, adventureCtx(bookState, collection) as never);
  assert.equal(bookState.spellsUsed?.["1027"], 1);
  assert.equal(bookState.adventure.battle.npcId, "rookie");
  assert.ok(bookState.adventure.battle.pouch.cards.every((card: { revealed?: boolean }) => card.revealed));
});

test("014, 092, and 097 reject invalid targets before changing their state", () => {
  const severState = {
    deck: ["014"],
    cardExp: { "014": 0 },
    widgets: { "014": { cardId: "014", cooldownUntil: 0 } },
    severed: [],
  } as any;
  assert.throws(
    () => interactWithWidget(severState, { cardId: "014", action: "primary", targetCardId: "999" }, { now: NOW, ownedCardIds: new Set(["014"]) }),
    (err: { code?: string }) => err.code === "INVALID_SEVER_TARGET",
  );
  assert.deepEqual(severState.severed, []);
  assert.throws(
    () => interactWithWidget(severState, { cardId: "014", action: "primary", targetCardId: "101" }, { now: NOW, ownedCardIds: new Set(["014", "101"]) }),
    (err: { code?: string }) => err.code === "INVALID_SEVER_TARGET",
  );
  interactWithWidget(severState, { cardId: "014", action: "primary", targetCardId: "049" }, {
    now: NOW,
    ownedCardIds: new Set(["014", "049"]),
    collection: { "049|normal": 2 },
  });
  assert.deepEqual(severState.severed, []);

  const ticketState = {
    deck: ["092", "031"],
    widgets: { "031": { cardId: "031", accrualAt: NOW - 60_000, custom: { pausedElapsedMs: 0 } } },
    consumables: { "092": { remaining: 10, max: 10, lockedByRepair: false } },
  } as any;
  assert.throws(
    () => useConsumableCard(ticketState, { cardId: "092", targetCardId: "999" }, { now: NOW, ownedCardIds: new Set(["092"]), collection: { "092|normal": 1 } }),
    (err: { code?: string }) => err.code === "INVALID_TARGET",
  );
  assert.equal(ticketState.consumables["092"].remaining, 10);
  assert.deepEqual(ticketState.widgets["031"], {
    cardId: "031",
    accrualAt: NOW - 60_000,
    custom: { pausedElapsedMs: 0 },
  });
  ensureConsumableStock(ticketState, "092");
  useConsumableCard(ticketState, { cardId: "092", targetCardId: "031" }, { now: NOW, ownedCardIds: new Set(["092", "031"]), collection: { "092|normal": 1, "031|normal": 1 } });
  assert.equal(ticketState.consumables["092"].remaining, 9);

  const cameraState = { deck: ["097", "001"], cardExp: { "097": 0 }, widgets: {} } as any;
  assert.throws(
    () => interactWithWidget(cameraState, { cardId: "097", action: "primary", targetCardId: "001" }, { now: NOW, ownedCardIds: new Set(["097", "001"]) }),
    (err: { code?: string }) => err.code === "INVALID_CAMERA_TARGET",
  );
  assert.equal(cameraState.widgets?.["097"]?.cooldownUntil || 0, 0);
  const photo = interactWithWidget(
    { deck: ["097", "051"], cardExp: { "097": 0 }, widgets: {} },
    { cardId: "097", action: "primary", targetCardId: "051" },
    { now: NOW, ownedCardIds: new Set(["097", "051"]) },
  );
  assert.ok(photo.coinsDelta > 0);
});

test("003/065/092 refuse no-benefit workbench uses, while 055 shows its full-cost state", () => {
  const jarState = {
    deck: ["003"],
    widgets: { "003": { cardId: "003", accrualAt: NOW - 6 * 60_000 } },
  } as any;
  const jarBefore = jarState.widgets["003"].accrualAt;
  const jar = interactWithWidget(jarState, { cardId: "003", action: "primary" }, {
    now: NOW,
    ownedCardIds: new Set(["003"]),
    basePages: 6,
  });
  assert.equal(jar.eventProgressDelta, 0);
  assert.equal(jarState.widgets["003"].accrualAt, jarBefore);

  const potionState = {
    deck: ["065"],
    widgets: {},
    consumables: { "065": { remaining: 1, max: 3, lockedByRepair: false } },
  } as any;
  assert.throws(
    () => interactWithWidget(potionState, { cardId: "065", action: "primary" }, {
      now: NOW,
      ownedCardIds: new Set(["065"]),
      basePages: 6,
    }),
    (err: { code?: string }) => err.code === "NO_REVIVE_TARGET",
  );
  assert.equal(potionState.consumables["065"].remaining, 1);
  assert.equal(potionState.widgets["065"], undefined);

  const emptyPond = {
    deck: ["092", "008"],
    widgets: {
      "008": { cardId: "008", accrualAt: NOW, custom: { fishCount: 0 } },
    },
    consumables: { "092": { remaining: 2, max: 10, lockedByRepair: false } },
  } as any;
  assert.throws(
    () => interactWithWidget(emptyPond, { cardId: "092", action: "primary", targetCardId: "008" }, {
      now: NOW,
      ownedCardIds: new Set(["092", "008"]),
      basePages: 6,
    }),
    (err: { code?: string }) => err.code === "INVALID_TARGET",
  );
  assert.equal(emptyPond.consumables["092"].remaining, 2);
  assert.equal(emptyPond.widgets["008"].custom.fishCount, 0);

  const grudgeViews = evaluateWidgetViews(
    { deck: ["055"], widgets: { "055": { cardId: "055", custom: { grudge: 5 } } } } as any,
    { now: NOW, ownedCardIds: new Set(["055"]), basePages: 6 },
  );
  const grudgeTile = presentTile(grudgeViews[0]);
  assert.equal(grudgeTile.ctaEnabled, false);
  assert.equal(grudgeTile.ctaLabel, "怨气已满");
  const grudgeFourViews = evaluateWidgetViews(
    { deck: ["055"], widgets: { "055": { cardId: "055", custom: { grudge: 4 } } } } as any,
    { now: NOW, ownedCardIds: new Set(["055"]), basePages: 6 },
  );
  assert.equal(grudgeFourViews[0].progressLabel, "4/5");
  assert.match(grudgeFourViews[0].statusLine, /只加 1 层/);
  assert.equal(presentTile(grudgeFourViews[0]).ctaEnabled, true);
});

test("096 applies its high-rank weight to the first spit at Lv.2", () => {
  const state = {
    deck: ["096"],
    cardExp: { "096": 2 },
    widgets: { "096": { cardId: "096", cooldownUntil: 0 } },
  } as any;
  const result = interactWithWidget(
    state,
    { cardId: "096", action: "primary", targetCardId: "049" },
    {
      now: NOW,
      random: () => 0,
      ownedCardIds: new Set(["096", "049"]),
      collection: { "096|normal": 1, "049|normal": 2 },
    },
  );
  assert.equal(result.grantedCards[0]?.id, "1016");
  assert.equal(result.grantedCards.length, 1);
});

test("1024 finds a missing affix, then improves a real rank even on repeated identical rolls", () => {
  const collection = { "1024|normal": 20, "022|normal": 1 };
  const book = { ...createEmptyBookState(), schemaVersion: 6, v5Affixes: {} } as Record<string, any>;
  const cast = () => applyAdventureAction("spells/cast", { spellId: "1024", cardId: "022" },
    { ...adventureCtx(book, collection), random: () => 0 } as never);
  for (let i = 1; i <= 7; i++) {
    cast();
    assert.equal(book.v5Affixes["022"].unlocked.length, i);
  }
  cast();
  assert.equal(book.v5Affixes["022"].unlocked.filter((a: { rank: string }) => a.rank === "S").length, 1);
  for (const a of book.v5Affixes["022"].unlocked) a.rank = "SS";
  const used = book.spellsUsed?.["1024"];
  assert.throws(cast, { code: "SPELL_TARGET_INVALID" });
  assert.equal(book.spellsUsed?.["1024"], used);
});
