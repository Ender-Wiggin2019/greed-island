# 贪婪之岛 Book! 版 · 玩法 v4 实施契约（单一事实来源）

> 本文件是 v4 大改（「终极减法」审阅版）的**工程契约**：状态结构、函数签名、API 形状、数值表与 UI 规则。
> 所有实现（规则层 / 双端 API / UI）必须与本文件一致；发现矛盾时以本文件为准，并在交付说明里指出。
> 只改 Book! 版（`src/`、`server/`）。`editions/v1/` 冻结不动；`shared/` 只能做可选（opt-in）改动。

---

## 0. 不可违反的仓库红线

1. **零 Unicode Emoji**（组件、CSS 伪元素、玩家文案）。图标只能来自 `src/components/IslandGlyphs.jsx` 自绘 SVG 或 `public/art/icons/*.webp`。
2. **唯一货币**：金币一律 `<Coin/>` 图标 + 数字（`src/components/Coin.jsx`），引擎/服务端纯文本金额用 `<CoinText text/>` 渲染；**禁止出现字母「J」作为货币**。
3. **所有金币获得**都走 `src/utils/coin-fx.js`：拿到服务端确认后在同一同步块里写余额并 `celebrateCoins({ amount, from })`；延后开播的用 `holdCoins(amount, { key })` + `celebrateCoins({ key, requireHold: true, from })`。
4. **Island Pop 设计系统**（`src/styles/tokens.css`）：紫罗兰夜空底、纸面/贴纸表面、墨色描边、硬投影、`--font-display` 得意黑、`--font-num` Lilita One。只用 token 与原语（`.gi-btn/.gi-paper/.gi-panel/.gi-chip/.gi-title/.gi-eyebrow/.gi-coins/.gi-sparkle`），**禁止散落十六进制色**。每个视图只用一个主点缀色。只动画 `transform/opacity`，`prefers-reduced-motion` 关闭装饰循环。≤760px 移动端可用。
5. **UI 自解释**：不堆长段说明。用刻度、进度条、槽位灯、倒计时、数字跳动、聚光灯解释规则；每张卡/词条/金库只给**一句话**。
6. **Local / Node / D1 三端同构**：所有规则写在纯函数模块里，`src/storage/local-game-api.js` 与 `server/shared.mjs` 只做「读状态 → 调纯函数 → 原子写回」。**数据库零改表**：新状态全部进 `users.book_json`（`bookState`）。
7. `npm test` 全绿（含零 Emoji 守卫、v1 资产不变）+ `npm run build` 通过。

---

## 1. 模块地图（谁拥有什么）

| 模块 | 文件 | 职责 |
| --- | --- | --- |
| Book! 规则核心 | `src/book-engine.js` | 通用词条 v4、专属效果表（100 张 + 道具卡）、页数、卡牌成长经验、金库模型、**开库结算 `simulateVaultHarvest`**、开包触发 `applyPackOpenToBook`、Book! 评估 `evaluateBookDeck`、bookState 归一化/迁移 |
| 卡包阶梯 | `src/pack-ladder.js`（新） | 7 款卡包定义、卡池构成、事件限定保留卡、解锁条件与进度、解锁立赠 |
| 抽卡与奇运 | `src/game-rules.js` | `drawPack`（排除/强制异画/叠张/路标权重）、奇运（始终积蓄，013 只负责「可见」与回涌）、骰子、旧兼容导出 |
| 咒语与冒险 | `src/spell-engine.js`（新） | 40 张咒语、9 名 NPC 对决、27 个事件、5 种延后信物 |
| 动作分发 | `src/adventure-actions.js`（新） | `applyAdventureAction()` 纯函数分发 + `buildAdventureView()` 会话视图；双端唯一入口 |
| 本地 API | `src/storage/local-game-api.js` | 路由 → 纯函数 → IndexedDB 事务 |
| 服务端 API | `server/shared.mjs` + `server/node-db.mjs` + `server/d1-db.mjs` | 路由 → 纯函数 → `db.applyAdventureMutation()` 原子事务（CAS on `book_json`） |
| UI | 见 §9 | |

依赖方向（禁止循环）：`pack-ladder.js` ← `game-rules.js` ← `book-engine.js` ← `spell-engine.js` ← `adventure-actions.js` ← API。
`pack-ladder.js` 不 import 任何其它规则模块（需要的卡号集合自己声明）。`book-engine.js` 为向后兼容**再导出** `PACK_UNLOCK_RULES / THEMED_PACK_CARD_IDS / computeUnlockedPackIds`（来自 pack-ladder）。

---

## 2. bookState v4（`users.book_json` / 本地 `profile.bookState`）

```js
{
  bookVersion: 2,            // 不变（迁移闸门）
  rulesVersion: 4,
  rev: 0,                    // 每次写入 +1；服务端 CAS 用
  deck: ["022", ...],        // ≤ 12 张
  cardAffixes: { [cardId]: { unlocked: [{id, rank}], equipped: [id] } },
  growth: {},                // 旧字段，保留只读兼容（v4 不再写）
  affixStacks: { [cardId]: n },   // 「历练 quest」层数（按卡种）
  cardExp: { [cardId]: n },       // 卡牌成长经验（按卡种永久继承）
  vaults: { [cardId]: { anchor: ms|null, banked: number, packs: number, stored: number } },
  severed: [cardId],              // 014 断缘剪影板上的卡
  spellsUsed: { [spellId]: n },   // 已消耗副本（可用 = 收藏副本数 − 已用）
  wishesUsed: n,                  // 015 任性魔神已许愿次数（可许 = 015 副本数 − 已用）
  freePacks: { [packId]: n },
  unlockedPacks: [packId],
  pendingUnlocks: [packId],       // 待播「破锁动画」的卡包（UI 确认后移除）
  diceStreak: 0,
  settledPacks: 0,
  lastPack: { id: null, streak: 0 },   // 018 连买递减
  effects: {                       // 一次性/短期增益（咒语、事件留下的）
    signpost: null | { cardId, packsLeft },
    nextPack: { extraCards: 0, unownedBoost: false },
    clue: null | eventId,
  },
  adventure: {
    battle: null | BattleState,    // §7
    event: null | EventState,      // §7
    relics: [RelicState],          // ≤ 3
    visited: [eventId],
    met: [npcId],
    lastNpc: null | npcId,
    goldDust: 0,                   // 金粉袋子克数
  },
  stats: { harvests: 0, harvestCoinsTotal: 0, bestHarvest: 0, battlesWon: 0, eventsDone: 0, spellsCast: 0, newCards: 0 },
  tutorial: { step: "open" | "place" | "harvest" | "done" },
  shatteredLog: [{ cardId, affixId, rank }],   // 最近 5 条，供 1034 净化修复
  guideClaimedSteps: [], betaMigration: null, // 旧字段保留
}
```

