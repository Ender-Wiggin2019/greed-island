import test from "node:test";
import assert from "node:assert/strict";

import { Moves, Rally } from "../experiments/nen-arena/engine.js";
import { Trial } from "../experiments/nen-arena/trial.js";
import { encodeRally, replayRally } from "../experiments/nen-arena/replay.js";
import {
  attackPower,
  reserveAtStart,
  reserveLimit,
  responseCost,
} from "../experiments/nen-arena/reserve.js";

const light = (label = "轻击") => ({ label, skill: "ten", icon: "glove", power: 1 });
const heavy = (label = "重击") => ({ label, skill: "ken", icon: "smash", power: 2 });

function stageWith(moves, overrides = {}) {
  const list = Array.isArray(moves) ? moves : [moves];
  return {
    id: "reserve-test",
    name: "测试对手",
    face: "test",
    title: "测试",
    place: "测试场",
    bpm: 60,
    read: 1200,
    combo: 800,
    moves: list,
    order: list.map((_, index) => index),
    need: 99,
    limit: 9,
    threats: ["steal"],
    band: 0,
    ...overrides,
  };
}

function openCue(rally) {
  let guard = 0;
  while (rally.phase !== "cue" && guard++ < 20) rally.update(rally.until);
  assert.equal(rally.phase, "cue", "rally did not expose a cue");
  return rally;
}

function press(rally, key, delay = 120) {
  assert.equal(rally.input(key, rally.begin + delay / rally.beatMs), true, `${key} was not accepted`);
}

function nextCue(rally) {
  openCue(rally);
  return rally;
}

function lightOverguard(rally, follow = 180) {
  openCue(rally);
  press(rally, "ten");
  assert.equal(rally.canReinforce, true, "a successful light guard should expose the echo reinforcement");
  assert.equal(rally.input("ren", rally.begin + follow / rally.beatMs), true, "reinforcement was not accepted");
  return rally;
}

function lightOnly(rally) {
  openCue(rally);
  press(rally, "ten");
  assert.equal(rally.phase, "echo");
  return rally;
}

test("attack power, reserve cost, and light reinforcement timing are explicit", () => {
  const one = light();
  const two = heavy();
  assert.equal(attackPower(one), 1);
  assert.equal(attackPower(two), 2);
  assert.deepEqual(responseCost(one, [{ key: "ten" }], true, 4), {
    power: 1,
    partial: false,
    short: false,
    cost: 1,
    guarded: 1,
    refund: 0,
  });
  assert.deepEqual(responseCost(two, [{ key: "ten" }, { key: "ren" }], true, 4), {
    power: 2,
    partial: false,
    short: false,
    cost: 2,
    guarded: 2,
    refund: 1,
  });

  const stage = stageWith(one, { combo: 700 });
  const rally = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 1) });
  openCue(rally);
  press(rally, "ten");
  assert.equal(rally.phase, "echo", "ten should resolve immediately without waiting for a second key");
  assert.equal(rally.canReinforce, true);
  assert.equal(rally.input("ren", rally.begin + 699 / rally.beatMs), true);
  assert.equal(rally.waste, 1, "a paid light overguard should count as waste");
  assert.equal(rally.last.used, "ken");
  assert.equal(rally.reserve, 1);
  assert.equal(rally.input("ren", rally.begin + 700 / rally.beatMs), false, "late reinforcement must not create a free combo");
  assert.equal(rally.waste, 1);
});

test("efficient full ken defenses recover naturally and never starve", () => {
  const moves = Array.from({ length: 8 }, (_, index) => heavy(`重击 ${index + 1}`));
  const stage = stageWith(moves, { need: 99, limit: 9 });
  const rally = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 7) });
  const reserves = [];
  for (let index = 0; index < moves.length; index += 1) {
    openCue(rally);
    reserves.push(rally.reserve);
    press(rally, "ten");
    assert.equal(rally.phase, "combo");
    press(rally, "ren", 180);
    assert.equal(rally.last.ok, true);
    assert.equal(rally.last.used, "ken");
    assert.equal(rally.last.guardDamage, 0);
  }
  assert.ok(reserves.every((value) => value >= 3), `reserve unexpectedly starved: ${reserves.join(",")}`);
  assert.equal(rally.guardLoss, 0);
  assert.equal(rally.waste, 0);
  assert.ok(rally.reserve > 0);
});

