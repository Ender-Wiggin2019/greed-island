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

export async function collectProgression(root = project, savingSeeds = 20, tailSeeds = 6) {
  const { simulatePlayer } = await import(pathToFileURL(resolve(root, "tools/benchmark-sim.mjs")));
  function runs(count, duration, saveForArt) {
    return Array.from({ length: count }, (_, i) => simulatePlayer({
      archetype: "shop_default", seed: i + 1, duration,
      checkpoints: [0, duration - 360, duration], overrides: { saveForArt },
    }));
  }
  const savers = runs(savingSeeds, 360, true);
  const regular = runs(tailSeeds, 1440, false);
  const first = id => {
    const minutes = savers.map(r => r.firstPaid[id]).filter(Number.isFinite);
    return { paid: minutes.length, p50: quantile(minutes, .5), p95: quantile(minutes, .95) };
  };
  const rates = regular.map(r => (r.checkpoints[1440].timedIncome - r.checkpoints[1080].timedIncome) / 6);
  const balances = regular.map(r => r.checkpoints[1440].coins);
  return {
    savingSeeds, tailSeeds, full: first("full_art"), stereo: first("stereo_art"),
    stereoUnlockP50: quantile(savers.map(r => r.unlockAt.stereo_art?.minute), .5),
    timedPerHour: mean(rates), timedP95: round(quantile(rates, .95)),
    walletP50: quantile(balances, .5), walletP95: quantile(balances, .95),
    guardHits: [...savers, ...regular].reduce((n, r) => n + r.guardHits, 0),
    errors: [...savers, ...regular].reduce((n, r) => n + r.softlockErrors, 0),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === file) {
  console.log(JSON.stringify(await collectProgression(process.argv[2]), null, 2));
}
