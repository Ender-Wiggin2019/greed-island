import assert from "node:assert/strict";
import test from "node:test";
import cards from "../../data/cards.json" with { type: "json" };
import {
  getStoryProgress,
  normalizeSeriesRewardsClaimed,
  resolveSeriesCompletionRewards,
  storyCollections,
} from "./story-collections.js";
import { STORY_THEMES, getStoryTheme } from "./story-themes.js";

const catalogIds = new Set(cards.map((card) => card.id));

test("story collections have unique groups and catalog-backed members", () => {
  const collectionIds = storyCollections.map((collection) => collection.id);
  assert.equal(new Set(collectionIds).size, collectionIds.length);

  for (const collection of storyCollections) {
    assert.equal(typeof collection.id, "string");
    assert.equal(typeof collection.name, "string");
    assert.equal(typeof collection.description, "string");
    assert.equal(typeof collection.members, "object");
    assert.ok(collection.members);
    for (const id of Object.keys(collection.members)) {
      assert.ok(catalogIds.has(id), `${collection.id} references unknown card ${id}`);
      assert.equal(typeof collection.members[id], "string");
      assert.notEqual(collection.members[id].trim(), "");
    }
  }
});

test("every basic slot card has at least one narrative tag", () => {
  const basicIds = cards
    .filter((card) => card.type === "slot" && /^\d{3}$/.test(card.id))
    .map((card) => card.id);
  const taggedIds = new Set(storyCollections.flatMap((collection) => Object.keys(collection.members)));
  const coveredIds = basicIds.filter((id) => taggedIds.has(id));
  const missingIds = basicIds.filter((id) => !taggedIds.has(id));

  assert.equal(basicIds.length, 100);
  assert.equal(coveredIds.length, 100);
  assert.deepEqual(missingIds, []);
});

test("core story sets keep the intentional six-card and three-card boundaries", () => {
  const mainline = storyCollections.find((collection) => collection.id === "protagonist-mainline");
  const finale = storyCollections.find((collection) => collection.id === "finale-cards");
  assert.ok(mainline);
  assert.ok(finale);
  assert.equal(Object.keys(mainline.members).length, 6);
  assert.deepEqual(Object.keys(finale.members), ["1039", "081", "084"]);
  assert.match(finale.members["1039"], /002/);
  assert.match(finale.members["1039"], /拟态/);
  assert.equal(finale.members["002"], undefined);
});

test("progress counts owned members per group while allowing cross-group overlap", () => {
  const ownedIds = new Set(["081", "002", "unknown-card", "081"]);
  const progress = getStoryProgress(ownedIds);
  const mainline = progress.find((collection) => collection.id === "protagonist-mainline");
  const finale = progress.find((collection) => collection.id === "finale-cards");
  const biscuit = progress.find((collection) => collection.id === "biscuit-wish");

  assert.equal(mainline.owned, 2);
  assert.equal(mainline.total, 6);
  assert.equal(finale.owned, 1);
  assert.equal(finale.total, 3);
  assert.equal(biscuit.owned, 1);
  assert.equal(biscuit.total, 1);
  assert.ok(progress.every((collection) => Number.isInteger(collection.owned)));
  assert.ok(progress.every((collection) => Number.isInteger(collection.total)));

  const completedFinale = getStoryProgress(new Set(Object.keys(finale.members)))
    .find((collection) => collection.id === "finale-cards");
  assert.equal(completedFinale.owned, completedFinale.total);
});

test("progress is safe to consume without mutating the catalog metadata", () => {
  const first = getStoryProgress();
  const mainline = first.find((collection) => collection.id === "protagonist-mainline");
  const original = mainline.members["081"];
  mainline.members["081"] = "mutated by a consumer";

  const second = getStoryProgress(new Set(["081"]));
  const unchanged = second.find((collection) => collection.id === "protagonist-mainline");
  assert.equal(unchanged.members["081"], original);
  assert.equal(unchanged.owned, 1);
});

test("every story collection has an explicit bespoke visual theme", () => {
  for (const collection of storyCollections) {
    assert.ok(Object.hasOwn(STORY_THEMES, collection.id), `missing visual theme for ${collection.id}`);
    const theme = getStoryTheme(collection.id);
    assert.ok(theme.icon && theme.accent && theme.accent2 && theme.badge);
    assert.ok(theme.category === "canon" || theme.category === "lore");
  }
});

