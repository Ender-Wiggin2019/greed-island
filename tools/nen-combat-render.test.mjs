// Exercise the actual JSX across the clock boundaries without a browser.
// A ready rally has no current move, and the first guard has no earlier taps.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ALL, RAZOR, RAZOR_PHASES, SEQUENCES, byId } from "../experiments/nen-arena/roster.js";
import { Trial } from "../experiments/nen-arena/trial.js";
import { STAGES } from "../experiments/nen-flow/engine.js";

const { outputFiles } = await build({
  entryPoints: {
    combat: fileURLToPath(new URL("../experiments/nen-arena/Combat.jsx", import.meta.url)),
    rhythm: fileURLToPath(new URL("../experiments/nen-flow/panels.jsx", import.meta.url)),
    foeAssets: fileURLToPath(new URL("../src/components/duel/foe-portrait-assets.js", import.meta.url)),
  },
  bundle: true, write: false, format: "esm", loader: { ".webp": "file" },
  outdir: "out", assetNames: "[name]",
  define: { "process.env.NODE_ENV": '"production"' },
});
function loadEntry(name) {
  const bundle = outputFiles.find((file) => file.path.endsWith(name + ".js"));
  return import("data:text/javascript;base64," + Buffer.from(bundle.contents).toString("base64"));
}
const { Combat } = await loadEntry("combat");
const { Face } = await loadEntry("rhythm");
const { FOE_PORTRAIT_SHEETS } = await loadEntry("foeAssets");
const render = (trial, rally) =>
  renderToStaticMarkup(createElement(Combat, { app: { trial, rally, state: { target: 0 } } }));

test("classic FoePortrait uses the shared expression atlases for every illustrated rival", () => {
  for (const [key, name] of [
    ["npc-bisky", "bisky"], ["npc-hisoka", "hisoka"], ["npc-bara", "bara"],
    ["npc-sub", "sub"], ["npc-tsezguerra", "tsezguerra"], ["npc-genthru", "genthru"],
  ]) {
    assert.equal(typeof FOE_PORTRAIT_SHEETS[key], "string", key);
    assert.match(FOE_PORTRAIT_SHEETS[key], new RegExp(name + "\\.webp$"), key);
    assert.doesNotMatch(FOE_PORTRAIT_SHEETS[key], /pickpocket\.webp/, key);
  }
});

test("saved rhythm battles use the same eight-frame sheets as the arena", () => {
  for (const stage of STAGES) {
    const face = (frame) => renderToStaticMarkup(createElement(Face, { stage, frame }));
    assert.match(face(0), /background-position:0% 0%/, stage.id);
    assert.match(face(7), /background-position:100% 100%/, stage.id);
    assert.doesNotMatch(face(0), /undefined|<img/, stage.id);
    if (["bisky", "hisoka", "genthru", "bara", "sub", "tsezguerra"].includes(stage.id)) {
      assert.ok(face(0).includes("./" + stage.id + ".webp"), stage.id);
    }
  }
});

test("ready only warms this opponent's next sheets, including Gyo only in lessons with a quiz", () => {
  for (const [id, expected] of [
    ["basics", ["bisky-training"]], ["sight", ["bisky-training", "bisky-gyo"]],
    ["range", ["bisky-training", "bisky-gyo"]], ["rookie", []],
    ["hisoka", ["hisoka"]], ["chrollo", ["chrollo"]], ["genthru", ["genthru"]], ["razor", ["razor"]],
  ]) {
    const trial = new Trial(byId(id), { seed: 73 });
    const r = trial.rally();
    const preloads = () => [...render(trial, r).matchAll(/<link [^>]*href="\.\/([^"]+)\.webp"/g)].map((m) => m[1]);
    assert.deepEqual(preloads(), expected, id);
    r.update(r.until);
    assert.deepEqual(preloads(), [], id);
  }
});

function showMove(stage, move) {
  const trial = new Trial(stage, { seed: 73 });
  if (stage.wave === 2) trial.meet(stage);
  const r = trial.rally();
  if (move === stage.finisher) r.hits = stage.need - 1;
  else r.bag.queue = [move];
  r.update(r.until);
  assert.equal(r.move, move);
  return { r, html: () => render(trial, r) };
}

