import test from "node:test";
import assert from "node:assert/strict";
import { Rally, Moves } from "../../experiments/nen-arena/engine.js";
import { SEQUENCES } from "../../experiments/nen-arena/roster.js";
import { SHADOW_STAGES } from "../domain/shadow-training.js";

test("五道念影共用修行判定，所有关卡都能正确接招通关，放任攻击则会落败", () => {
  assert.equal(SHADOW_STAGES.length, 5);
  for (const stage of SHADOW_STAGES) {
    for (const respond of [true, false]) {
      const rally = new Rally(stage, { bag: new Moves(stage, 456) });
      for (let i = 0; i < 100 && rally.won === null; i++) {
        rally.update(rally.until);
        if (respond && rally.phase === "cue") {
          for (const key of SEQUENCES[rally.move.skill]) rally.input(key, rally.begin + .3);
        }
      }
      assert.equal(rally.won, respond, stage.face);
    }
  }
});
