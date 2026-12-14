# V2 数值与回归基准

[立体包降价与后期旅途](journey.html) · [上轮经济与镭射评审](index.html) · [查看当前基线](baseline.json) · [三套方案原始结果](comparison-2026-12-14.json) · [调整核心参数](../../src/domain/economy-config.ts)

运行环境为 Node 22.13 以上。先在仓库根目录运行 `npm ci`。模拟使用内存档，所有测试数据均来自游戏规则和固定种子，不读取玩家存档。

| 命令 | 用途 |
| --- | --- |
| `npm run balance:check` | 复跑全部指标，先检查设计要求，再逐字段对比基线，任何差异都以非零状态退出。PR 的 CI 也会执行这一步。 |
| `TZ=America/New_York node tools/balance-track.mjs . 1680 1480 1380` | 按同一版旅途规则对比三档价格。第一个参数是源码根目录，后续为待测价格。输出两类储蓄档的首购与旅途间隔。 |
| `npm run balance:compare` | 在系统临时目录复制规则，分别运行保守、当前、高返三种方案。结果以 JSON 输出，结束后清理副本。 |
| `npm run balance:record` | 有意改变数值时更新基线。设计检查失败时禁止覆盖。先复查差异，再一起提交代码与基线。 |
| `node tools/balance-loop.mjs --seeds 30 --scenarios combo_villager,six_ordered` | 输出每局付费、免费包、事件、赏金和净金币。可用 `--root` 指向另一份源码。 |
| `npm run benchmark -- --scenario standard --seeds 30 --out /tmp/gi.json` | 获取六种玩家的完整节奏报告。后续可加 `--compare /tmp/gi.json` 比较不同版本。 |

## 如何读结果

选定方案保留前期成长、摆位收益和主动换位奖励，限制无需等待的连拆返现。参数调整后需要同时检查以下五组结果。基准命令固定使用纽约时区以复现日夜效果，种子从 1 开始递增。新档游玩与后期连拆是独立实验。

- **标准节奏**。6 个玩家画像各 30 局，观察 0、5、10、20、30、60、120 分钟。沿用节奏评分卡的 6 项检查，同时要求标准玩家两小时平均收录至少 60 种，纯抽卡不能跨过工作台解锁条件。单次巡检最多处理 40 步，`guardHits` 记录用满步数的次数，下一轮继续。它不代表游戏中的上限。
- **冻结时间连拆**。60 种普通卡、已完成全部主线与 45 次旅途、全包解锁、足额起始资金。每组 30 局，固定买 220 个基础包，继续使用赠券，触发旅途，按策略领取红宝石，遇到对决选择逃跑。记录钱包净变化，不计未领余额和卡牌的估值。六种组合都必须跑完且无盈利局。四卡比村民至少节省 500，六卡正排比错排和原地分别至少省 80、200 金币。
- **摆位**。用本地 API 保存牌组并收取 022 的产出，固定每 5 分钟收一次，共两小时。比较 1、3、5 级的单卡、三卡、四卡正排与反排。1 级三卡至少为单卡的 1.5 倍，正排至少为反排的 2 倍。满级首小时应有提升，第二小时不超过 1,650。
- **目标与长线**。20 个活跃新档在目标包解锁后优先攒钱，普通全幅和立体全幅都只统计首次付费，赠券不算。六小时内两档达成率分别至少为 90%、80%，首购中位数按达成档统计。另外 6 个新档按商店默认策略持续消费 24 小时，观察后 6 小时工作台收入，剔除 076 和 089 的直接领取。其每小时收入第 95 百分位不得超过 1,700，最终钱包第 95 百分位低于立体包标价。这里使用最近秩法，小样本的第 95 百分位就是最大值。
- **旅途频率**。活跃档每 5 分钟回访，共 20 档、每档 6 小时。休闲档每 20 分钟回访，共 12 档、每档 12 小时。两组都要在观察期结束前触发第 45 次旅途。记录第 45 次出发后和攒立体包期间的最长空档，活跃档不得超过 15 分钟，休闲档不得超过 20 分钟。另对 6 个常规消费档检查 24 小时内第 45 次出发后的最长间隔，要求不超过 15 分钟。按实际触发时间计，预览不计，同一分钟连续出发不稀释间隔。包含观察结束时仍在等的时间。未买到立体包时，储蓄窗口一直延续到观察结束。单档攒钱时间为首次实付减解锁时刻，再对买到的档取中位数。

