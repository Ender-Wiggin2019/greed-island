import test from "node:test";
import assert from "node:assert/strict";
import { orderShopPacks, defaultShopPack } from "./pack-order.js";

const packs = [
  { id: "spell", cost: 45 },
  { id: "full_art", cost: 480 },
  { id: "stereo_art", cost: 1680 },
  { id: "dorias", cost: 36 },
  { id: "relic", cost: 10 },
  { id: "pure_slot", cost: 40 },
  { id: "slot_trio", cost: 110 },
  { id: "rare", cost: 90 },
];

test("V2 shop orders packs by ascending price", () => {
  assert.deepEqual(
    orderShopPacks(packs.filter((pack) => pack.id !== "pure_slot")).map((pack) => pack.id),
    ["relic", "dorias", "spell", "rare", "slot_trio", "full_art", "stereo_art"],
  );
});

test("the unlocked 指定包 stays first after its voucher is spent", () => {
  assert.deepEqual(
    orderShopPacks(packs).map((pack) => pack.id),
    ["pure_slot", "relic", "dorias", "spell", "rare", "slot_trio", "full_art", "stereo_art"],
  );
});

test("vouchers affect affordability, never shelf position or explicit selection", () => {
  const ordered = orderShopPacks(packs);
  const free = { full_art: 1 };
  assert.equal(defaultShopPack(ordered, free, () => true).id, "pure_slot");
  assert.equal(defaultShopPack(ordered, free, (p) => p.cost <= 10).id, "relic");
  assert.equal(defaultShopPack(ordered, free, () => false).id, "full_art");
  assert.equal(defaultShopPack(ordered, { pure_slot: 1 }, () => false).id, "pure_slot");
  assert.equal(defaultShopPack(ordered, {}, () => false).id, "pure_slot");
  assert.equal(defaultShopPack([], {}, () => false), null);
  assert.equal(packs[0].id, "spell");
});
