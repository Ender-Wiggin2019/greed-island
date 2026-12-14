// Measure actual first purchases, not pack unlocks or gifts. The tail runs
// separately with normal buying to avoid treating saved goal money as surplus.
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const file = fileURLToPath(import.meta.url);
const project = resolve(dirname(file), "..");
const round = n => Number(n.toFixed(2));
const mean = values => round(values.reduce((sum, n) => sum + n, 0) / values.length);
function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * q) - 1] : null;
}

// Include the trailing wait even when the next event never triggered.
// Consecutive trips at the same check-in do not count as extra wait samples.
export function journeyCadence(runs, trackSaving = true) {
  const lateGaps = [], savingGaps = [], savingMinutes = [];
  let at45 = 0;
  function gaps(times, from, to) {
    const visits = [from, ...times.filter(t => t > from && t < to), to];
    return visits.slice(1).map((t, i) => t - visits[i]).filter(n => n > 0);
  }
  for (const run of runs) {
    const times = run.journeyMinutes;
    if (Number.isFinite(times[44]) && times[44] < run.duration) {
      at45 += 1;
      lateGaps.push(...gaps(times, times[44], run.duration));
    }
    if (!trackSaving) continue;
    const start = run.unlockAt.stereo_art?.minute;
    const end = run.firstPaid.stereo_art;
    if (!Number.isFinite(start)) continue;
    if (Number.isFinite(end)) savingMinutes.push(end - start);
    savingGaps.push(...gaps(times, start, end ?? run.duration));
  }
  return {
    seeds: runs.length, at45, lateP95: quantile(lateGaps, .95), lateWorst: quantile(lateGaps, 1),
    ...(trackSaving ? { savingWorst: quantile(savingGaps, 1), savingP50: quantile(savingMinutes, .5) } : {}),
  };
}

async function playerRuns(root) {
  const { simulatePlayer } = await import(pathToFileURL(resolve(root, "tools/benchmark-sim.mjs")));
  return (count, duration, saveForArt, archetype = "shop_default", packCosts) =>
    Array.from({ length: count }, (_, i) => simulatePlayer({
      archetype, seed: i + 1, duration,
      checkpoints: [0, duration - 360, duration], overrides: { saveForArt, packCosts },
    }));
}

function firstPurchase(runs, id) {
  const minutes = runs.map(r => r.firstPaid[id]).filter(Number.isFinite);
  return { paid: minutes.length, p50: quantile(minutes, .5), p95: quantile(minutes, .95) };
}

async function comparePrices(root, prices) {
  const runs = await playerRuns(root);
  return prices.flatMap(price => {
    if (!Number.isSafeInteger(price) || price <= 0) throw Error("请提供正整数价格");
    return [["shop_default", 20, 360], ["casual", 12, 720]].map(([archetype, seeds, duration]) => {
      const sample = runs(seeds, duration, true, archetype, { stereo_art: price });
      return { price, archetype, ...firstPurchase(sample, "stereo_art"), ...journeyCadence(sample) };
    });
  });
}

export async function collectProgression(root = project, savingSeeds = 20, tailSeeds = 6) {
  const runs = await playerRuns(root);
  const savers = runs(savingSeeds, 360, true);
  const casual = runs(12, 720, true, "casual");
  const regular = runs(tailSeeds, 1440, false);
  const all = [...savers, ...regular, ...casual];
  const rates = regular.map(r => (r.checkpoints[1440].timedIncome - r.checkpoints[1080].timedIncome) / 6);
  const balances = regular.map(r => r.checkpoints[1440].coins);
  return {
    savingSeeds, tailSeeds, full: firstPurchase(savers, "full_art"), stereo: firstPurchase(savers, "stereo_art"),
    stereoUnlockP50: quantile(savers.map(r => r.unlockAt.stereo_art?.minute), .5),
    journeys: { active: journeyCadence(savers), casual: journeyCadence(casual), regular: journeyCadence(regular, false) },
    timedPerHour: mean(rates), timedP95: round(quantile(rates, .95)),
    walletP50: quantile(balances, .5), walletP95: quantile(balances, .95),
    guardHits: all.reduce((n, r) => n + r.guardHits, 0),
    errors: all.reduce((n, r) => n + r.softlockErrors, 0),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === file) {
  const [, , root, ...prices] = process.argv;
  const result = prices.length
    ? await comparePrices(root, prices.map(Number))
    : await collectProgression(root);
  console.log(JSON.stringify(result, null, 2));
}