test("with 084 two light overguards are affordable, while a third leaves one point before a heavy cue", () => {
  const moves = [light("轻击 1"), light("轻击 2"), light("轻击 3"), heavy("重击")];
  const stage = stageWith(moves, { need: 99, limit: 4 });
  const rally = new Rally(stage, { origin: 0, gear: "084", bag: new Moves(stage, 11) });

  lightOverguard(rally);
  nextCue(rally);
  assert.equal(rally.reserve, 3, "the first next cue should return one reserve point");
  lightOverguard(rally);
  nextCue(rally);
  assert.equal(rally.reserve, 2, "two light overguards should still leave two points at the third cue");
  lightOverguard(rally);
  nextCue(rally);
  assert.equal(rally.reserve, 1, "the third light overguard should leave one point at the next cue");
  assert.equal(rally.capacity, 4);
  assert.equal(rally.nextReserve, 2);
  assert.equal(rally.waste, 3);

  press(rally, "ten");
  assert.equal(rally.phase, "combo");
  press(rally, "ren", 180);
  assert.equal(rally.last.ok, false, "one reserve point cannot pay for a full ken");
  assert.equal(rally.last.short, true);
  assert.equal(rally.last.partial, true);
  assert.equal(rally.last.used, "ten");
  assert.equal(rally.last.guardDamage, 1);
  assert.equal(rally.guardLoss, 1);
  assert.equal(rally.guardLeft, 3);
});

test("ten-only heavy defense loses one point, while a full miss loses two", () => {
  const stage = stageWith(heavy(), { need: 99, limit: 5 });
  const tenOnly = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 21) });
  openCue(tenOnly);
  press(tenOnly, "ten");
  assert.equal(tenOnly.phase, "combo");
  tenOnly.update(tenOnly.until);
  assert.equal(tenOnly.last.reason, "late");
  assert.equal(tenOnly.last.partial, true);
  assert.equal(tenOnly.last.guardDamage, 1);
  assert.equal(tenOnly.guardLoss, 1);
  assert.equal(tenOnly.guardLeft, 4);

  const fullMiss = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 22) });
  openCue(fullMiss);
  press(fullMiss, "zetsu");
  assert.equal(fullMiss.last.ok, false);
  assert.equal(fullMiss.last.partial, false);
  assert.equal(fullMiss.last.guardDamage, 2);
  assert.equal(fullMiss.guardLoss, 2);
  assert.equal(fullMiss.guardLeft, 3);
});

test("replay rejects forged extra links and preserves the paid reinforcement", () => {
  const stage = stageWith(light(), { need: 1, limit: 4 });
  const source = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 31) });
  openCue(source);
  press(source, "ten");
  assert.equal(source.input("ren", source.begin + 180 / source.beatMs), true);
  const rows = encodeRally(source);
  assert.deepEqual(rows[0].map(([key]) => key), ["ten", "ren"]);

  const mirror = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 31) });
  assert.equal(typeof replayRally(mirror, rows), "number");
  assert.equal(mirror.waste, 1);
  assert.equal(mirror.reserve, 1);
  assert.equal(mirror.guardLoss, 0);

  const forgedExtra = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 31) });
  assert.equal(replayRally(forgedExtra, [[["ten", 120], ["ren", 180], ["ren", 180]]]), null);
  const forgedTiming = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 31) });
  assert.equal(replayRally(forgedTiming, [[["ten", 120], ["ren", 41]]]), null);
  const forgedStart = new Rally(stage, { origin: 0, reserve: 3, bag: new Moves(stage, 31) });
  assert.equal(replayRally(forgedStart, [[["ren", 120]]]), null);
});