归一化规则（`normalizeBookState`）：所有新字段缺失时给默认值；数值钳制；未知 id 丢弃；**旧存档无损**：
- `tutorial`：缺失时，若该档已有任何开包记录 / deck 非空 / `starterClaimed` → `"done"`，否则 `"open"`。（归一化拿不到开包记录时由 API 层在 `ensureProfileBookState` 里补判。）
- `vaults["022"]`：缺失且 022 在 deck 中时，用旧 `coinAccrualAt`（本地 `profile.coinAccrualAt` / 服务端 `users.coin_accrual_at`）推算 `banked`，保证老玩家腹袋里已攒的不丢。
- 旧通用词条 → v4 词条映射见 §4.3。

---

## 3. 卡包阶梯（`src/pack-ladder.js`）

**事件限定保留卡**（不进任何常规卡池，只能靠事件获得）：
`RESERVED_EVENT_CARD_IDS = ["000","002","017","005","008","015","031","035","046","053","054","077","079","092","099"]`

「常规卡」= 非 gm、非保留卡、且（014 断缘在 Book! 生效时）不在 `severed` 上。

| 顺位 | id | 短名 | 价格 | 张数 | 卡池 | 解锁条件 | 解锁立赠 |
| :-: | --- | --- | --: | :-: | --- | --- | --- |
| 1 | `relic` | 基础包 | 10 | 1 | 常规指定卡和道具卡（含劣质杂卡） | 初始开放 | — |
| 2 | `spell` | 咒语包 | 45 | 3 | 全部咒语卡 | 收录 10 种非咒语卡 且 照料秘宝 2 次 | 咒语包 ×1 |
| 3 | `dorias` | 奇运包 | 36 | 2 | 奇运主题表剔除保留卡 | 累计购包 180 金币 且 秘宝产出 90 金币 | 奇运包 ×1 |
| 4 | `pure_slot` | 指定包 | 40 | 1 | 常规指定卡 | 拥有 20 种指定卡 且 完成 10 次岛屿旅途 | 指定包 ×1 |
| 5 | `rare` | 稀有包 | 90 | 1 | A、S、SS 级常规指定卡 | 收录 38 种非咒语卡 且 秘宝产出 350 金币 | 稀有包 ×1 |
| 6 | `slot_trio` | 指定三连 | 110 | 3 | 常规指定卡 | 累计购包 1500 金币 且 拥有 38 种指定卡 | 指定三连 ×1 |
| 7 | `full_art` | 全幅包 | 420 | 1 | 从指定卡、道具卡、咒语卡中选一类，只抽未收录的常规全幅异画 | 收录 54 种非咒语卡 且 秘宝产出 700 金币 | 全幅包 ×1 |
| 8 | `stereo_art` | 立体全幅包 | 1480 | 1 | 已登记且不属于限定奖励的未收录立体全幅 | 收录 70 种非咒语卡 且 秘宝产出 2000 金币 | — |

付费拆开立体全幅包至少增加一整格旅途进度，原有进度保留至储存上限。旅途基础门槛从 100 点开始，完成 10、25、45 次后分别为 130、170、220 点。完成 25 次起，距上次出发已满 15 分钟且没有待出发次数时，下一次付费拆包、原本能推进旅途的秘宝互动或掷骰会补足一格。正常进度超过一格的部分照常保留。赠券、领取红宝石赏金与护手退税不触发补足。离线不会自动出发或累计多次补足。旧档没有计时记录时，从首次符合条件的操作开始计时。

第六章后，累计付费拆包权重满 30 点，或再经历 6 次普通旅途，均可在下次出发时进入第七章。两条条件独立计数，电视预览、换台和赠券不计次数。此前的购包进度保留。

卡包、秘境和地图挑战的「收录」条件按永久图鉴与当前持有卡去重统计，消耗卡牌不扣进度。「拥有」条件仍按实际持有卡判断。

普通全幅图鉴有 166 种，其中全幅包可抽 150 种，分为 84 种指定卡、26 种道具和 40 种咒语。默认选指定卡，可以直接切换类别。剩下 16 种为限定指定卡。只有可出战卡适用词条规则。

立体全幅图鉴按三层资源登记表统计，共 110 种。立体全幅包可抽 93 种，另外 12 种来自宗师试炼，4 种来自地图挑战，017 通过 102 兑换券升级。限定立体卡收录原卡后仍不入包。两种卡包都遵守 014 断缘，卡池收齐后停止出售，新卡入池后自动恢复。立体包享受商店折扣，不使用赠券。同款返券改送普通全幅包，额外抽取、路标和许愿保留至下个适用卡包。

每张立体全幅按一张异画结算成长和词条，保留 `variant: "alt"` 与独立的 `stereo: true`。永久图鉴 `catalogStereoUnlocked` 记录专包与限定奖励，旧档可按已完成的挑战恢复相应版本。普通异画不会自动升级。通行证按收录 1、3、5 种发放成就，扩池后保留已达成的成就。

旧存档加载时，未用的生态包券每张换两张基础包券，冒险包券每张换三张基础包券。转换后去掉旧券与退役包的解锁记录。已完成的剧情和过去的拆包记录保留。

