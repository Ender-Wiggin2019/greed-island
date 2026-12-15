# 贪婪之岛 V2 · 轻量恶性 Bug 校验系统

这套系统把**「绝不能出的恶性 Bug 硬红线」**与**「数值手感观察」**彻底拆开，日常改玩法几秒就能校验，不会被僵硬的数值基线门禁拦住。

## 日常 3 条命令

在 `greed-island/` 目录下运行：

```bash
# 1. 日常随手验（~4–6 秒）：全卡极端边界 + 真实 API 随机乱点 Fuzz + Local/Server 双端一致性
npm run verify

# 2. 按需看数值报告（无门禁、不阻断）：输出节奏、220 连拆与基线变化，仅供手感参考
npm run balance:report

# 3. 发版前深度压测（~20–30 秒）：100 seeds × 250 步真实 API 压测 + 全量构建检查
npm run verify:deep && npm run check:release
```

## 模块分工

- `invariants.mjs`：6 条硬红线（账本非负无 NaN、非成长动作禁涨 `cardExp`、图鉴单调不丢且禁发 GM/未拥有预留卡、Book! 48 卡上限与空药水保留、零软锁与失败原子回滚）。
- `edge-matrix.test.mjs`：自动从源码注册表拉取全部 `WIDGET_CARD_IDS` / `CONSUMABLE_CARD_IDS` / `PACK_LADDER_IDS` 及全部路由，扫描 7 种极端状态（0 金币、48 卡上限、全图鉴收满、仅剩 1 张立体卡 + `071`、全空药水进 `036` 修理、0 咒语不进死局战斗、离线 30 天）。
- `api-fuzz.test.mjs`：直接驱动真实 `createLocalGameApi`，随机乱序执行全动作、幂等重放和中途存档导出/重载回读；每步校验不变量。
- `parity.test.mjs`：同种子同步回放 `local-game-api.js` 与 `server/shared.mjs`（内存 SQLite），校验双端状态增量、本地导云端存档和错误码 100% 一致。

## 踩雷复现

如果 `api-fuzz.test.mjs` 报红，输出中会直接附带 `seed`、`step` 和最近 20 步动作 `trace`。调整规模或单跑某一层：

```bash
FUZZ_SEEDS=50 FUZZ_STEPS=200 node --test tools/verify/api-fuzz.test.mjs
node --test tools/verify/edge-matrix.test.mjs
node --test tools/verify/parity.test.mjs
```
