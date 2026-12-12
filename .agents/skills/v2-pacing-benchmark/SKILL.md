---
name: v2-pacing-benchmark
description: >-
  Run seeded Monte Carlo player behavior simulations against the live Greed Island v2
  rule engines to benchmark pacing, pack unlock curves, free-pack ratios, Book! workbench
  income, multi-card pack impact, and A/B balance changes. Use when analyzing game
  economy, testing new numerical tuning, evaluating player progression strategies, or
  verifying no early-game snowballing or softlocks exist.
---

# Greed Island v2 Pacing & Economy Benchmark

Runs real-engine player bots across 6 archetypes (`shop_default`, `casual`, `relic_grinder`, `adventure_rusher`, `hoarder_collector`, `no_book_clicker`) using `greed-island/tools/benchmark-sim.mjs`.

## Quick Start

Run from `greed-island/`:

```bash
# Standard 0–120m progression benchmark (all 6 archetypes, 20 seeds each, multi-core)
npm run benchmark

# Early-game onboarding check (0–30m) with a Seed #1 play-by-play diary
npm run benchmark -- --scenario early --archetypes shop_default,relic_grinder,casual --trace

# Minute-0 zero-wait burst audit (detects opening 100-coin snowball)
npm run benchmark -- --scenario burst --seeds 60
```

## Workflows

### 1. Baseline & A/B Comparison (Before / After Tuning)

1. Capture a baseline JSON before changing rules:
   ```bash
   npm run benchmark -- --scenario standard --seeds 30 --out /tmp/gi-baseline.json
   ```
2. Apply numerical or rule edits in `src/` (or test hypotheticals via `--overrides '{"starterCoins":60,"packCosts":{"wilds":32}}'`).
3. Re-run and compare side-by-side deltas:
   ```bash
   npm run benchmark -- --scenario standard --seeds 30 --compare /tmp/gi-baseline.json
   ```

### 2. Evaluating a Specific Strategy or Time Horizon

```bash
# Extended 4-hour endgame run for active archetypes
npm run benchmark -- --scenario endgame --archetypes shop_default,hoarder_collector,relic_grinder

# Custom horizon & checkpoints with JSON output
npm run benchmark -- --duration 90 --checkpoints 0,5,10,20,45,90 --seeds 25 --json
```

### 3. Interpreting Results & Validation

- Check **Section 1 (节奏健康度评分卡)** first: every check (`ZERO_SOFTLOCKS`, `M0_NO_SNOWBALL`, `M10_GENTLE_OPENING`, `NO_DOMINO_CHAIN`, `BOOK_ECONOMY_RELEVANT`, `STEADY_LATE_PROGRESS`) should be `PASS`.
- Compare `shop_default`, `relic_grinder`, and `adventure_rusher` in **Section 4 (解锁时间线)** to spot single-card vs multi-card exploits or simultaneous domino unlocks.
- Verify `no_book_clicker` stalls cleanly at 0 unlocks until engaging with Book! without softlocks.
- After any edit to the simulator or game engines, run `npm test` (executes `tools/benchmark-sim.test.mjs`).

## Reference

See [references/METRICS.md](./references/METRICS.md) for full archetype definitions, scenario presets, health check thresholds, and JSON output schema.