test("rival poses cover each visible input, keep vanished opponents hidden, and preserve the GM card", () => {
  for (const stage of [byId("hisoka"), byId("chrollo"), byId("genthru"), ...RAZOR_PHASES]) {
    for (const move of [...stage.moves, stage.finisher].filter(Boolean)) {
      const { r, html } = showMove(stage, move);
      const keys = SEQUENCES[move.skill];
      if (!move.invisible) assert.equal(move.poses?.length, keys.length, move.label);
      for (const [index, key] of keys.entries()) {
        const frame = html();
        if (move.invisible) {
          assert.match(frame, /na-afterimage/);
          assert.doesNotMatch(frame, /data-face=|na-tell/);
        } else {
          assert.ok(frame.includes('data-pose="' + move.poses[index] + '"'), move.label);
          assert.doesNotMatch(frame, /data-mood=| · undefined/);
          assert.match(frame, /class="station"/);
          if (move.card) assert.ok(frame.includes('data-gm-card="' + move.card + '"'));
        }
        assert.ok(r.input(key, r.begin + 0.18));
      }
      assert.ok(r.last.ok);
      assert.match(html(), /data-face=/);
    }
  }
});

test("signature moves follow the player's first input and react to a successful counter", () => {
  for (const [stage, label, expected] of [
    [byId("hisoka"), "暗藏念线", ["ponder", "thread", "ponder"]],
    [byId("chrollo"), "密室游鱼", ["turn", "fish", "close"]],
    [byId("chrollo"), "一撮火药", ["turn", "ignite", "close"]],
    [byId("genthru"), "掌心引爆", ["spark", "blast", undefined]],
    [RAZOR, "合体重扣", ["spike", "serve", "salute"]],
    [RAZOR_PHASES[1], "最后一球 · 回击！", ["focus", "salute"]],
  ]) {
    const { r, html } = showMove(stage, [...stage.moves, stage.finisher].find((m) => m?.label === label));
    const pose = () => html().match(/data-pose="([^"]+)"/)?.[1];
    const frames = [pose()];
    for (const key of SEQUENCES[r.move.skill]) {
      assert.ok(r.input(key, r.begin + 0.18));
      frames.push(pose());
    }
    assert.deepEqual(frames, expected, label);
  }
});

test("an early miss cannot reveal Indoor Fish or advance to the second beat", () => {
  const stage = byId("chrollo");
  const { r, html } = showMove(stage, stage.moves.find((m) => m.label === "密室游鱼"));
  assert.match(html(), /icon-fish/);
  assert.ok(r.input("zetsu", r.begin + 0.18));
  assert.equal(r.phase, "echo");
  assert.match(html(), /data-pose="open"/);
  assert.doesNotMatch(html(), /data-pose="fish"/);
});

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

