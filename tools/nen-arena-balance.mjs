// Repeatable balance probe for the standalone arena. This is a synthetic player,
// not a forecast. One independent roll covers the entire visible technique.
// On a miss the reply times out. On a hit all links are entered within the window.
// Give the simulated player a fixed two-block budget in unlimited practice,
// so poor reactions can still produce a loss in this benchmark.
import { randomFor } from "../experiments/nen-arena/engine.js";
import { SEQUENCES, byId } from "../experiments/nen-arena/roster.js";
import { Trial } from "../experiments/nen-arena/trial.js";

const runs = 1000;
function play(id, gear, seed, probability) {
  const rng = randomFor(seed ^ 0x7ca42d87);
  const trial = new Trial(byId(id), { seed, gear });
  let blocks = 0;
  while (!trial.done) {
    const r = trial.rally();
    while (r.phase !== "cards") {
      if (r.phase === "cue" && rng() < probability) {
        for (const key of SEQUENCES[r.move.skill]) {
          r.input(key, r.begin + 0.28);
        }
        if (r.phase === "number") r.input(r.quiz.digit, r.begin + 0.4);
      } else {
        r.update(r.until);
      }
    }
    if (!trial.offer(r)) throw Error("Simulation stalled at " + id);
    const card = trial.practice && !r.won && blocks++ >= 2 ? "hard" : trial.options[0];
    if (!trial.cast(card)) throw Error("Invalid response at " + id);
    if (!trial.done && !trial.continue()) throw Error("No next exchange for " + id);
  }
  return trial;
}

function sample(id, gear) {
  const hits = [];
  let wins = 0,
    clean = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const success = play(id, gear, seed, 1);
    if (!success.won || success.damage) throw Error("Perfect run did not clear " + id);
    hits.push(success.stats.hits);
    const trial = play(id, gear, seed, 0.9);
    if (trial.won) {
      wins++;
      if (!trial.damage) clean++;
    }
  }
  const pct = (n) => ((n * 100) / runs).toFixed(1) + "%";
  return {
    对手: byId(id).name,
    装备: gear || "空手",
    全对平均招数: (hits.reduce((a, b) => a + b, 0) / runs).toFixed(1),
    全对范围: Math.min(...hits) + "–" + Math.max(...hits),
    模拟胜率: pct(wins),
    模拟无伤率: pct(clean),
  };
}
console.log("每组 " + runs + " 个固定种子。平均招数和范围按全对计算，另以每招 90% 独立成功率模拟胜负。模拟玩家在练习中只挡两次，此后选择硬接。");
console.table(
  ["hisoka", "genthru", "razor"].flatMap((id) =>
    [null, "083", "088", "082", "085", "087"].map((gear) => sample(id, gear)),
  ),
);