导出：
```js
export const PACK_LADDER;                // 上表，含 { id, name(短名), cost, cardsPerPack, filter, ranks?, forceAlt?, affixFloor?, unlock: [{kind, target, cards?, label}] , gift: true|false }
export const RESERVED_EVENT_CARD_IDS;    // Set
export const THEMED_PACK_CARD_IDS;       // { dorias: Set }
export const PACK_UNLOCK_RULES;          // { [id]: { id, starterUnlocked, unlockHint, unlockTitle, conditions } } 旧形状兼容
export function isRegularCard(card, { severed = [] } = {});
export function packPool(cards, pack, { severed = [], recordedCardIds = [] } = {});           // 数组
export function packUnlockProgress(packId, facts) -> { unlocked, conditions: [{ label, value, target, done }] , best: 0..1 }
export function computeUnlockedPackIds({ ownedCardIds, paidPacksCount, explicitUnlocked, facts? }) -> string[]   // 旧签名兼容
export function refreshPackUnlocks(bookState, facts) -> string[] // 变更 bookState：加入 unlockedPacks、freePacks[id]+1、pendingUnlocks；返回新解锁 id
// facts = { ownedCardIds:Set, slotOwnedCount, paidPacksCount, harvestCoinsTotal, bestHarvest, catalogById }
```
旧存档已解锁的包保持解锁、不补赠；新加的 3 款包对已达标的老玩家在下一次加载时解锁并立赠。

---

## 4. 通用词条 v4（12 条，`UNIVERSAL_AFFIXES`）

阶位 D/B/A/S/SS 与配色不变。普通卡装 1 条，全幅异画装 2 条。

| id | 名 | 阶位 | 数值（按阶） | 生效时机 |
| --- | --- | --- | --- | --- |
| `expand` | 扩容 | B–SS | B 占 ½ 页 / A 不占页 / S 不占页且页数 +1 / SS 不占页且页数 +2 | 布局 |
| `gilt` | 铸金 | D–SS | 底金 +6/+10/+16/+26/+42 | 开库，每次触发 |
| `radiance` | 棱光 | A–SS | 倍率 ×1.25/×1.45/×1.75 | 开库，每次触发 |
| `crystal` | 晶脆 | B–SS | ×1.6/×1.9/×2.3/×2.8；碎裂 1/6、1/7、1/8、1/10；碎时爆 +40/+80/+140/+220 | 开库；碎裂在结算后判定 |
| `resound` | 重鸣 | A–SS | A 50% 再触发 1 次 / S 再触发 1 次 / SS 再触发 2 次 | 开库 |
| `extra_draw` | 叠张 | B–SS | 开包 14%/24%/36%/52% 多开 1 张；SS 另有 8% 多开 2 张 | 开包 |
| `encore` | 连封 | B–SS | 开包 6%/10%/15%/22% 赠同款券；S 2% / SS 5% 改赠全幅包券 | 开包 |
| `foil` | 彩印 | B–SS | 异画率 ×1.2/×1.4/×1.6/×1.8；S/SS 开出异画时 30% 赠券（S 稀有包，SS 全幅包） | 开包 |
| `quest` | 历练 | D–SS | 每次开库/胜战/事件 +1 层；每层底金 +1/+2/+3/+4/+6；每满 8 层永久倍率 ×1.15（叠乘） | 开库 |
| `breaker` | 破甲 | B–SS | 对决偷窃/进攻额外抢 +15/+25/+40/+60 金币；S/SS 无视普通防壁 | 对决 |
| `ward` | 念甲 | B–SS | 对决开局防盾 1/1/2/2 层；S/SS 格挡时反弹 | 对决 |
| `keen` | 敏锐 | B–SS | 开局看穿 NPC 1/2/2/3 张卡、逃跑率 +10/15/20/25%；S/SS 始终预知意图 | 对决 |

### 4.3 旧词条无损迁移（幂等）
`gild→gilt`，`laser→radiance`（阶位低于 A 的抬到 A），`prism→radiance`，`glass→crystal`，`echo→resound`，`growth→quest`，`interest→gilt`，`invite→encore`，`omen→foil`，`iris→foil`，`bargain→encore`，`negative→expand`（S）。
映射后同一张卡出现重复 id 时：保留高阶，并把它**再升 1 阶**作为补偿（不超过该词条上限）。v2 的更旧 id 先经旧表映射到 v3 再映射到 v4。

---

## 5. Book!、成长与金库（`src/book-engine.js`）

### 5.1 页数
`BASE_BOOK_SLOTS = 3`，收录 12/30/60 种 → 4/5/6 页；`MAX_BOOK_SLOTS = 12`（含加页），`MAX_BOOK_CARDS = 12`。页数可为 ½（扩容 B）。

### 5.2 卡牌成长经验 `cardExp`
- **只有放在 Book! 出战页（未溢出）的卡**才会累计经验；经验按 `cardId` 永久保存，重复卡/异画/卸下再装都继承。
- `GROWTH_DEFS[cardId] = { track, levels: [0, t2, t3, ...], label, awakenText?, perLevel: [...] }`；`cardLevel(cardId, exp)`；`growthView(cardId, exp)` → `{ level, maxLevel, exp, nextExp, progress(0..1), awakened, label }`。
- 065 魔女的回春药在 Book!：所有「+1 经验」事件改为 +2（045 的金币型经验除外）。062 国王俱乐部：首格卡经验加倍。
- 默认 5 级阈值 `[0, 3, 8, 15, 25]`。特例：014 `[0,5,15,30,50]`；九颗蛋为「单阈值觉醒」：037 12、038 6、039 15（胜战 +5 / 事件 +3）、040 10、041 5、042 10、043 8、044 6、045 500（开库金币计入）。093 无经验，按收录总种数 `[0,20,40,60,80]` 自动升 5 阶。

