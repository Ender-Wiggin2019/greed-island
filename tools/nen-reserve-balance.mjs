// An exact player, a player who spends the safe allowance, and a player who
// uses Ken on every incoming attack. All other responses remain perfect.
import assert from "node:assert/strict";
import { randomFor } from "../experiments/nen-arena/engine.js";
import { byId, SEQUENCES } from "../experiments/nen-arena/roster.js";
import { Trial } from "../experiments/nen-arena/trial.js";
import { normalize, settle, heistComplete } from "../experiments/nen-arena/progress.js";

const runs = 1000;
function play(id, seed, gear, limit, profile = {}) {
  const trial = new Trial(byId(id), { seed, gear, gmStolen: profile.gmStolen, gmRepeats: profile.gmRepeats });
  let extra = 0, short = 0, loss = 0, low = 100, blocks = 0;
  while (!trial.done) {
    const r = trial.rally();
    while (r.phase !== "cards") {
      if (r.phase !== "cue") {
        r.update(r.until);
        continue;
      }
      low = Math.min(low, r.reserve);
      const { skill } = r.move;
      const over = !r.stage.three && skill === "ten" && extra < limit;
      for (const key of SEQUENCES[over ? "ken" : skill])
        assert(r.input(key, r.begin + 0.25));
      if (r.last.waste) extra++;
      if (r.last.short && !r.last.ok) short++;
      if (r.phase === "number") r.input(r.quiz.digit, r.begin + 0.36);
    }
    loss += r.guardLoss;
    assert(trial.offer(r));
    // Use the same voluntary two-block practice budget as the arena probe.
    const card = trial.practice && !r.won && blocks++ >= 2 ? "hard" : trial.options[0];
    assert(trial.cast(card));
    if (!trial.done) assert(trial.continue());
  }
  if (limit <= (gear === "084" ? 2 : 1)) {
    assert(trial.won && !loss && !short, id + " / " + seed);
    if (!limit) assert.equal(low, gear === "084" ? 4 : 3);
  }
  return { trial, short, loss, low };
}

const rows = [];
for (const id of ["hisoka", "chrollo", "genthru", "razor"]) {
  for (const gear of [null, "084", "095"]) {
    let low = 0, short = 0, loss = 0;
    for (let seed = 1; seed <= runs; seed++) {
      play(id, seed, gear, 0);
      play(id, seed, gear, gear === "084" ? 2 : 1);
      const result = play(id, seed, gear, Infinity);
      if (result.low < 2) low++;
      if (result.short) short++;
      if (result.loss) loss++;
    }
    const percent = (n) => ((n * 100) / runs).toFixed(1) + "%";
    rows.push({ 对手: byId(id).name, 装备: gear || "空手", 不足两格: percent(low), 无法全挡: percent(short), 防线受损: percent(loss) });
  }
}
console.log("每组 " + runs + " 个种子。精准防守和一次误用坚（蓄念装备两次），全部无损。以下为每次防守都用坚。");
console.table(rows);
const counts = new Map();
for (let seed = 1; seed <= runs; seed++) {
  const random = randomFor(seed ^ 0xebc3ff20);
  let profile = normalize({ done: ["arena"], gmStolen: [] });
  let wins = 0;
  while (!heistComplete(profile)) {
    assert(++wins <= 10, "guaranteed new card did not arrive");
    const { trial } = play("razor", Math.floor(random() * 4294967296), null, 0, profile);
    profile = settle(profile, trial);
  }
  counts.set(wins, (counts.get(wins) || 0) + 1);
}
const mean = [...counts].reduce((n, [wins, count]) => n + wins * count, 0) / runs;
console.log("独立卡册 " + runs + " 个。集齐平均胜场 " + mean.toFixed(2) + "，胜场分布", Object.fromEntries(counts));
