import assert from "node:assert/strict";
import test from "node:test";
import cards from "../../data/cards.json" with { type: "json" };
import { getStoryProgress, storyCollections } from "./story-collections.js";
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