经验来源（`track`）：`dupPull`(014,036,098) · `packOpened`(007,040,050) · `plainPull`(004：开出 B 级及以下的卡) · `rarePull`(038：A+ 或异画) · `altPull`(077) · `newCard`(042) · `harvestClaim`(046) · `harvestTrigger`(051,054,037 计重触发次数,003 计右邻被再触发) · `firstSlotHarvest`(044) · `harvestCoins`(045) · `roam`(076：在新格位开库) · `agedWine`(006：≥4 天开坛) · `deepPond`(008：≥3 轮领取) · `battleWin`(039,050) · `eventDone`(039) · `moveSpell`(041：施放 1005/1039/1016) · `diceRoll`(043) · `deflect`(084) · `block`(085) · `steal`(094) · `grudge`(055：拆包无新卡 / 对决被抢)。

### 5.3 金库（7 张，只有在 Book! 出战页才运转）

```js
export const VAULT_DEFS = {
  "022": { kind: "charges", name: "四次元腹袋", intervalMs: 300000, perCharge: 10, maxCharges: 3 },
  "046": { kind: "charges", name: "沐浴金池", intervalMs: 480000, perChargeByLevel: [20,27,34,41,48], maxChargesByLevel: [2,2,2,3,3], waterBoost: 1.5 },
  "008": { kind: "pond", name: "等差养鱼池", intervalMs: 240000, packStep: 1, step: 5, capByLevel: [120,180,240,300,360] },
  "006": { kind: "wine", name: "陈酿酒坛", intervalMs: 360000, packStep: 1, ladder: [0,10,25,45,75,115,170], topByLevel: [170,200,235,265,300] },
  "009": { kind: "tree", name: "四季果树", intervalMs: 360000, packsPerUnit: 2, perUnit: 15, maxUnits: 6, fullBonusPack: "adventure" },
  "098": { kind: "pile", name: "吞金银盆", onDupByLevel: [10,14,18,21,24], capByLevel: [160,185,210,235,260] },
  "089": { kind: "pile", name: "贪婪国库", taxPct: 25, onWin: 25, capByLevel: [200,230,260,290,320] },
};
```
- 状态 `{ anchor, banked, packs, stored }`。`banked` 为**小数单位**；`units = floor(banked + elapsed·speed/interval)`（封顶）；`nextInMs` 由小数部分推出。
- 金库价值：charges = units×perCharge；pond = `min(cap, 5·n(n+1)/2)`（n=单位数）；wine = ladder[min(6,n)]（第 6 天取 topByLevel）；tree = units×15；pile = stored（封顶）。
- 速度：定时金库 `speed = Π(026 ×1.35, 047 ×1.6, 099 ×1.2)`；046 邻接水系卡时再 ×1.5；003 邻接的水系金库（046/008/006）再 ×1.5。026 另给 charges 型上限 +1。
- **再基准（rebase）**：deck 变化 / 开库 / 开包 / 升级前，把已流逝时间折进 `banked`，`anchor = 活跃 ? now : null`。离开 Book! 的金库冻结保留已攒进度，回到 Book! 继续。
- 开包推进：pond/wine 每包 +1 单位；tree 每 2 包 +1；098 每张重复卡 `stored += onDup`；089 每次付费买包 `stored += round(实付×25%)`、每场胜战 +25；012 黄金辞典在 Book!：开出新卡时所有活跃金库 +1 单位。
- **新手引导预装**：`tutorial.step === "place"` 且 022 首次进入 deck → `vaults["022"].banked = 1`（立刻可领 +10），`tutorial.step = "harvest"`。
- 领取后：charges 保留未满一格的小数进度（若已满格则清零）；pond/wine/tree 清零；pile 清零；tree 满 6/6 领取额外 `freePacks.adventure += 1`。

```js
export function computeVaultViews({ bookState, layout | slots, now }) -> [VaultView]
// VaultView = { cardId, kind, name, active, units, maxUnits, amount, maxAmount, nextInMs, ready, level, progressText, unitLabel }
export function rebaseVaults(bookState, { slots, now })   // 原地修改
```

### 5.4 开库结算 `simulateVaultHarvest`（Balatro 式，**无上限**）
```js
simulateVaultHarvest({ bookState, slots /* resolveDeckSlots().slots 活跃部分 */, vaultClaims /* [{cardId,name,amount}] */, ownedCardIds, catalogById, walletCoins, random, previewOnly })
-> { base, multiplier, crystalBurst, totalCoins, steps, shattered, quest, expDelta, nextDeck, freePacksGranted, notes, diceOutcome }
```
1. 底金 = Σ 金库领取额；每个金库一步 `source:"vault"`（`baseDelta = amount`）。
2. Book! 活跃卡**从左到右**逐张触发（触发次数 = 1 + 重触发，单卡上限 4）：专属效果（`base` 加法 / `mult` 加倍率 / `xmult` 乘倍率 / 条件 / 计数 / 复制 / 借用词条），再叠通用词条（gilt、radiance、crystal、quest）。
3. `totalCoins = round(base × mult) + crystalBurst`，**不设上限、不打折**。
4. 结算后：晶脆碎裂（017 大天使、085 替身之铠在 Book! 时不碎；036 回收屋按等级自动修复）、quest 层数 +1、开库型成长经验、游走卡换位（028/076）、055 复仇消耗、025 骰子连胜、`stats.harvests/harvestCoinsTotal/bestHarvest`。
- `steps[]` 形状**沿用旧版**（`slotIndex, cardId, cardName, source, label, baseDelta, multDelta, xmult, baseAfter, multAfter`），`source ∈ vault|card|retrigger|copy|crystal|dice|consumed`，便于复用 `BookCascade` 动画。
- `evaluateBookDeck()` 保留并补充：`harvestPreview: { base, multiplier, expectedCoins }`（按当前可领额预估）、`extraDrawChance`、`encoreChancePct`、`altMult`、`discountRate`、`vaultSpeed`、`battleMods`、`luckVisible`、`luckFloor`、`growth: [growthView…]`、`sever: { active, slots, level }`。
- **移除**：`BOOK_SYNERGIES`、`AFFIX_RESONANCES` 改为导出空数组；`computeActiveSynergies` / `computeAffixResonances` / `resonancesForAffix` 返回空数组（保留导出防止旧引用报错）。200% 返利公式与 `MAX_RETURN_RATIO` 不再参与任何结算。

