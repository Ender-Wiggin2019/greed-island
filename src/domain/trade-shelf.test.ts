import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG } from "./cards-catalog.ts";
import {
  isTradeCard,
  makeTradeShelf,
  nextTradeReset,
  tradeDay,
  type TradeCatalogCard,
} from "./trade-shelf.ts";

const card = (id: string, type: "slot" | "item" | "spell" | "gm", rank = "A"): TradeCatalogCard => ({
  id,
  type,
  rank,
});

test("tradeDay and nextTradeReset use the established UTC+8 midnight boundary", () => {
  const beforeMidnight = Date.UTC(2026, 11, 15, 15, 59, 59, 999);
  const midnight = Date.UTC(2026, 11, 15, 16, 0, 0, 0);

  assert.equal(tradeDay(beforeMidnight), "2026-12-15");
  assert.equal(tradeDay(midnight), "2026-12-16");
  assert.equal(nextTradeReset(beforeMidnight), midnight);
  assert.equal(nextTradeReset(midnight), Date.UTC(2026, 11, 16, 16, 0, 0, 0));
});

test("isTradeCard keeps the regular slot/item pool closed to event, GM, spell, and map-only cards", () => {
  assert.equal(isTradeCard(card("003", "slot")), true);
  assert.equal(isTradeCard(card("263", "item", "C")), true);
  assert.equal(isTradeCard(card("1032", "spell", "F")), false);
  assert.equal(isTradeCard(card("000", "slot", "SS")), false);
  assert.equal(isTradeCard(card("-000", "gm", "SS")), false);
  assert.equal(isTradeCard(card("083", "slot", "B")), false);
  assert.equal(isTradeCard(card("025", "slot", "B")), false);
});

test("shelf priority is unseen IDs, then unseen alt finishes, then recorded normals", () => {
  const catalog = [card("001", "slot"), card("003", "slot"), card("004", "slot"), card("000", "slot", "SS")];
  const shelf = makeTradeShelf({
    bookState: {
      catalogUnlocked: ["001", "003"],
      catalogAltUnlocked: ["001"],
    },
    catalog,
    now: Date.UTC(2026, 11, 15, 16),
    random: (() => {
      const values = [0, 0, 0, 0.75];
      return () => values.shift() ?? 0.75;
    })(),
    slots: [],
  });

  assert.deepEqual(
    shelf.map(({ cardId, variant }) => [cardId, variant]),
    [["004", "normal"], ["003", "alt"], ["001", "normal"]],
  );
  assert.equal(new Set(shelf.map((entry) => entry.cardId)).size, shelf.length);
  assert.ok(shelf.every((entry) => entry.sold === false));
  assert.ok(shelf.every((entry) => entry.price >= 500), "trade quotes stay expensive");
});

test("full regular catalog gives three distinct offers and excludes severed/event/map/GM entries", () => {
  const shelf = makeTradeShelf({
    bookState: { severed: ["001", "003"] },
    catalog: CARD_CATALOG,
    now: Date.UTC(2026, 11, 15, 16),
    random: () => 0.5,
  });

  assert.equal(shelf.length, 3);
  assert.equal(new Set(shelf.map((entry) => entry.cardId)).size, 3);
  assert.ok(shelf.every((entry) => isTradeCard(CARD_CATALOG.find((card) => card.id === entry.cardId))));
  assert.ok(!shelf.some((entry) => ["001", "003", "000", "083"].includes(entry.cardId)));
});

