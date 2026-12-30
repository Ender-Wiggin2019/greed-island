import test from "node:test";
import assert from "node:assert/strict";
import "../i18n/init.js";
import { growthTemplates } from "../i18n/dict-growth.js";
import { getRegisteredDicts, tx } from "../i18n/index.js";
import { CARD_GROWTH_SPECS, formatCardEffectLine, formatCardLevelValue } from "../cards/core/growth-curves.ts";

const numberTokens = (text) => (text.match(/\d+(?:\.\d+)?/g) ?? []).sort();

test("growth translations contain every original number exactly once", () => {
  const used = new Set();
  for (const [zh, ja, en] of growthTemplates) {
    assert.ok(!used.has(zh), "duplicate template " + zh);
    used.add(zh);
    const refs = Array.from({ length: zh.split("#").length - 1 }, (_, i) => i + 1);
    for (const template of [ja, en]) {
      const seen = Array.from(template.matchAll(/\$(\d+)/g), (m) => Number(m[1])).sort((a, b) => a - b);
      assert.deepEqual(seen, refs, zh + " → " + template);
      assert.doesNotMatch(template.replace(/\$\d+/g, ""), /\d|undefined|NaN/, zh);
    }
  }
});

test("every card's live ladder, temporary boosts and max perks have complete English and Japanese text", () => {
  const dictionaries = getRegisteredDicts();
  let natural = 0;
  function check(id, text) {
    if (!text || !/[\u3400-\u9fff]/.test(text)) return;
    for (const lang of ["en", "ja"]) {
      const target = tx(text, lang);
      const name = [id, lang, text, target].join(" / ");
      assert.ok(target && dictionaries[lang].has(text), name);
      assert.deepEqual(numberTokens(target), numberTokens(text), name);
      assert.doesNotMatch(target, /\$\d|undefined|NaN/, name);
      if (lang === "en") assert.doesNotMatch(target, /[\u3400-\u9fff]|\((?:s|es)\)/, name);
    }
  }
  for (const spec of Object.values(CARD_GROWTH_SPECS)) {
    check(spec.id, spec.statLabel);
    check(spec.id, spec.maxLevelUnlock);
    for (let level = 1; level <= spec.maxLevel + 3; level++) {
      if (level <= spec.maxLevel) natural++;
      check(spec.id, formatCardEffectLine(spec.id, level));
      check(spec.id, formatCardLevelValue(spec.id, level));
    }
  }
  assert.equal(natural, 754);
});
