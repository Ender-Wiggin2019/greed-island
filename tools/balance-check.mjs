#!/usr/bin/env node
// Final-state snapshots contain no personal data, machine paths or timestamps.
// The record action is explicit and can never bypass the design invariants.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { runBenchmarkParallel } from "./benchmark-sim.mjs";
import { runBalanceLoop } from "./balance-loop.mjs";
import { measureFormations } from "./balance-formation.mjs";
import { ECONOMY } from "../src/domain/economy-config.ts";
import { DEFAULT_EXP_THRESHOLDS, DUPLICATE_ALT_COPIES } from "../src/domain/cards-catalog.ts";
import { BOOK_MAX_CARDS, BOOK_MAX_PAGES } from "../src/domain/book-limits.ts";
import { BOOK_PAGE_UNLOCKS } from "../src/book-engine.js";

const target = new URL("../docs/balance/baseline.json", import.meta.url);
const select = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k]]));
const entries = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, fn(value)]));

export async function measureBalance() {
  const seeds = 30;
  const progression = promisify(execFile)(process.execPath, [
    fileURLToPath(new URL("./balance-track.mjs", import.meta.url)),
  ]);
  const pace = runBenchmarkParallel({ seeds, scenario: "standard", jobs: 4 });
  const stress = await runBalanceLoop({ seeds });
  const formations = await measureFormations();
  const report = await pace;
  return {
    schema: 1, seeds, paidPacks: stress.purchasesPerRun,
    parameters: {
      ...ECONOMY, exp: DEFAULT_EXP_THRESHOLDS, fullArtExp: DUPLICATE_ALT_COPIES,
      pageUnlocks: BOOK_PAGE_UNLOCKS, maxCards: BOOK_MAX_CARDS, maxPages: BOOK_MAX_PAGES,
    },
    health: entries(Object.fromEntries(report.health.map(h => [h.id, h])), h => h.status),
    profiles: entries(report.archetypes, a => select(a.checkpoints[120], [
      "paidPacks", "freePacks", "collectible", "unlockedPacks", "stories", "deckSize",
      "widgetCoins", "coinsP50", "coinsP95", "guardHits",
    ])),
    active: entries(report.archetypes.shop_default.checkpoints, c => select(c, [
      "collectible", "basePages", "deckSize", "widgetCoins", "unlockedPacks", "paidPacks", "freePacks",
    ])),
    loops: entries(stress.scenarios, s => select(s, [
      "meanNetPer220", "p50", "p95", "sustainedRuns", "profitableRuns",
    ])),
    formations, track: JSON.parse((await progression).stdout),
  };
}

export function checkBalance(data) {
  const errors = [];
  const guard = (ok, label) => { if (!ok) errors.push(label); };
  const { loops, formations: f, track: t, profiles, parameters: e } = data;
  guard(Object.keys(data.health).length === 6 && Object.values(data.health).every(v => v === "PASS"), "节奏评分须为 6 项 PASS");
  guard(profiles.shop_default.collectible >= 60 && profiles.shop_default.guardHits === 0, "标准玩家两小时收录至少 60 种，且不能触发模拟步数保护");
  guard(profiles.no_book_clicker.unlockedPacks === 1, "纯开包不能越过工作台解锁条件");
  guard(Object.keys(loops).length === 6 && Object.values(loops).every(s =>
    s.profitableRuns === 0 && s.p95 < 0 && s.sustainedRuns === data.seeds), "220 包对照必须跑完，不能出现净盈利");
  guard(loops.combo_villager.meanNetPer220 - loops.villager.meanNetPer220 >= 500, "四卡联动至少节省 500 金币");
  guard(loops.six_ordered.meanNetPer220 - loops.six_scrambled.meanNetPer220 >= 80
    && loops.six_ordered.meanNetPer220 - loops.six_static.meanNetPer220 >= 200, "六卡摆位和主动换位应有实质收益");
  guard(f.trio.lv1.hour1 >= f.solo.lv1.hour1 * 1.5 && f.forward.lv1.hour1 >= f.reverse.lv1.hour1 * 2, "早期联动与正向摆位收益不足");
  guard(f.forward.lv5.hour1 > f.forward.lv1.hour1 && f.forward.lv5.hour2 <= 1650, "满级增幅链应有爆发，持续产金须收敛");
  guard(e.fullArtCost < e.stereoArtCost && t.full.paid >= t.savingSeeds * .9
    && t.stereo.paid >= t.savingSeeds * .8, "储蓄策略六小时内应能获得两档付费包");
  guard(t.full.p50 >= 60 && t.full.p50 <= 160 && t.stereo.p50 >= 180 && t.stereo.p50 <= 330,
    "首次实付中位数应在全幅 60–160 分钟、立体 180–330 分钟之间");
  for (const [name, limit] of [["active", 15], ["casual", 20], ["regular", 15]]) {
    const cadence = t.journeys[name];
    const waits = name === "regular" ? [cadence.lateWorst] : [cadence.lateWorst, cadence.savingWorst];
    guard(cadence.seeds > 0 && cadence.at45 === cadence.seeds &&
      waits.every(wait => Number.isFinite(wait) && wait <= limit),
      name + " 旅途触发间隔过长，或未到达第 45 次旅途");
  }
  guard(t.errors === 0 && t.guardHits === 0 && t.timedP95 <= 1700 && t.walletP95 < e.stereoArtCost,
    "长线样本不能出现异常、触发步数保护或囤积过多金币");
  return errors;
}

function differences(a, b, key = "") {
  if (isDeepStrictEqual(a, b)) return [];
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return [key + "  " + a + " → " + b];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .flatMap(k => differences(a[k], b[k], key ? key + "." + k : k));
}

async function main() {
  process.env.TZ = "America/New_York"; // Daylight-sensitive abilities must replay across machines.
  const write = process.argv.includes("--write");
  const measured = await measureBalance();
  const issues = checkBalance(measured);
  console.table(measured.loops);
  console.log(measured.track);
  if (issues.length) throw new Error(issues.join("\n"));
  if (write) {
    writeFileSync(target, JSON.stringify(measured, null, 2) + "\n");
    console.log("已记录 docs/balance/baseline.json");
    return;
  }
  const changes = differences(JSON.parse(readFileSync(target, "utf8")), measured);
  if (changes.length) {
    console.error(changes.join("\n"));
    throw new Error("数值基线已改变。确认差异符合预期后运行 npm run balance:record 并审阅 diff。");
  }
  console.log("PASS · 6 项健康度、6 种连拆、4 种摆位、首次付费、旅途间隔和 24 小时曲线均符合基线");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(e); process.exitCode = 1; });
}
