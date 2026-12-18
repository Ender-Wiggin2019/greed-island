// Exercise the actual JSX across the clock boundaries without a browser.
// A ready rally has no current move, and the first guard has no earlier taps.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ALL, RAZOR, SEQUENCES } from "../experiments/nen-arena/roster.js";
import { Trial } from "../experiments/nen-arena/trial.js";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../experiments/nen-arena/Combat.jsx", import.meta.url))],
  bundle: true, write: false, format: "esm", loader: { ".webp": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
});
const { Combat } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const render = (trial, rally) =>
  renderToStaticMarkup(createElement(Combat, { app: { trial, rally, state: { target: 0 } } }));

test("every stage can render before its first tell, during the tell and during feedback", () => {
  for (const stage of [...ALL, RAZOR]) {
    const trial = new Trial(stage, { seed: 71 });
    const r = trial.rally();
    const opening = render(trial, r);
    assert.match(opening, /data-phase="ready"/);
    assert.match(opening, /data-reserve="3"/);
    assert.doesNotMatch(opening, /data-power=/);
    r.update(r.until);
    const prompt = render(trial, r);
    assert.ok(prompt.includes(r.move.label));
    for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.18));
    if (r.phase === "number") r.answer(r.quiz.digit, r.begin + 0.2);
    assert.match(render(trial, r), /data-phase="echo"/);
  }
});

test("heavy attacks show two guard points at risk, one after Ten and none under armor", () => {
  for (const gear of [null, "085"]) {
    const trial = new Trial(ALL.find((s) => s.id === "range"), { gear });
    const r = trial.rally();
    r.update(r.until);
    const threatened = () => (render(trial, r).match(/full threatened/g) || []).length;
    assert.match(render(trial, r), /data-power="2"/);
    assert.equal(threatened(), gear ? 0 : 2);
    assert.ok(r.input("ten", r.begin + 0.2));
    assert.equal(threatened(), gear ? 0 : 1);
    r.update(r.until);
    assert.equal(r.guardLeft, gear ? r.stage.limit : r.stage.limit - 1);
    assert.match(render(trial, r), gear ? /铠甲破碎/ : /只挡住 1 攻/);
  }
});

test("the court shows three GM cards and one untargeted theft after the finishing hit", () => {
  const trial = new Trial(RAZOR, { seed: 75, gear: "094" });
  const r = trial.rally();
  while (r.phase !== "cards") {
    if (r.phase !== "cue") r.update(r.until);
    else for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.2));
  }
  assert.ok(trial.offer(r));
  const hand = render(trial, r);
  assert.equal((hand.match(/<b>GM<\/b>/g) || []).length, 3);
  assert.deepEqual(hand.match(/data-spell="\d+"/g), ['data-spell="1007"']);
  assert.doesNotMatch(hand, /aria-pressed="true"/);
});

function atCards(trial, win) {
  const r = trial.rally();
  while (r.phase !== "cards") {
    if (win && r.phase === "cue") {
      for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.2));
    } else r.update(r.until);
  }
  assert.ok(trial.offer(r));
  return render(trial, r);
}

test("practice labels each borrowed spell, keeps hard hits separate and shows only H-rank props", () => {
  for (const stage of ALL) {
    const offensive = atCards(new Trial(stage, { seed: 17 }), true);
    assert.match(offensive, /进攻练习 · 咒语无限，不扣库存/);
    assert.equal((offensive.match(/aria-label="无限使用">∞/g) || []).length, 3);
    assert.equal((offensive.match(/data-rank="H"/g) || []).length, 3);
    for (const name of ["石头", "大岩石", "遥控鼠"]) assert.ok(offensive.includes(">" + name + "<"));
    assert.doesNotMatch(offensive, /Infinity|入手/);
    const defensive = atCards(new Trial(stage, { seed: 19 }), false);
    assert.match(defensive, /防守练习 · 咒语无限，不扣库存/);
    assert.equal((defensive.match(/aria-label="无限使用">∞/g) || []).length, 2);
    assert.match(defensive, /硬接两次出局，不丢卡/);
    assert.doesNotMatch(defensive.slice(defensive.indexOf('data-spell="hard"')), /∞|无限使用/);
  }
});

test("a ladder, a GM match and an in-progress legacy hand do not display practice stock", () => {
  for (const trial of [
    new Trial(ALL[0], { tournament: true }),
    new Trial(RAZOR),
    new Trial(ALL[0], { legacyDeck: true }),
  ]) {
    assert.ok(Object.values(trial.stock).every(Number.isFinite));
    const html = atCards(trial, true);
    assert.doesNotMatch(html, /无限使用|∞|练习道具|data-rank="H"|data-practice=|不扣库存/);
    assert.match(html, /你的进攻 · 限一张/);
    if (!trial.stage.boss) assert.match(html, /×2/);
  }
});