### 5.5 开包触发 `applyPackOpenToBook`
```js
applyPackOpenToBook({ bookState, slots, draws /* 含 rolledAffixes */, ownedBefore, catalogById, pack, chargeCost, isPaid, random, now })
-> { bookTriggers: [BookTrigger], instantCoins, instantEvents: [InstantEvent], freePacksGranted: {}, bonusDraws: [{id, variant, from}] }
// BookTrigger = { cardId, kind: "exp"|"vault"|"instant", deltaText, progress: { value, max, text }, leveledUp, newLevel, badge }
// InstantEvent = { type: "coins"|"free_pack"|"spell"|"card", cardId, amount?, packId?, label }
```
只处理 Book! 活跃卡（除「抽到时立得」类即时效果：052/060/029/053/099/007 对抽到的卡本身生效，不要求在 Book!）。包括：成长经验（§5.2 开包类来源）、金库推进（§5.3）、叠张已在抽卡阶段完成、连封/彩印赠券、038/077 赠券、007 每满 10 经验生 1 张双词条高阶常规卡（`bonusDraws`）、012 新卡推进金库、`stats.newCards`。**开包不再有 Book! 返利金币**（只剩即时金币）。

### 5.5b 给 API 层的高层函数（book-engine 导出，双端只调这些）
```js
normalizeBookState(raw, { ownedCardIds, altCardIds, catalogById, legacy: { coinAccrualAt, hasProgress } = {}, now })
applyDeckChange(bookState, nextDeck, { ownedCardIds, altCardIds, catalogById, now }) -> { tutorialPrimed: bool }   // 金库 rebase、022 引导预装、076 换位记录；调用前 API 已校验 deck 合法
performHarvest({ bookState, ownedCardIds, altCardIds, catalogById, walletCoins, now, random }) -> { harvest: HarvestResult | null, coins }  // 无可领金库时 harvest=null；原地修改 bookState（金库清零、quest、经验、碎裂、换位、stats、tutorial→done）
performPackOpenBookEffects({ bookState, draws, ownedBefore, ownedCardIds, altCardIds, catalogById, pack, chargeCost, isPaid, random, now }) -> { bookTriggers, instantCoins, instantEvents, freePacksGranted, bonusDraws }  // 原地修改 bookState
computeVaultViews({ bookState, ownedCardIds, altCardIds, catalogById, now }) -> VaultView[]
```

### 5.6 专属效果（100 张指定卡 + 道具卡）
按审阅版「七、000–099 全部 100 张指定卡精炼表」逐张实现：**每张只保留 1 个核心效果**，`text` 即玩家看到的一句话（≤ 16 字为宜，可用数值）。字段沿用旧引擎（`base/mult/xmult/xbase/when/per/retrigger/copy/mirror/consumeLeft/wander/random/free/freeRight/pageCost/pages/discount/altMult/luckFloor/upgradeAll/upgradeAdj/upgradeSelf/glassSafe/instant`）并新增：`vault`（金库卡）、`growth`（成长卡引用 GROWTH_DEFS）、`battle: {...}`（对决修正，交给 spell-engine 读取）、`event: {...}`（事件修正）、`vaultSpeed`、`vaultCap`、`dice`。道具卡（100+、unnumbered）保持简单的加法/倍率/负面效果。

---

## 6. 奇运（`src/game-rules.js`）
- 奇运**始终在后台积蓄**（`computeNextLuck` 不再要求 013），抽卡权重始终受奇运影响。
- 013 幸运存折在 Book!：`luckVisible = true`（LuckDock 才显示刻度）+ 清空回涌底运 +10%。其它底运：017 +10、020 +5、084 按等级 +5→+16。
- 风险骰子赌台（025）原有冷却机制保留；025 在 Book! 时开库还会自动掷一次 20 面骰（大吉倍率按连胜 ×1.15 递增至 ×3.0；大凶本次开库归零，087/030 可护；043 觉醒上限 ×4.5 且 50% 免大凶）。

---

## 7. 咒语、对决、事件、信物（`src/spell-engine.js`）

### 7.1 咒语库存
`spellInventory(collection, bookState)` → `[{ id, name, count, phase: "tool"|"start"|"battle", text }]`，`count = 该咒语所有副本 − spellsUsed[id]`。消耗只增加 `spellsUsed`，**收藏记录与图鉴不倒退**。

| 组 | 咒语 | 效果（一句话） |
| --- | --- | --- |
| 日常工具 | 1024 看破 · 1037 再生 · 1032 宝签 · 1010 拟态 · 1020 赝品 · 1034 净化 · 1030 路标 · 1031 解析 · 1038 名单 · 1040 通讯 | 刷 1 条新词条 / 多余重复卡换金币 / 随机常规卡 / 复制一张已有卡并重滚词条 / 指定包券+25 金币 / 修碎晶脆+补奇运 / 接下来 3 包定向提高某卡权重 / 解锁一个保留卡事件线索+下包多 1 张 / 下包未收录卡权重翻倍+线索 / 赠未收录 B/A 指定卡 |
| 开战与奇遇 | 1005 磁力 · 1017 冲突 · 1027 追踪 · 1039 同行 · 1016 漂流 · 1009 再来 | 开对决（随机 / 更强更肥 / 重遇上次对手）/ 必出新事件 / 必出新事件（保留卡事件权重高）/ 重访已到过的事件 |
| 对决回合内 | 窥探：1001 偷窥 · 1002 透视 · 1015 念视 · 1033 紧贴 · 1036 神眼；偷窃打断：1006 扒手 · 1007 窃盗 · 1021 强夺 · 1011 复制 · 1008 交换 · 1018 征收 · 1028 投石 · 1029 凶弹 · 1022 堕落 · 1023 妥协；防御脱身：1003 防壁 · 1019 城门 · 1004 反射 · 1025 暗幕 · 1026 圣水 · 1035 坚牢 · 1014 离开 · 1012 左迁 · 1013 初心 | 见 spell-engine 定义 |

