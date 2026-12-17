import test from "node:test";
import assert from "node:assert/strict";
import "../i18n/init.js";
import { ANNOUNCEMENTS } from "../announcements.js";
import { t, tx } from "../i18n/index.js";

const ENTRY_KEYS = [
  ["念力修行"],
  ["{count} 封新信笺", { count: 2 }],
  ["新信笺"],
  ["三人连擂已夺冠"],
  ["基础修行 {count}/3 课", { count: 1 }],
  ["查收邀请"],
  ["继续修行"],
  ["开始修行"],
  ["跟比司吉学读招，修行借牌不消耗库存。"],
  ["修行时可以借牌，旅途遇敌时可选「节奏迎战」。"],
  ["节奏迎战"],
  ["跟拍接招，成功就能出一张牌。可先和比司吉对练。"],
  ["正在准备念力修行…"],
  ["正在准备节奏对决…"],
];

const CJK_RE = /[\u3400-\u9fff]/;

test("v2 Nen entry and stage labels translate in Japanese and English", () => {
  for (const [key, vars] of ENTRY_KEYS) {
    const ja = t(key, vars, "ja");
    const en = t(key, vars, "en");
    assert.ok(ja && ja !== key, `missing ja translation for ${key}`);
    assert.ok(en && en !== key, `missing en translation for ${key}`);
    assert.doesNotMatch(en, CJK_RE, `English CJK leak for ${key}: ${en}`);
  }
});

test("latest v2 Nen announcement translates every published copy block", () => {
  const item = ANNOUNCEMENTS.find((entry) => entry.id === "2026-12-17-nen-rhythm");
  assert.ok(item);
  const source = [item.title, item.tag, item.lead, item.closing, ...(item.points || []).flatMap((point) => [point.title, point.text])];
  for (const text of source) {
    assert.ok(text);
    const en = tx(text, "en");
    const ja = tx(text, "ja");
    assert.notEqual(en, text, `missing en announcement translation for ${text}`);
    assert.notEqual(ja, text, `missing ja announcement translation for ${text}`);
    assert.doesNotMatch(en, CJK_RE, `English CJK leak for announcement: ${en}`);
  }
});