test("active pipeline strength nudges quotes within a bounded multiplier and never depends on wallet state", () => {
  const input = {
    bookState: {},
    catalog: [card("003", "slot")],
    now: Date.UTC(2026, 11, 15, 16),
    random: (() => {
      const values = [0, 0.75];
      return () => values.shift() ?? 0.75;
    })(),
  } as const;
  const quiet = makeTradeShelf({ ...input, slots: [] });
  const strong = makeTradeShelf({
    ...input,
    slots: [{
      cardId: "001",
      active: true,
      effectiveLevel: 5,
      effectiveMult: 3,
      mimicCardId: null,
    }],
  });

  assert.equal(quiet[0]?.cardId, strong[0]?.cardId);
  assert.ok((strong[0]?.price || 0) > (quiet[0]?.price || 0));
  assert.ok((strong[0]?.price || 0) < (quiet[0]?.price || 0) * 1.3, "strength adjustment is subtle");
});

test("strength multiplier also moves the SS anchor instead of clipping it", () => {
  const input = {
    bookState: {},
    catalog: [card("003", "slot", "SS")],
    now: Date.UTC(2026, 11, 15, 16),
    random: () => 0.75,
  } as const;
  const quiet = makeTradeShelf({ ...input, slots: [] });
  const strong = makeTradeShelf({
    ...input,
    slots: [{ cardId: "001", active: true, effectiveLevel: 5, effectiveMult: 3, mimicCardId: null }],
  });

  assert.equal(quiet[0]?.price, 1_600);
  assert.ok((strong[0]?.price || 0) > (quiet[0]?.price || 0));
  assert.ok((strong[0]?.price || 0) <= Math.round(1_600 * 1.12));
  assert.equal((strong[0]?.price || 0) % 5, 0);
});

test("rank anchors cover the raised normal and alt price bands", () => {
  const quote = (rank: string, variant: "normal" | "alt") => makeTradeShelf({
    bookState: { catalogUnlocked: variant === "alt" ? ["003"] : [], catalogAltUnlocked: [] },
    catalog: [card("003", "slot", rank)],
    now: Date.UTC(2026, 11, 15, 16),
    random: () => 0.75,
  })[0];

  assert.equal(quote("H", "normal")?.price, 500);
  assert.equal(quote("SS", "normal")?.price, 1_600);
  assert.equal(quote("H", "alt")?.price, 2_200);
  assert.equal(quote("SS", "alt")?.price, 4_800);
});

test("one of three fresh IDs can become a full-art on the shelf's single 50% roll", () => {
  const shelf = makeTradeShelf({
    bookState: {},
    catalog: [card("001", "slot", "SS"), card("003", "slot", "A"), card("004", "item", "H")],
    now: Date.UTC(2026, 11, 15, 16),
    random: (() => {
      const values = [0, 0, 0, 0.25, 0];
      return () => values.shift() ?? 0;
    })(),
  });
  assert.equal(shelf.length, 3);
  assert.equal(shelf.filter((entry) => entry.variant === "alt").length, 1);
  assert.equal(new Set(shelf.map((entry) => entry.cardId)).size, 3);
  assert.ok(Math.min(...shelf.filter((entry) => entry.variant === "alt").map((entry) => entry.price)) >
    Math.max(...shelf.filter((entry) => entry.variant === "normal").map((entry) => entry.price)));
});

test("alt quotes are strictly above every normal quote, including mixed-rarity shelves", () => {
  const shelf = makeTradeShelf({
    bookState: {
      catalogUnlocked: ["001", "003"],
      catalogAltUnlocked: ["001"],
    },
    catalog: [card("001", "slot", "SS"), card("003", "slot", "H"), card("004", "item", "H")],
    now: Date.UTC(2026, 11, 15, 16),
    random: (() => {
      const values = [0, 0, 0, 0.75];
      return () => values.shift() ?? 0.75;
    })(),
  });
  const normalPrices = shelf.filter((entry) => entry.variant === "normal").map((entry) => entry.price);
  const altPrices = shelf.filter((entry) => entry.variant === "alt").map((entry) => entry.price);
  assert.ok(normalPrices.length > 0 && altPrices.length > 0);
  assert.ok(Math.min(...altPrices) > Math.max(...normalPrices));
  assert.ok(shelf.every((entry) => Number.isSafeInteger(entry.price) && entry.price > 0));
});