### 7.2 宝可梦式对决
- 9 名 NPC、3 档**隐藏**难度（UI 不显示档位）。NPC 有 `resolve`（气势，归零即胜）、`pouch`（金币 + 2–4 张常规卡）、意图表。
- 每回合 2 选 1：**打 1 张对决咒语** 或 **逃跑**（基础逃跑率 50%，受 keen/005/086/095 等修正）。之后 NPC 按意图行动；8 回合后 NPC 自行离开。
- 战利品先进 `battle.loot`，对决结束（胜 / 逃脱成功 / NPC 离开 / 妥协）才入账；逃跑失败或被抢时 **NPC 优先反抢本场刚抢到的战利品**，没有战利品才顺走少量金币（≤ 钱包 10%，单次 ≤ 30）。**绝不毁号**：不拿走玩家原有卡牌。
- 084 圣骑士在 Book!：防壁/城门升级为反射。其余 Book! 对决修正从专属效果 `battle` 字段与 breaker/ward/keen 词条读取。

```js
startBattle({ bookState, mods, npcId?, mode: "magnet"|"clash"|"track", random, catalog }) -> BattleState
battleAction(state, { kind: "spell"|"flee", spellId }, { mods, random, catalog, wallet }) -> { state, log: [LogLine], ended, outcome?: { result: "win"|"escaped"|"left"|"truce"|"lost_loot", coins, cards: [{id,variant}], exp: {...}, stats } , spellConsumed: spellId|null }
battleView(state, mods) -> BattleView   // 只暴露玩家「看得到」的信息（意图/口袋按窥探结果遮挡）
```

### 7.3 杀戮尖塔式事件
- 27 个事件：15 个保留卡原作剧情（000 支配者问答大会、002 磊札躲避球、017 悬崖孤村救人、005、008、015、031、035、046、053、054、077、079、092、099 各一个）+ 12 个日常/博弈/伏击事件。
- 事件 = 1–3 个节点，每节点 2–3 个选项；选项一句话写清代价与收益（可带「需要某咒语/卡」条件，不满足则置灰并显示原因）。
- `startEvent({ bookState, mods, mode: "accompany"|"drift"|"revisit", random }) -> EventState`；`chooseEvent(state, choiceId, ctx) -> { state, outcome, ended }`；`eventView(state, ctx) -> EventView`。
- **5 种延后信物**（最多 3 件，挂商店「旅途信物栏」）：
  - 金粉袋子：开包重复卡可一键分解成金粉（按稀有度 4–30g），满 100g 换 1 张指定包券，保留余量。
  - 绝兹绝拉悬赏令：赢 3 场对决 → 兑现 +200 金币 + 稀有包券。
  - 比司吉修行笔记：接下来 5 次开库，Book! 每张成长卡经验 +1。
  - 封坛生酒券：再拆 8 包后开封 → +260 金币。
  - 生命之音倒计时：再拆 4 包内赢 1 场对决或施放 1034 净化即可拆弹（拆弹奖励全幅包券）；否则爆炸扣 15% 钱包（≤120）后消失。

### 7.4 015 任性魔神 · 一次性神灯
可许次数 = 015 副本数 − `wishesUsed`。三选一：巨款（+260；若拥有 015 全幅异画则 +520）/ 稀世卡包（稀有包券，20% 改为全幅包券）/ Book! 词条升阶（指定一张卡的一条已装备词条 +1 阶）。

### 7.5 跨模块接口（规则层之间的唯一约定）

**Book! → 对决/事件修正**（`evaluateBookDeck()` 返回，spell-engine 只读这两个对象，不自己解析卡牌）：
```js
battleMods = {
  shields: 0,            // 开局免费防盾层数（ward 1/1/2/2 + 085 自动挡 1→2）
  reflectOnBlock: false, // ward S/SS：格挡时反弹
  wallToReflect: false,  // 084：防壁/城门升级为反射
  seeIntent: false,      // 021、keen S/SS、1015 效果：预知 NPC 下回合意图
  revealCards: 0,        // keen 1/2/2/3 + 096 免费透视(2)：开局看穿 NPC 口袋卡张数
  fleeBonus: 0,          // keen +10/15/20/25（百分点）
  alwaysFlee: false,     // 005、086、095：逃跑必成
  dropLootOnFlee: false, // 086：逃跑时震落 NPC 1 件战利品给你
  hideStart: false,      // 095：开局自带暗幕
  stealBonusCoins: 0,    // breaker +15/25/40/60
  ignoreWall: false,     // breaker S/SS、083：进攻无视防壁/暗幕
  firstSpellFreeChance: 0, // 027：0.5
  npcWontSteal: false,   // 000：NPC 不敢偷你
  counterOnSteal: false, // 082：被偷时反劈 NPC 1 张卡
  immuneTeleport: false, // 087
  rememberNpc: false,    // 090：交手过的 NPC 下次明牌
  doubleCast: false,     // 091 且相邻 14170 汽油：每回合可连打 2 张
  stealCount: 1,         // 094：Lv 满（偷满 5 张）后为 2，且优先高阶
  stealPriorityRare: false,
  startStun: false,      // 088：开局震晕 NPC 1 回合
  firstRobImmune: false, // 092：免首次被反抢
  swapBest: false,       // 030：交换必换 NPC 最稀有卡
  peekSpellAfter: false, // 096：战后吐 1 张窥探咒语（1001/1002/1015 随机）
  shieldBreak: false,    // 051 满级：进攻破盾
  curseTransfer: false,  // 073：负面效果转嫁给 NPC
  allies: 0,             // 001：每 2 张奇兽 +1 助战（每回合 10% 额外偷 1 次/只，上限 3）
  probe: false,          // 034：开局知道 NPC 口袋最高稀有度
  revengeReady: false,   // 055 记仇满 3：本场偷窃翻倍（触发后清零，由 API 写回）
  questStacks: 0,        // 仅展示
}
eventMods = { rareEventMult: 1 /* 010 ×2 */, immuneNegative: false /* 019 */, markBest: false /* 016 */ }
```

