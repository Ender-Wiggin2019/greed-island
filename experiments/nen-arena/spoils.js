import catalog from "../../data/cards.json" with { type: "json" };

// Practice props are H-rank items from the island catalog. They never enter
// the prize pool, the collection or the list of cards to recover on the map.
export const PRACTICE_HAND = ["21449", "25008", "711"];

// Trial-only prizes. No administrator, tournament-exclusive, or quest reward
// can enter the ordinary theft pool. Rank is always read from the card data.
const pool = [
  "003",
  "006",
  "010",
  "013",
  "018",
  "049",
  "050",
  "057",
  "059",
  "073",
  "074",
  "075",
  "082",
  "086",
  "088",
  "090",
  "095",
  "096",
  "009",
  "012",
  "016",
  "036",
  "051",
  "065",
  "080",
  "085",
  "087",
  "094",
  "098",
  "001",
  "081",
];
const cards = new Map(catalog.map((c) => [c.id, c]));
export const LOOT_IDS = pool.filter((id) => cards.get(id)?.type === "slot");
const candidates = Object.fromEntries(
  ["A", "S", "SS"].map((rank) => [rank, LOOT_IDS.filter((id) => cards.get(id).rank === rank)]),
);
export const POCKETS = [
  ["A", "S", "S"],
  ["S", "S", "SS"],
  ["S", "SS", "SS"],
];
export const lootRank = (id) => cards.get(id)?.rank;
export const lootLine = (band) => ["至少两张 S", "一张 SS · 两张 S", "两张 SS · 一张 S"][band];
export function drawPocket(band, random) {
  const result = [];
  for (const rank of POCKETS[band]) {
    const available = candidates[rank].filter((id) => !result.includes(id));
    const chosen = available[Math.floor(random() * available.length)];
    result.splice(Math.floor(random() * (result.length + 1)), 0, chosen);
  }
  return result;
}
export const byRarity = (a, b) =>
  ["SS", "S", "A"].indexOf(lootRank(a)) - ["SS", "S", "A"].indexOf(lootRank(b)) || a.localeCompare(b);
