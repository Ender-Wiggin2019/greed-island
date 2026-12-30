import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBookPipeline } from "../domain/book-pipeline.ts";
import {
  CARD_BUFF_RULES,
  canReceiveNumericBuff,
  getCardBuffRelations,
} from "./card-buff-relations.js";

test("buff relations show two independent sources, without inventing an aura relay", () => {
  const pipeline = evaluateBookPipeline({
    deck: ["048", "001", "049"],
    basePages: 5,
    now: 1_000_000,
  });
  const target = getCardBuffRelations("049", pipeline);

  assert.equal(target.incoming.length, 2);
  assert.deepEqual(target.incoming.map(link => link.label), ["香气增幅 +30%", "密林生物 +25%"]);
  assert.deepEqual(getCardBuffRelations("001", pipeline).incoming, []);
  assert.equal(target.receivesNumericBuff, true);
});

test("fixed-effect targets are called out instead of pretending to scale", () => {
  assert.equal(canReceiveNumericBuff("084"), false);
  assert.equal(canReceiveNumericBuff("049"), true);
  assert.match(CARD_BUFF_RULES["074"].detail, /固定效果/);
});

test("global and battle rules remain discoverable without a live deck pipeline", () => {
  assert.match(getCardBuffRelations("047").rule.detail, /全书共享效果/);
  assert.match(getCardBuffRelations("unnumbered-holy-golden-flag").rule.detail, /正面交锋/);
});
