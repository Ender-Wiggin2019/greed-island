import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { describeExclusiveAffix } from "../book-engine.js";
import { PASSIVE_PRIMARY_EFFECTS, getPrimaryAffixView } from "../domain/widgets-engine.ts";

const catalogById = new Map(catalog.map((card) => [card.id, card]));

test("084 keeps its classic Book! effect and exposes the rhythm reserve cap", () => {
  const card = catalogById.get("084");
  const exclusive = describeExclusiveAffix(card);
  const primary = getPrimaryAffixView(card);

  assert.match(exclusive.text, /防壁变反射/);
  assert.match(exclusive.text, /负面反转/);
  assert.match(exclusive.text, /气\+1/);
  assert.match(exclusive.detail, /节奏对决念气上限 \+1（3→4）/);
  assert.match(primary.effectLine, /节奏对决念气上限 \+1（3→4）/);
  assert.equal(primary.effectLine, PASSIVE_PRIMARY_EFFECTS["084"]);
});

test("095 keeps its classic effects and limits the rhythm recharge bonus per segment", () => {
  const card = catalogById.get("095");
  const exclusive = describeExclusiveAffix(card);
  const primary = getPrimaryAffixView(card);

  assert.match(exclusive.text, /首格开库×1\.5/);
  assert.match(exclusive.text, /第5招回气/);
  assert.match(exclusive.detail, /节奏对决每段第 5 招前额外回 1 格念气（每段限一次）/);
  assert.match(primary.effectLine, /节奏对决每段第 5 招前额外回 1 格念气，每段限一次/);
  assert.equal(primary.effectLine, PASSIVE_PRIMARY_EFFECTS["095"]);
});

test("the new exclusive summaries stay within the Book! short-line limit", () => {
  for (const id of ["084", "095"]) {
    const text = describeExclusiveAffix(catalogById.get(id)).text;
    assert.ok([...text].length <= 16, `${id}: ${text}`);
  }
});

test("both card panels translate the complete reserve effects inside compound descriptions", async () => {
  await import("../i18n/init.js");
  const { tx } = await import("../i18n/index.js");
  for (const id of ["084", "095"]) {
    const card = catalogById.get(id);
    const exclusive = describeExclusiveAffix(card);
    for (const text of [exclusive.text, exclusive.detail, getPrimaryAffixView(card).effectLine]) {
      assert.doesNotMatch(tx(text, "en"), /[\u3400-\u9fff]/u);
      assert.match(tx(text, "en"), /aura/iu);
      assert.match(tx(text, "ja"), /オーラ/u);
    }
  }
});