**规则层互调**（`adventure-actions.js` 负责粘合）：
- `book-engine`：`onAdventureEvent(bookState, { slots, kind, amount = 1, now }) -> BookTrigger[]`，`kind ∈ battleWin|eventDone|moveSpell|steal|block|deflect|robbed|diceRoll|growthBonus`，负责成长经验、quest 层数、089 胜战税金、`stats`。
- `book-engine`：`rollAffixesForPull(card, variant, random, { table: "fullArt" }?)`、`mergeRolledAffixes(entry, rolled, hasAlt)`、`upgradeAffixRank(rank, steps)`、`cardMaxAffixSlots(hasAlt)` 签名保持不变。
- `spell-engine` **不 import 其它规则模块**：所需数据/函数全部经 `ctx` 注入（`ctx.helpers.rollAffixesForPull / mergeRolledAffixes / upgradeAffixRank / cardMaxAffixSlots`、`ctx.regularCards`、`ctx.catalogById`、`ctx.battleMods`、`ctx.eventMods`、`ctx.random`、`ctx.now`、`ctx.wallet`、`ctx.owned`、`ctx.collection`）。它直接修改传入的 `bookState`（`adventure / spellsUsed / effects / wishesUsed / cardAffixes`），并返回**增量描述**：
  ```js
  Delta = { coins: 0, luck: 0, collection: [{ cardId, variant, delta }], freePacks: { [packId]: n },
            adventureEvents: [{ kind, amount }], text: "一句话结果", cards: [{id, variant}], packs: [packId] }
  ```
- 信物钩子（spell-engine 导出，API 在对应时机调用）：`relicsOnPackOpen(bookState, ctx) -> Delta`（封坛生酒券倒数、生命之音倒数/爆炸）、`relicsOnHarvest(bookState, ctx) -> Delta & { growthBonus }`（比司吉笔记：本次开库后 `onAdventureEvent(kind:"growthBonus")`）、`relicsOnBattleWin(bookState, ctx) -> Delta`（悬赏令计数、生命之音拆弹）、`salvageDuplicates(bookState, { cardId, variant, count, rank }, ctx) -> Delta & { grams, burst }`。

---

## 8. API（本地与服务端完全一致）

新增路由（全部 `POST`，body 为 JSON，返回体都带最新 `session`）：

| 路由 | body | 返回（除 `session` 外） |
| --- | --- | --- |
| `vaults/claim` | `{}` | `{ claimed, harvest: HarvestResult, coins }` |
| `pocket/claim`（旧） | `{}` | 同上 + 旧字段 `{ claimedCharges, earnedCoins, pocket }` |
| `book/sever` | `{ cardId, on }` | `{ severed }` |
| `genie/wish` | `{ choice: "coins"|"pack"|"affix", cardId?, affixId? }` | `{ wish: { choice, coins?, packId?, affix? }, coins }` |
| `spells/cast` | `{ spellId, cardId?, packId? }` | `{ cast: { spellId, text, coins?, cards?, packs?, battle?, event? }, coins }` |
| `battle/action` | `{ kind: "spell"|"flee", spellId? }` | `{ battle: BattleView|null, log, ended, outcome?, coins }` |
| `event/choose` | `{ choiceId }` | `{ event: EventView|null, outcome, ended, coins }` |
| `relics/salvage` | `{ cardId, variant, count }` | `{ salvage: { grams, goldDust, burst?: { coins, packId } }, coins }` |
| `adventure/ack` | `{ kind: "unlock", packId }` | `{}` |

`HarvestResult = { id, vaults: [{cardId,name,amount}], base, multiplier, crystalBurst, totalCoins, steps, shattered, freePacksGranted, deckOrder, nextDeck, notes, diceOutcome }`。
以上所有冒险类路由的返回体都额外带 `coinDelta`（本次钱包净变化，可为负）与 `serverTime`。`VaultView` 在会话里额外带 `nextAt`（ISO，下一单位到账的绝对时间），UI 也可以用 `computeVaultViews({ bookState, … now })` 在前端每秒实时重算。

**开包响应**（`packs/:id/open`、starter、milestone）：移除 `bookSettlement`；新增 `bookTriggers`、`instantEvents`、`instantCoins`、`freePacksGranted`、`extraDraws`；`cards[]` 可多于 `cardsPerPack`（叠张多开的卡 `extra: true`，007 生出的卡 `bonusFrom: "007"`）。

**会话**（`auth/me` 等）新增 `session.adventure`（由 `buildAdventureView` 生成，双端一致）：
```js
{
  vaults: [VaultView], harvestReady: bool, harvestPreview: { base, multiplier, expectedCoins },
  spells: [{ id, name, count, phase, text }], relics: [RelicView], genie: { wishes },
  battle: BattleView|null, event: EventView|null,
  sever: { active, slots, level, exp, nextExp, cards: [cardId] },
  growth: [{ cardId, level, maxLevel, exp, nextExp, progress, awakened, label }],
  packLadder: [{ id, name, cost, unlocked, gifted, conditions: [{label,value,target,done}], best }],
  pendingUnlocks: [packId], tutorial: { step }, luckVisible: bool,
  stats: {...}, goldDust: n,
}
```
`session.pocket` 继续存在（由 022 金库视图换算，兼容旧 UI）；`session.book` 中 `synergies` 为空数组。
starter 开包**不再自动把 022 放进 Book!**（交给新手引导第 2 步）。