test("the court shows three GM cards, renders played GM cards in Phase 2, and steals after the finishing hit", () => {
  const trial = new Trial(RAZOR, { seed: 75, gear: "094" });
  const r1 = trial.rally();
  while (r1.phase !== "cards") {
    if (r1.phase !== "cue") r1.update(r1.until);
    else for (const key of SEQUENCES[r1.move.skill]) assert.ok(r1.input(key, r1.begin + 0.2));
  }
  assert.ok(trial.offer(r1));
  const hand1 = render(trial, r1);
  assert.equal((hand1.match(/<b>GM<\/b>/g) || []).length, 3);
  assert.deepEqual(hand1.match(/data-spell="\d+"/g), ['data-spell="1007"']);
  assert.match(hand1, /趁势试探窃盗/);
  assert.doesNotMatch(hand1, /aria-pressed="true"/);

  assert.equal(trial.cast("1007", 0).promoted, true);
  assert.equal(trial.continue(), true);

  const r2 = trial.rally();
  const seenGmCards = new Set();
  while (r2.phase !== "cards") {
    if (r2.phase !== "cue") r2.update(r2.until);
    else {
      const html = render(trial, r2);
      if (r2.move.card) {
        seenGmCards.add(r2.move.card);
        assert.match(html, new RegExp(`data-gm-card="${r2.move.card}"`));
        assert.match(html, /na-tell-card/);
        assert.match(html, /灯塔 · 二阶段/);
      }
      for (const key of SEQUENCES[r2.move.skill]) assert.ok(r2.input(key, r2.begin + 0.2));
    }
  }
  assert.deepEqual([...seenGmCards].sort(), ["-000", "-001", "-002", "-003"]);
  assert.ok(trial.offer(r2));
  const hand2 = render(trial, r2);
  assert.equal((hand2.match(/<b>GM<\/b>/g) || []).length, 3);
  assert.match(hand2, /窃取一张管理员卡/);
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

test("boss abilities render fighting-game cut-in banners and Chrollo debuts Bandit's Secret line once", () => {
  const chrollo = ALL.find((s) => s.id === "chrollo");
  const trial = new Trial(chrollo, { seed: 91 });
  const r = trial.rally();
  assert.match(render(trial, r), /na-bubble tone-open/);
  // Move 0 in Chrollo's order is a stolen ability -> debut callout fires.
  r.update(r.until);
  const debutHtml = render(trial, r);
  assert.match(debutHtml, /na-cutin stolen/);
  assert.match(debutHtml, /data-stolen="debut"/);
  assert.match(debutHtml, /看看这个我偷来的能力效果怎么样。/);

  // Advance to Chrollo's next stolen move (index 2: 瞬间移动).
  for (let i = 0; i < 2; i++) {
    for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.18));
    while (r.phase !== "cue") r.update(r.until);
  }
  assert.equal(r.move.label, "瞬间移动");
  const secondStolenHtml = render(trial, r);
  assert.match(secondStolenHtml, /na-cutin stolen/);
  assert.doesNotMatch(secondStolenHtml, /data-stolen="debut"/);
  assert.doesNotMatch(secondStolenHtml, /看看这个我偷来的能力效果怎么样。/);
  assert.match(secondStolenHtml, /瞬间移动——你还能跟上我的踪迹吗？/);

  // Hisoka's upgraded Bungee Gum heavy move renders separate cut-in banner + short move stamp.
  const hisoka = ALL.find((s) => s.id === "hisoka");
  const hTrial = new Trial(hisoka, { seed: 92 });
  const hr = hTrial.rally();
  hr.update(hr.until);
  while (hr.move.label !== "弹射飞石") {
    for (const key of SEQUENCES[hr.move.skill]) assert.ok(hr.input(key, hr.begin + 0.18));
    while (hr.phase !== "cue") hr.update(hr.until);
  }
  const hisokaHtml = render(hTrial, hr);
  assert.match(hisokaHtml, /na-cutin/);
  assert.match(hisokaHtml, /<b>伸缩自如的爱<\/b>/);
  assert.match(hisokaHtml, /<strong>弹射飞石<\/strong>/);
  assert.match(hisokaHtml, /～♣/);

  // Guided lessons never double-render .na-bubble alongside .na-coach.
  const bisky = ALL.find((s) => s.id === "basics");
  const gTrial = new Trial(bisky, { seed: 93 });
  const gr = gTrial.rally(0, true);
  gr.update(gr.until);
  const guideHtml = render(gTrial, gr);
  assert.match(guideHtml, /na-coach/);
  assert.doesNotMatch(guideHtml, /na-bubble/);
});

test("Bisky demonstrates each lesson action, then reacts to the pupil instead of recoiling", () => {
  const trial = new Trial(ALL.find((s) => s.id === "basics"));
  const r = trial.rally(0, true);
  for (const [pose, key] of [["punch", "ten"], ["track", "zetsu"], ["invite", "hatsu"]]) {
    r.update(r.until);
    assert.ok(render(trial, r).includes('data-pose="' + pose + '"'));
    assert.ok(r.input(key, r.begin + 0.18));
    const reaction = render(trial, r);
    assert.match(reaction, /比斯吉 · 欣慰/);
    assert.doesNotMatch(reaction, /countered|data-pose=/);
    assert.ok(r.advance(r.begin + 0.3));
  }
});