test("084 adds one reserve capacity and 095 adds recovery only on the fifth cue", () => {
  const stage = stageWith(Array.from({ length: 6 }, (_, index) => light(`轻击 ${index + 1}`)), { need: 99 });
  assert.equal(reserveLimit(null), 3);
  assert.equal(reserveLimit("084"), 4);
  assert.equal(reserveAtStart(99, "084"), 4);
  const paladin = new Rally(stage, { gear: "084", reserve: 4, bag: new Moves(stage, 41) });
  assert.equal(paladin.capacity, 4);
  assert.equal(paladin.reserve, 4);

  const plain = new Rally(stage, { reserve: 2, bag: new Moves(stage, 42) });
  const cloak = new Rally(stage, { gear: "095", reserve: 2, bag: new Moves(stage, 42) });
  for (let index = 0; index < 5; index += 1) {
    lightOnly(plain);
    lightOnly(cloak);
    if (index < 4) {
      nextCue(plain);
      nextCue(cloak);
      if (index < 3) {
        assert.equal(plain.recovered, 1);
        assert.equal(cloak.recovered, 1);
      }
      if (index === 3) {
        assert.equal(plain.recovered, 1);
        assert.equal(cloak.recovered, 2, "095 should add exactly one recovery on the fifth cue");
        assert.equal(plain.reserve, 2);
        assert.equal(cloak.reserve, 3);
      }
    }
  }
  assert.equal(plain.recovered, 1);
  assert.equal(cloak.recovered, 2);
  assert.equal(plain.reserve, 1);
  assert.equal(cloak.reserve, 2);
  nextCue(plain);
  nextCue(cloak);
  assert.equal(plain.recovered, 1);
  assert.equal(cloak.recovered, 1, "095 must not repeat its bonus on the sixth cue");
  assert.equal(plain.reserve, 2);
  assert.equal(cloak.reserve, 3);
});

test("085 armor absorbs before the existing full aura, then aura absorbs the next miss", () => {
  const stage = stageWith([light("第一击"), light("第二击")], { need: 99, limit: 4 });
  const rally = new Rally(stage, { gear: "085", aura: 2, reserve: 4, bag: new Moves(stage, 51) });
  openCue(rally);
  press(rally, "zetsu");
  assert.equal(rally.last.absorbed, true);
  assert.equal(rally.last.effect, "085");
  assert.equal(rally.armorUsed, true);
  assert.equal(rally.aura, 2, "armor should be spent before consuming the old aura");
  assert.equal(rally.guardLoss, 0);
  nextCue(rally);
  press(rally, "zetsu");
  assert.equal(rally.last.absorbed, true);
  assert.equal(rally.aura, 0);
  assert.equal(rally.saved, 2);
  assert.equal(rally.guardLoss, 0);
});

test("Trial carries the next reserve into the next segment", () => {
  const stage = stageWith(light(), { need: 1, limit: 4 });
  const trial = new Trial(stage, { seed: 61 });
  const first = trial.rally();
  lightOverguard(first);
  while (first.phase !== "cards") first.update(first.until);
  assert.equal(trial.offer(first), true);
  assert.equal(first.nextReserve, 2);
  assert.equal(trial.reserve, 2);
  assert.equal(trial.cast("1007", 0)?.attack, true);
  assert.equal(trial.continue(), true);
  const second = trial.rally();
  assert.equal(second.reserve, 2, "the next segment must start with the carried reserve");
  assert.equal(second.capacity, 3);
});

test("baseline forgives one wasted point, and a partial block leaves the next heavy defendable", () => {
  const moves = [light(), heavy(), light(), heavy(), heavy()];
  const stage = stageWith(moves);
  const rally = new Rally(stage, { bag: new Moves(stage, 37) });
  lightOverguard(rally);
  nextCue(rally);
  assert.equal(rally.reserve, 2);
  press(rally, "ten");
  press(rally, "ren");
  assert.equal(rally.guardLoss, 0);
  lightOverguard(rally);
  nextCue(rally);
  assert.equal(rally.reserve, 1);
  press(rally, "ten");
  press(rally, "ren");
  assert.equal(rally.last.short, true);
  assert.equal(rally.guardLoss, 1);
  assert.equal(rally.last.refund, 1);
  nextCue(rally);
  assert.equal(rally.reserve, 2);
  press(rally, "ten");
  press(rally, "ren");
  assert.equal(rally.last.ok, true);
  assert.equal(rally.guardLoss, 1);
});
