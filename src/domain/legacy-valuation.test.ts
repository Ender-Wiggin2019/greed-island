import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLegacyCollectionValue, LEGACY_VALUATION_RULES } from "./legacy-valuation.ts";

test("empty or GM-only v1 collection is ineligible and grants 0", () => {
  const empty = evaluateLegacyCollectionValue({ collection: {}, coins: 500 });
  assert.equal(empty.eligible, false);
  assert.equal(empty.total, 0);

  const gmOnly = evaluateLegacyCollectionValue({ collection: { "-000|normal": 2, "-001|alt": 1 }, coins: 200 });
  assert.equal(gmOnly.eligible, false);
  assert.equal(gmOnly.total, 0);
});

test("minimal single low-rank card triggers the 100-coin minimum floor", () => {
  // 607 is rank H (+3); base 80 + 3 = 83 -> floored to 100
  const report = evaluateLegacyCollectionValue({
    collection: { "607|normal": 1 },
    coins: 0,
  });
  assert.equal(report.eligible, true);
  assert.equal(report.rawTotal, 83);
  assert.equal(report.floored, true);
  assert.equal(report.capped, false);
  assert.equal(report.total, LEGACY_VALUATION_RULES.minFloor);
});

test("tiered rarity, alt-art, excess duplicates, and wallet allowance compute accurately", () => {
  // 000 = SS (catalog +45, alt +50, 2 alt copies -> 1 extra alt = +8)
  // 002 = SS (catalog +45)
  // 005 = S  (catalog +25, alt +50)
  // 022 = A  (catalog +12, 4 normal copies -> 3 extra normal = +3)
  // 003 = A  (catalog +12, alt +30)
  // 011 = B  (catalog +6, alt +18)
  // 163 = F  (catalog +3)
  // coins = 250 -> 20% = 50
  const report = evaluateLegacyCollectionValue({
    collection: {
      "000|alt": 2,
      "002|normal": 1,
      "005|alt": 1,
      "022|normal": 4,
      "003|alt": 1,
      "011|alt": 1,
      "163|normal": 1,
    },
    coins: 250,
  });

  assert.equal(report.uniqueCards, 7);
  assert.equal(report.altCards, 4);
  assert.equal(report.breakdown.baseGrant, 80);
  assert.deepEqual(report.breakdown.catalogRarityCounts, { SS: 2, S: 1, A: 2, BC: 1, DH: 1 });
  assert.equal(report.breakdown.catalogRarityPart, 2 * 45 + 25 + 2 * 12 + 6 + 3); // 148
  assert.deepEqual(report.breakdown.altArtCounts, { SSS: 2, A: 1, BOrLower: 1 });
  assert.equal(report.breakdown.altArtPart, 2 * 50 + 30 + 18); // 148
  assert.equal(report.breakdown.extraNormalCopies, 3);
  assert.equal(report.breakdown.extraAltCopies, 1);
  assert.equal(report.breakdown.duplicatePart, 3 * 1 + 1 * 8); // 11
  assert.equal(report.breakdown.walletPart, 50);
  assert.equal(report.rawTotal, 80 + 148 + 148 + 11 + 50); // 437
  assert.equal(report.total, 437);
  assert.equal(report.floored, false);
  assert.equal(report.capped, false);
});

test("duplicate cap (+160), wallet cap (+100), and grand cap (1,200) are strictly enforced", () => {
  const report = evaluateLegacyCollectionValue({
    collection: {
      "000|alt": 30, // 29 extra alt = 232 -> capped to 160
      "002|alt": 2,
      "001|alt": 2,
      "003|alt": 2,
      "004|alt": 2,
      "005|alt": 2,
      "006|alt": 2,
      "007|alt": 2,
      "008|alt": 2,
      "009|alt": 2,
      "010|alt": 2,
      "011|alt": 2,
      "012|alt": 2,
      "013|alt": 2,
      "014|alt": 2,
      "015|alt": 2,
      "016|alt": 2,
      "017|alt": 2,
      "018|alt": 2,
      "019|alt": 2,
      "020|alt": 2,
    },
    coins: 9999, // 20% = 1999 -> capped to 100
  });

  assert.equal(report.breakdown.duplicateCapped, true);
  assert.equal(report.breakdown.duplicatePart, 160);
  assert.equal(report.breakdown.walletCapped, true);
  assert.equal(report.breakdown.walletPart, 100);
  assert.equal(report.capped, true);
  assert.equal(report.total, 1200);
});