test("series completion reward grants one full-art card from the completed series and prefers unowned full-art", () => {
  const catalogById = new Map(cards.map((c) => [c.id, c]));
  const jewels = storyCollections.find((c) => c.id === "fateful-jewels");
  const memberIds = Object.keys(jewels.members);
  assert.equal(memberIds.length, 7);

  // Incomplete (6/7): no reward.
  const incomplete = resolveSeriesCompletionRewards({
    drawnCardIds: ["078"],
    collectedCardIds: new Set(memberIds.slice(0, 6)),
    unlockedAltCardIds: new Set(),
    claimedSeriesIds: [],
    catalogById,
    random: () => 0.1,
  });
  assert.deepEqual(incomplete.rewards, []);
  assert.deepEqual(incomplete.nextClaimed, []);

  // Completing the 7th card prefers unowned non-reserved full-art ("078") while keeping reserved "077"/"079" trial-exclusive!
  const completed = resolveSeriesCompletionRewards({
    drawnCardIds: ["079"],
    collectedCardIds: new Set(memberIds),
    unlockedAltCardIds: new Set(["073", "074", "075", "076"]),
    claimedSeriesIds: [],
    catalogById,
    random: () => 0.5,
  });
  assert.equal(completed.rewards.length, 1);
  assert.equal(completed.rewards[0].seriesId, "fateful-jewels");
  assert.equal(completed.rewards[0].cardId, "078");
  assert.equal(completed.rewards[0].variant, "alt");
  assert.equal(completed.rewards[0].isNewAlt, true);
  assert.equal(completed.rewards[0].total, 7);
  assert.deepEqual(completed.nextClaimed, ["fateful-jewels"]);

  // Drawing another card from the same series after claiming never awards again.
  const afterClaim = resolveSeriesCompletionRewards({
    drawnCardIds: ["073"],
    collectedCardIds: new Set(memberIds),
    unlockedAltCardIds: new Set(memberIds),
    claimedSeriesIds: completed.nextClaimed,
    catalogById,
    random: () => 0.2,
  });
  assert.deepEqual(afterClaim.rewards, []);
  assert.deepEqual(afterClaim.nextClaimed, ["fateful-jewels"]);
});

test("series completion compatibility: pre-existing completed set only rewards when a later draw touches that series", () => {
  const catalogById = new Map(cards.map((c) => [c.id, c]));
  const jewels = storyCollections.find((c) => c.id === "fateful-jewels");
  const memberIds = Object.keys(jewels.members);

  // Unrelated draw does NOT trigger an already-completed unclaimed series.
  const unrelated = resolveSeriesCompletionRewards({
    drawnCardIds: ["001"],
    collectedCardIds: new Set([...memberIds, "001"]),
    unlockedAltCardIds: new Set(),
    claimedSeriesIds: [],
    catalogById,
    random: () => 0,
  });
  assert.deepEqual(unrelated.rewards, []);
  assert.deepEqual(unrelated.nextClaimed, []);

  // Next draw touching any member of the completed series triggers the reward once.
  const matched = resolveSeriesCompletionRewards({
    drawnCardIds: ["074"],
    collectedCardIds: new Set([...memberIds, "001"]),
    unlockedAltCardIds: new Set(memberIds), // all alts already owned -> falls back to series pool with isNewAlt: false
    claimedSeriesIds: [],
    catalogById,
    random: () => 0,
  });
  assert.equal(matched.rewards.length, 1);
  assert.equal(matched.rewards[0].seriesId, "fateful-jewels");
  assert.ok(memberIds.includes(matched.rewards[0].cardId));
  assert.equal(matched.rewards[0].variant, "alt");
  assert.equal(matched.rewards[0].isNewAlt, false);
  assert.deepEqual(matched.nextClaimed, ["fateful-jewels"]);
});

test("one draw touching multiple completed unclaimed series awards one distinct full-art per series and normalizes flags", () => {
  const catalogById = new Map(cards.map((c) => [c.id, c]));
  // 1039 belongs to both protagonist-mainline (6) and finale-cards (3)
  const collected = new Set(["022", "081", "002", "084", "017", "1039"]);
  const res = resolveSeriesCompletionRewards({
    drawnCardIds: ["1039"],
    collectedCardIds: collected,
    unlockedAltCardIds: new Set(["022", "002", "017", "084"]),
    claimedSeriesIds: ["bogus-id"],
    catalogById,
    random: () => 0,
  });
  assert.equal(res.rewards.length, 2);
  assert.deepEqual(
    res.rewards.map((r) => r.seriesId),
    ["protagonist-mainline", "finale-cards"],
  );
  // Two unowned alts remain ("081" and "1039"): each series picks a distinct unowned alt.
  assert.equal(new Set(res.rewards.map((r) => r.cardId)).size, 2);
  assert.deepEqual(normalizeSeriesRewardsClaimed(["finale-cards", "finale-cards", "unknown", "biscuit-wish"]), [
    "finale-cards",
    "biscuit-wish",
  ]);
});
