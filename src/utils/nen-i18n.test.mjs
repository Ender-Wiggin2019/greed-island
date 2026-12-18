import test from "node:test";
import assert from "node:assert/strict";
import "../i18n/init.js";
import { ANNOUNCEMENTS } from "../announcements.js";
import { t, tx } from "../i18n/index.js";
import { BISKY_INTRO, ENCOUNTERS } from "../domain/arena-encounters.js";

const ENTRY_KEYS = [
  ["念力修行"],
  ["比斯吉的试炼"],
  ["岩石荒地战斗场"],
  ["在地图上查看"],
  ["继续旅途"],
  ["进入战斗场"],
  ["赴约"],
  ["已获首领印记"],
  ["战书会保留，赴约后使用自己的咒语卡。"],
  ["三课都能重练。咒语无限，不扣库存，首胜有奖。"],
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

for (const id of ["2026-12-18-arena-encounters", "2026-12-17-nen-rhythm"]) {
  test(`v2 Nen announcement ${id} translates every published copy block`, () => {
    const item = ANNOUNCEMENTS.find((entry) => entry.id === id);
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
}

test("Bisky and all 13 meetings have localized choices, narrative and results", () => {
  const scenes = [
    BISKY_INTRO.title, BISKY_INTRO.subtitle, BISKY_INTRO.narration,
    ...BISKY_INTRO.choices.flatMap(([, choice, text]) => [choice, text + BISKY_INTRO.ending]),
    ...ENCOUNTERS.flatMap((rival) => [
      rival.title, rival.text, "旅途相遇 · " + rival.name, "战斗场约定 · " + rival.name,
      ...rival.options.flatMap(([choice, text]) => [
        choice, text + (rival.id === "chrollo" ? " 战斗场里多了团长的念影。" : ""),
      ]),
    ]),
  ];
  for (const line of scenes) {
    assert.notEqual(tx(line, "ja"), line, line);
    assert.doesNotMatch(tx(line, "en"), CJK_RE, line);
  }
});