test("Gyo follows the raised finger, reveals even zero only on the second Ren, and keeps it for feedback", () => {
  for (const answer of ["right", "wrong", "skip"]) {
    const trial = new Trial(ALL.find((s) => s.id === "sight"));
    const guided = answer !== "skip";
    const r = trial.rally(0, guided);
    r.update(r.until);
    assert.match(render(trial, r), /data-pose="charge"/);
    assert.ok(r.input("ren", r.begin + 0.18));
    if (guided) assert.ok(r.advance(r.begin + 0.3));
    while (r.phase !== "cue") r.update(r.until);
    assert.match(render(trial, r), /data-pose="point"/);
    assert.doesNotMatch(render(trial, r), /na-phantom|指尖的气显出/);
    assert.ok(r.input("ren", r.begin + 0.18));
    const focusing = render(trial, r);
    assert.match(focusing, /data-pose="glance"/);
    assert.match(focusing, /na-focus/);
    assert.doesNotMatch(focusing, /na-phantom|指尖的气显出/);
    assert.ok(r.input("ren", r.begin + 0.18));
    r.quiz = { digit: 0, options: [6, 0, 8] };
    const revealed = render(trial, r);
    assert.match(revealed, /等待回答 · 指尖的气显出 0/);
    assert.match(revealed, /class="na-phantom".*?>0<\/text>/);
    if (answer === "skip") r.update(r.until);
    else assert.ok(r.input(answer === "right" ? 0 : 6, r.begin + 0.18));
    assert.equal(r.last.number, answer);
    assert.equal(r.last.ok, true);
    const feedback = render(trial, r);
    assert.match(feedback, answer === "right" ? /弯眼轻笑 · 指尖的气显出 0/ : /看向指尖 · 指尖的气显出 0/);
    assert.equal(feedback.includes('data-pose="approve"'), answer === "right");
    assert.doesNotMatch(feedback, /countered|na-bubble/);
    if (answer === "skip") assert.match(feedback, /慢了一步 · 是 0/);
    if (guided) assert.ok(r.advance(r.begin + 0.3));
    else r.update(r.until);
    assert.doesNotMatch(render(trial, r), /na-phantom|指尖的气显出/);
  }
});

test("only a correct number earns Bisky's smile and praise in a timed bout", () => {
  const stage = byId("sight");
  for (const right of [true, false]) {
    const { r, html } = showMove(stage, stage.moves.find((move) => move.quiz));
    for (const key of SEQUENCES.gyo) assert.ok(r.input(key, r.begin + 0.18));
    assert.equal(r.phase, "number");
    assert.doesNotMatch(html(), /弯眼轻笑|眼力不错/);
    const answer = r.quiz.options.find((option) => (option === r.quiz.digit) === right);
    assert.ok(r.input(answer, r.begin + 0.18));
    assert.equal(r.phase, "echo");
    const frame = html();
    assert.equal(frame.includes("弯眼轻笑"), right);
    assert.equal(frame.includes("眼力不错"), right);
    assert.ok(frame.includes("指尖的气显出 " + r.quiz.digit));
  }
});

test("the final guard point elicits a different expression from each rival", () => {
  for (const [id, label] of [
    ["hisoka", "西索 · 得意"], ["chrollo", "团长 · 微笑"],
    ["genthru", "炸弹魔 · 错愕"], ["razor", "磊扎 · 凝视"],
  ]) {
    const trial = new Trial(id === "razor" ? RAZOR : ALL.find((s) => s.id === id), { seed: 71 });
    const r = trial.rally();
    for (let i = 1; i < r.stage.need; i++) {
      while (r.phase !== "cue") r.update(r.until);
      if (id === "chrollo" && i === 1) assert.match(render(trial, r), /团长 · 会心/);
      for (const key of SEQUENCES[r.move.skill]) assert.ok(r.input(key, r.begin + 0.18));
      assert.equal(r.progress, i);
      if (id === "razor" && i === 1) assert.match(render(trial, r), /磊扎 · 咧嘴笑/);
    }
    assert.ok(render(trial, r).includes(label), label);
  }
});