## 立体包改价与旅途保障

当前定价为普通全幅 420、立体全幅 1,480。完成 25 次旅途后，若过去 15 分钟未出发且没有待出发次数，下次能推进旅途的付费拆包或秘宝互动（含掷骰）会补足一格。离线不会积累多次补足。实付立体包至少增加当前门槛对应的一整格。价格与等待参数在 `ECONOMY` 中，规则在 `advanceEventProgress` 中。时间保障不增加返奖额度。第六章后，累计购包进度满 30 点或再经历 6 次普通旅途，下次出发可触发第七章。电视预览与换台不计次数。

对照版为 `547e198`。重跑前后对比时复用当前模拟器，保持购买策略和计时口径一致。命令中的价格可自行增减。

```sh
snapshot=$(mktemp -d)
git archive 547e198 src data shared package.json tools | tar -x -C "$snapshot"
ln -s "$PWD/node_modules" "$snapshot/node_modules"
cp tools/benchmark-sim.mjs "$snapshot/tools/"
TZ=America/New_York node tools/balance-track.mjs "$snapshot" 1680
TZ=America/New_York node tools/balance-track.mjs . 1680 1480 1380
```

## 规则入口

- `src/domain/economy-config.ts` 管理返奖、工作台、价格和关键卡牌常数。出战限制在 `book-limits.ts`，经验表在 `cards-catalog.ts`，旅途门槛在 `event-engine.ts`。修改后同步核对 `src/card-adjustments.js` 里的玩家提示。
- `src/domain/economy.ts` 中的金币返奖额度按百分之一金币保存。一次实付后，额度更新为 `min(480, min(旧额度, 80) + 实付 × 0.72)`。赠包不补充额度。红宝石与护手的未结算余额沿用已生效的倍率，不重复放大。额度和钱包分开记账。
- 计时产金按全书共享的近期原始产量计算。经过 t 分钟后，旧产量乘以 `exp(-t / 10)`。有效增幅链长度 d 最多为 3，阈值 `K = 165 + 30d`。当 x ≤ K 时 `F(x) = x`，超过后 `F(x) = K × (1 + ln(x/K))`。每次入账为新旧 F 值各自向下取整后的差。一次收获分成多笔不会提高同一时刻的总收益。
- `tools/balance-check.mjs` 定义设计检查与基线字段。基线 JSON 不包含本机路径、个人数据或生成时间。更新基线后运行 `npm test` 和 `npm run balance:check` 验证可复现性。

## 复现提交版对照

历史报告的对照版本为 `6f66c78a86bcfa807f7385b5ba42cead94530e98`。使用同一份新模拟器分别驱动两版规则，避免将购买策略或统计口径的变化算成数值变化。在已有依赖的项目根目录执行下列命令即可重建独立对照。压测使用旧版能容纳的三组牌。

```sh
snapshot=$(mktemp -d)
git archive 6f66c78 src data shared package.json tools | tar -x -C "$snapshot"
ln -s "$PWD/node_modules" "$snapshot/node_modules"
cp tools/benchmark-sim.mjs "$snapshot/tools/"
TZ=America/New_York node "$snapshot/tools/benchmark-sim.mjs" --scenario standard --seeds 30
TZ=America/New_York node tools/balance-loop.mjs --root "$snapshot" --seeds 30 --scenarios villager,combo,combo_villager
TZ=America/New_York node tools/balance-track.mjs "$snapshot"
```

固定种子适合检测回归。连拆测试没有穷举全部阵容，首购时间也不代表实际玩家分布。旧版长线频繁用满单次巡检的 40 步，钱包余额会包含未及花出的金币。判断膨胀时应同时看连续产出、连拆净金币和首购时间。
