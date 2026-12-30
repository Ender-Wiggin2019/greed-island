import test from "node:test";
import assert from "node:assert/strict";
import "../i18n/init.js";
import { CARD_ADJUSTMENT_RELEASES } from "../card-adjustments.js";
import { getRegisteredDicts, tx } from "../i18n/index.js";

const CJK_RE = /[\u3400-\u9fff]/;

function ledgerText(release) {
  return [
    ["title", release.title],
    ["before", release.before],
    ["after", release.after],
    ["note", release.note],
    ...(release.tags || []).map((tag, index) => [`tag ${index + 1}`, tag]),
  ].filter(([, value]) => typeof value === "string" && value.length > 0);
}

test("every 2026-12-29 adjustment field translates in Japanese and English", () => {
  const releases = CARD_ADJUSTMENT_RELEASES.filter((release) => release.date === "2026-12-29");
  assert.equal(releases.length, 9, "the dated ledger must contain all nine 2026-12-29 rows");

  for (const release of releases) {
    for (const [field, source] of ledgerText(release)) {
      for (const lang of ["ja", "en"]) {
        const translated = tx(source, lang);
        const exactEntry = getRegisteredDicts()[lang].has(source);
        assert.ok(exactEntry || translated !== source, `${release.id} ${field} is untranslated in ${lang}`);
        if (lang === "en") {
          assert.doesNotMatch(translated, CJK_RE, `${release.id} ${field} leaks CJK in English`);
        }
      }
    }
  }
});