服务端原子写：`db.applyAdventureMutation({ userId, expectedRev, bookJson, coinDelta, nextLuck?, collectionDelta: [{cardId, variant, delta}], now })` → `{ status: "ok"|"conflict"|"insufficient", user }`。以 `bookState.rev` 做 CAS，金币不得为负，收藏副本不得为负。Node 与 D1 两套实现语义相同。

---

## 9. UI 契约

全局：沿用 Island Pop；新增样式文件只放 `src/styles/`；每个组件一个主点缀色；文案一句话；能用进度条/槽位灯/数字说明的就不写字。

| 组件 | 位置 | 要点 |
| --- | --- | --- |
| `VaultDock.jsx` 秘宝金库台 | 商店拆包台下方、Book! 栏上方 | 每个激活金库一枚贴纸：卡面缩略图 + 名称 + 刻度（格子/鱼池三角数/酒坛天数/果子/银盆条）+ 倒计时 + 可领额；一个大按钮【领取】（全部领取）；无金库时显示一句「把金库卡放进 Book! 才会攒钱」+ 去 Book! |
| `BookDeckDock.jsx` | 商店 | 开库回放：底金落账 → 从左到右逐张弹跳（加法蓝金 `+16`、乘算烈焰 `×1.45`、重触发二次弹跳、晶脆碎裂爆钱）→ 总额喷金币（coin-fx）。常驻显示「下次开库预估」 |
| `PackUnlockBanner.jsx` | 商店浮层 | 锁链裂开 + 新包浮现 + 「立赠 1 包」+【立即免费拆开】【稍后再拆】 |
| `Pack.jsx` 拆包台 | 商店 | 9 包短名；柜台末尾露出下 1–2 款未解锁的黄铜锁槽；点锁弹出条件与实时进度条 |
| `Opening.jsx` | 开包舞台 | 翻完牌后底部依次滑出「Book! 成长触发带」（卡缩略图弹跳 + 进度条增长 + 升级金光）；即时金币走 coin-fx；支持叠张多开（最多 5 张）；持有金粉袋子时重复卡显示「分解成金粉」；移除旧的回本账本 |
| `BookStage.jsx` | Book! | 删除「试演」与共鸣/羁绊芯片；成长卡显示等级徽章与经验条；014 在 Book! 时显示 `SeverBoard` |
| `SeverBoard.jsx` | Book! 内 | 1–5 个剪位，拖入/点击放入常规卡（中缝剪裂错位效果），拖出/点击复原 |
| `SpellDock.jsx` | 商店底部 | 「咒语与旅途」：按组列出可用咒语（数量角标）、信物栏（≤3）、神灯（015）；点咒语 → 需要目标时弹出选择 → 施放 |
| `BattleStage.jsx` | 全视口舞台 | 宝可梦式：上方 NPC（立绘剪影/气势条/口袋/意图气泡），下方玩家（战利品袋 + 对决咒语手牌）+【逃跑】；每回合日志一句话 |
| `EventStage.jsx` | 全视口舞台 | 杀戮尖塔式：插画区 + 一段短叙述 + 2–3 张选项卡（代价/收益图标化）；结果页展示获得物 |
| 新手引导 | 商店/开包/Book! | 3 步聚光灯（呼吸金框 + 虚线箭头 + 一句提示），完成后永久消失；删除首页 `PlayGuideBanner` 挂载。统一使用 `src/components/GuideSpotlight.jsx`（`guideClass(active, base)` / `<GuideHint text arrow/>` / `<GuideToast text actionLabel onAction/>`），不要各自另造样式 |

### 9.1 组件 props 契约（`main.jsx` 按此挂载；所有 `on*` 回调返回 Promise，失败时 reject，组件负责自己的按钮 loading/禁用态）

```jsx
<VaultDock session adventure={session.adventure} bookState={session.bookState} byId ownedCardIds altCardIds now
  claiming tutorialStep onClaim={(fromEl) => Promise<HarvestResponse>} onOpenBook onInspectCard={(card, variant) => void} />
<BookDeckDock session cards owned ownedCardIds recentHarvest={HarvestResult & {id}|null} onHarvestDone={(id) => void}
  onSaveDeck onInspectCard highlightEmpty />          // 开库回放到 done 时 celebrateCoins({ key: "harvest:"+id, requireHold: true, from: 记分牌 })
<LuckDock luck luckVisible dice ownedCardIds book recentFloorEvent onFloorEventConsumed onVisitCard onOpenDice />
<PackCounter packs ladder={session.adventure.packLadder} coins busy pendingId buy preview unlockedPacks freePacks discountRate revealReady />
<PackUnlockBanner entry={packLadder 条目} onOpenNow={() => Promise} onLater={() => Promise} />
<Opening ...现有 props tutorialStep onPlaceInBook={() => void} goldDustRelic={bool} onSalvage={({cardId, variant, count}, fromEl) => Promise} />
                                                       // 即时金币：main.jsx 已 holdCoins(instantCoins, { key: "instant:"+openingId })，Opening 在触发带出现时 celebrateCoins({ key, requireHold: true, from })
<BookStage ...现有 props adventure={session.adventure} tutorialStep onSever={(cardId, on) => Promise} onTutorialBack={() => void} />
<SpellDock adventure byId ownedCardIds owned book busy onCast={({spellId, cardId?, packId?}, fromEl) => Promise}
  onWish={({choice, cardId?, affixId?}, fromEl) => Promise} onResume={() => void} onInspectCard />
<BattleStage battle={BattleView} byId onAction={({kind, spellId?}, fromEl) => Promise<{battle, log, ended, outcome}>} onClose />
<EventStage event={EventView} byId onChoose={(choiceId, fromEl) => Promise<{event, outcome, ended}>} onClose />
```
金币：所有冒险类接口返回 `coinDelta`（本次净增减）；`main.jsx` 在拿到响应的同一块里 `acceptSession(res.session)` 并对正的 `coinDelta` 调 `celebrateCoins({ amount, from: fromEl })`。组件只负责把「金币从哪里迸出」的元素传上来。
