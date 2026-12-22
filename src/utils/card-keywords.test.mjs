import test from "node:test";
import assert from "node:assert/strict";
import { splitCardKeywords } from "./card-keywords.js";
import { cardAttributes } from "../domain/card-attributes.ts";
import { CARD_CATALOG } from "../domain/cards-catalog.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";

const marked = (s) => splitCardKeywords(s).filter(p => typeof p !== "string").map(p => p.kind);

test("Book! keywords preserve original wording, brackets, punctuation, and numeric amounts in all languages", () => {
  assert.deepEqual(marked("右侧【生物】卡与主动秘宝、短周期秘宝、宝石、奇蛋、武装、消耗品和咒语"), [
    "creature", "relic", "relic", "gem", "egg", "armory", "consumable", "spell",
  ]);
  assert.deepEqual(marked("消耗 1 次，消耗 20 金币，装备 → Gemspark"), []);
  assert.deepEqual(marked("Short-cycle relics and [Creature] cards / 【宝石】・呪文"), ["relic", "creature", "gem", "spell"]);
  for (const card of CARD_CATALOG) {
    for (const text of [card.description, getPrimaryAffixView(card)?.effectLine].filter(Boolean)) {
      assert.equal(splitCardKeywords(text).map(p => typeof p === "string" ? p : p.text).join(""), text);
    }
  }
});

test("Card attributes use actual tags and workbench roles, independent of nouns in flavor text", () => {
  const ids = (id) => cardAttributes(id).map(t => t.id);
  assert.ok(ids("022").includes("creature"));
  assert.equal(cardAttributes("022").find(t => t.id === "relic").label, "短周期秘宝");
  assert.equal(cardAttributes("074").find(t => t.id === "gem").label, "宝石");
  assert.deepEqual(ids("074"), ["gem"]);
  assert.ok(!ids("001").includes("creature"));
  assert.ok(!ids("266").includes("relic"));
  assert.ok(ids("086").includes("armory") && ids("086").includes("consumable"));
  assert.ok(!cardAttributes("037").some(t => t.label === "短周期秘宝"));
  assert.equal(cardAttributes("005").find(t => t.id === "relic").label, "计时秘宝");
  assert.deepEqual(marked("计时秘宝、タイマー系アイテム、timed item card"), ["relic", "relic", "relic"]);
  assert.deepEqual(ids("-001"), []);
});

test("Story descriptions do not give an ineligible animal or incidental treasure a synergy tag", () => {
  for (const id of ["697", "711", "unnumbered-gold-dust-girl-guard"]) {
    const text = CARD_CATALOG.find(card => card.id === id)?.description;
    assert.ok(text);
    assert.equal(splitCardKeywords(text, id).some(p => typeof p === "object"), false);
  }
  assert.ok(splitCardKeywords("这种生物", "585").some(p => p.kind === "creature"));
  assert.ok(splitCardKeywords("蓝色宝石", "081").some(p => p.kind === "gem"));
});
