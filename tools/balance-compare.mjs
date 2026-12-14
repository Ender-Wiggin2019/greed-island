#!/usr/bin/env node
// Change only the four tuning knobs in isolated, disposable source copies.
// Production and the checked-in baseline are never modified by a comparison.
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ECONOMY } from "../src/domain/economy-config.ts";
import { runBalanceLoop } from "./balance-loop.mjs";
import { collectProgression } from "./balance-track.mjs";

process.env.TZ = "America/New_York"; // Daylight-sensitive abilities must replay across machines.
const project = fileURLToPath(new URL("../", import.meta.url));
const variants = {
  conservative: { paidPct: 60, workThreshold: 145, workPerLink: 0, rubyExponent: .32 },
  live: {},
  generous: { paidPct: 86, workThreshold: 265, workPerLink: 0, rubyExponent: .9 },
};

async function compare(patch) {
  const root = mkdtempSync(resolve(tmpdir(), "gi-economy-"));
  try {
    for (const name of ["src", "data", "shared", "package.json", "tools/benchmark-sim.mjs"]) {
      cpSync(resolve(project, name), resolve(root, name), { recursive: true });
    }
    symlinkSync(resolve(project, "node_modules"), resolve(root, "node_modules"), "junction");
    const config = resolve(root, "src/domain/economy-config.ts");
    const src = readFileSync(config, "utf8");
    if (!src.includes("Object.freeze({")) throw new Error("Unexpected economy config format");
    const params = { ...ECONOMY, ...patch };
    writeFileSync(config, "export const ECONOMY = Object.freeze(" + JSON.stringify(params) + ");\n");
    const { scenarios } = await runBalanceLoop({ seeds: 30, root, scenarios: ["combo_villager", "six_ordered"] });
    const track = await collectProgression(root);
    return {
      parameters: Object.fromEntries(Object.keys(variants.conservative).map(k => [k, params[k]])),
      fourNet: scenarios.combo_villager.meanNetPer220, sixNet: scenarios.six_ordered.meanNetPer220, track,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const results = {};
for (const [name, patch] of Object.entries(variants)) {
  results[name] = await compare(patch);
  console.error(name, results[name].fourNet, results[name].sixNet, results[name].track.timedPerHour);
}
console.log(JSON.stringify(results, null, 2));
