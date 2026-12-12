# Benchmark Reference: Archetypes, Scenarios & Metrics

## Engine Fidelity

`tools/benchmark-sim.mjs` imports the live production modules directly (no duplicated economy formulas):

- `src/adventure-actions.js` — `prepareBookState`, `resolvePackOpen`, `settleOpenedPack`, `applyAdventureAction`, `applyDeckSave`, `noteRiskDiceRoll`
- `src/game-rules.js` — `PACK_CONFIG`, `STARTER_PACK`, `computePendingMilestones`, `applyRiskDiceRoll`, `computeDiceConsume`
- `src/pack-ladder.js` — `PACK_LADDER`, `PACK_LADDER_IDS`
- `src/domain/widgets-engine.ts` — `evaluateWidgetViews`, `evaluateActiveBuffs`
- `src/domain/book-pipeline.ts` — `evaluateBookPipeline`
- `src/domain/event-engine.ts` — `MAIN_STORY_EVENTS`
- `data/cards.json` — full 170-card catalog

## Player Archetypes (`--archetypes`)

| ID | Persona | Check-in Cadence | Pack Strategy | Book! / Duels |
| :--- | :--- | :--- | :--- | :--- |
| `shop_default` | 标准活跃玩家 | Every 5m | Rarest affordable non-spell pack (`Pack.jsx` rail order); buys `spell` when battle spells < 3 | Treasury/aura deck + Risky Dice + tactical heist |
| `casual` | 休闲挂机玩家 | 0m, 5m, then every 20m | Follows shop default rail order | Casual Book! deck + Risky Dice + tactical heist |
| `relic_grinder` | 基础包单抽流 | Every 5m | Always buys 10-coin `relic` (stress-tests pack-count & pity exploits) | Treasury deck + Risky Dice + tactical heist |
| `adventure_rusher` | 多卡包连抽党 | Every 5m | Opens `relic` until multi-card packs unlock, then saves for 2–3 card packs (`slot_trio` / `dorias` / `wilds`) | Treasury deck + Risky Dice + tactical heist |
| `hoarder_collector` | 图鉴高阶收集党 | Every 5m | Saves for `full_art` / `rare` / `slot_trio` / `pure_slot` once unlocked | Alt-art & collector Book! deck + tactical heist |
| `no_book_clicker` | 纯抽卡不玩 Book! | Every 5m | Shop default | Never equips Book! or interacts with widgets; flees duels |

## Built-in Scenarios (`--scenario`)

| Scenario | Duration | Checkpoints (min) | Default Seeds | Purpose |
| :--- | ---: | :--- | ---: | :--- |
| `burst` | 0m | `0` | 50 | Opening 100-coin zero-wait snowball check |
| `early` | 30m | `0, 5, 10, 15, 20, 30` | 30 | First-session onboarding & 10-minute unlock pacing |
| `standard` | 120m | `0, 5, 10, 20, 30, 60, 120` | 20 | Full early-to-mid/late balance benchmark |
| `endgame` | 240m | `0, 10, 30, 60, 120, 180, 240` | 15 | Long-term collection, Full-Art & 8-chapter completion |

## Health Scorecard Thresholds

| Check ID | PASS Target | What It Guards Against |
| :--- | :--- | :--- |
| `ZERO_SOFTLOCKS` | `0` errors across all seeds | Negative coins, stuck battles, rule exceptions |
| `M0_NO_SNOWBALL` | `0m` unlocked ≤ `1.1/8`, free packs ≤ `0.5` | Immediate minute-0 free-pack cascade |
| `M10_GENTLE_OPENING` | `10m` (`shop_default`) newly unlocked ≤ `1.25`, free packs ≤ `1.5` | Rushed early progression before Book! caretaking |
| `NO_DOMINO_CHAIN` | Active personas median max unlocks/min ≤ `1` | Multi-pack simultaneous chain unlocks |
| `BOOK_ECONOMY_RELEVANT` | `shop_default` Book! widget share ≥ `40%` of earned coins (at 60m/30m) | Book! workbench feeling irrelevant vs raw events |
| `STEADY_LATE_PROGRESS` | `120m` (`shop_default`) unlocked ≥ `6.5/8`, stories ≥ `4/8` | Over-tuned grind or unreachable endgame packs |

## CLI Overrides (`--overrides`)

Pass a JSON object for zero-edit what-if sensitivity tests:

- `starterCoins` (number): override `STARTER_WELCOME_COINS` (default `100`)
- `packCosts` (`Record<packId, number>`): override individual pack coin prices (e.g. `{"wilds":32,"relic":12}`)
- `altArtProbability` (number): override base alt-art drop rate (default `0.04`)

## JSON Schema Summary (`--json` / `--out`)

- `meta`: `{ scenario, scenarioName, duration, checkpoints, seeds, overrides, generatedAt }`
- `health`: `[{ id, label, status: "PASS"|"WARN"|"FAIL", detail }]`
- `archetypes[id]`:
  - `checkpoints[minute]`: `{ paidPacks, freePacks, freeSharePct, collectible, collectibleP50, slotOwned, altOwned, unlockedPacks, stories, eventsDone, widgetActions, widgetCoins, duelsFought, cardsLeveledUp, coinsWallet, widgetIncomeSharePct, incomeBreakdown }`
  - `unlockTimeline[packId]`: `{ reachedPct, minute: SummaryStats, paidPacks: SummaryStats }`
  - `storyTimeline[storyId]`: `{ order, title, reachedPct, minute: SummaryStats }`
  - `passbook013` / `dice025`: `{ minute: SummaryStats, paidPacks: SummaryStats }`
  - `maxSimultaneousUnlocks` / `maxFreeBurstInMinute`: `SummaryStats` (`mean`, `p10`, `p50`, `p90`, `min`, `max`, `rate`)
  - `softlockErrors`: integer
  - `sampleTrace`: `[{ minute, text }]` (populated when `--trace` is passed)
