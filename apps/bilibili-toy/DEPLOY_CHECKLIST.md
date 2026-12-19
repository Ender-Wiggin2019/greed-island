# Bilibili Toy 完整发布指南（贪婪之岛 Book! 2.0）

本文档对应多端架构下的 Bilibili Toy 独立分发包（`apps/bilibili-toy`），已完成 **零外链静态打包、50 MB 包体压缩、safeArea 全屏安全区、云存档 + 3 槽位 + 跨 Toy 共享存档、一键三连/包月充电可配置福利、5 维度排行榜、AI 店长、二维码海报与原生相册分享**。上线前你只需替换视频 BV 号（和充电档位）重新打包上传即可。

---

## 1. 一键上传素材清单（`dist/bilibili-toy/upload-ready/`）

执行 `npm run check:toy` 后，所有待上传文件会自动汇总在 `dist/bilibili-toy/upload-ready/` 目录：

| 后台上传栏位 | 推荐文件 | 规格实测 | 备注 |
|---|---|---|---|
| **上传文件（.ZIP）** | `greed-island-bilibili-toy.zip` | **约 38.81 MiB**（≤ 50 MB 默认上限，免申大包体）<br>约 1,322 文件（≤ 2,000 推荐 / 10,000 硬上限） | 全 170 张卡面 + 全 110 张立体全幅卡 100% 离线打包，0 外域依赖 |
| **封面（4:3，建议 1200×900）** | `cover-1200x900.jpg`（或无损 `cover-1200x900.png`） | **1200 × 900 px**（精确 4:3，381 KB） | 含全幅包 + 经典/异画卡 + 风险骰子实机画面，无外链/群号 |
| **备用封面（4:3）** | `cover-alt-elena-1200x900.jpg` | **1200 × 900 px**（精确 4:3，379 KB） | 爱莲娜 + 风险骰子 + 全幅包，「手机、电脑都能玩」 |
| **Toy 主图标** | `icon-500x500.png` | **500 × 500 px**（PNG，1:1） | 集卡书徽记配靛紫书布与烫金护角 |
| **集卡书徽记备用背景** | `icon-alt-foil-500x500.png`<br>`icon-alt-pop-500x500.png` | **500 × 500 px**（PNG，1:1） | 幻彩卡膜、暖色网点 |
| **罗盘备用图标** | `icon-alt-summit-500x500.png`<br>`icon-alt-northstar-500x500.png`<br>`icon-alt-breaker-500x500.png` | **500 × 500 px**（PNG，1:1） | 山海、星芒、潮汐 |
| **原画备用图标** | `icon-alt-album-500x500.png`<br>`icon-alt-grove-500x500.png`<br>`icon-alt-reef-500x500.png` | **500 × 500 px**（PNG，1:1） | 集卡册、林间水潭、珊瑚浅海 |
| **同徽记备用背景** | `icon-alt-sky-500x500.png`<br>`icon-alt-night-500x500.png`<br>`icon-alt-sunset-500x500.png` | **500 × 500 px**（PNG，1:1） | 海岛晴空、深蓝金边卡背、海岛落日 |
| **其他备用图标** | `icon-alt-elena-500x500.png`<br>`icon-alt-pack-500x500.png` | **500 × 500 px**（PNG，1:1） | 爱莲娜头像、撕开封条的全幅包。任选一张即可替换主图标 |

---

## 2. 发布前必填配置（仅 2 个环境变量，改完重打即可）

所有福利奖励、视频 BV 号、充电门槛均集中在 [`apps/bilibili-toy/src/offers.ts`](./src/offers.ts)（纯声明式配置，随时可调，无需改 UI 或规则代码）：

- **一键三连（免费福利）**：默认点赞 + 投币 + 收藏宣传视频 → 领取 **3 × 指定包（`pure_slot`）**
- **包月充电（付费支援）**：默认 **6 元档（`600` 分）** → 领取 **1 × 立体全幅动画包（`stereo_art`）**（新玩家也可跳过前期门槛直接手撕拆封）

发布正式版前，把 `VITE_BILI_PROMO_BVID` 替换为你发布在 B 站的真实宣传视频 BV 号：

```bash
# 基础正式打包（6 元充电档 + 你的宣传视频 BV 号）
VITE_BILI_PROMO_BVID=BV1你的真实视频号 \
VITE_BILI_CHARGE_MIN_PRICE_FEN=600 \
npm run check:toy
```

> **注意单位**：`VITE_BILI_CHARGE_MIN_PRICE_FEN` 单位为**分**（6 元 = `600`，12 元 = `1200`，18 元 = `1800`）。代码内有 fail-fast 校验，传入小数或过小值会立即报错。

### 可选进阶配置

| 环境变量 | 说明 | 是否必填 |
|---|---|---|
| `VITE_BILI_PROMO_BVID` | 一键三连检测的目标视频 BV 号（必须是当前 Toy 作者本人投稿或联合投稿视频） | **正式发布必填** |
| `VITE_BILI_CHARGE_MIN_PRICE_FEN` | 包月充电解锁门槛（单位：分，默认 `600` = 6 元） | 可选（默认 `600`） |
| `VITE_BILI_SHARED_STORAGE_ID` | 在 B 站创作中心「共享存档」创建的 `st_...` 存档 ID；填后自动启用跨 Toy 共享存档同步 UI | 可选 |
| `GI_TOY_PROFILE=cdn` + `GI_TOY_CDN_URL=https://...` | 若后续想进一步把包体压到 ~20 MB，可开启 CDN 瘦身档（需在 B 站后台「外部服务访问」申报精确域名） | 可选（默认 `compact` 全离线已 < 40 MB） |

> 如需修改赠送卡包种类、数量或把充电改成 `monthly`（按自然月重复领），直接编辑 [`apps/bilibili-toy/src/offers.ts`](./src/offers.ts)。

---

## 3. B 站 Toy 发布台推荐填写项

1. **Toy 名称**：`贪婪之岛：Book! 集卡冒险`（或 `全职猎人：贪婪之岛 2.0`）
2. **上传文件**：选择 `dist/bilibili-toy/upload-ready/greed-island-bilibili-toy.zip`
3. **封面 & 图标**：上传 `cover-1200x900.jpg` 与 `icon-500x500.png`
4. **展示主题**：勾选 **深色**（与马萨多拉暗夜紫金配色一致）
5. **安全区适配**：已通过 `toy.getContainerState()` + `toy.onContainerChange()` 实时绑定 CSS 变量 `--gi-safe-top/right/bottom/left`，自动避开左上角「+关注」、右上角胶囊与底部互动条。
6. **AI 店长功能（可选）**：
   - 如需开启内置「AI 店长 · 玛萨多拉卡店掌柜」多轮对话，在 B 站发布后台 **「AI 接口」** 填入你的模型 API Key、配置单人每分钟限额 & 每日总限额并为本 Toy 开启开关即可。
   - 若暂不开启，前端会自动识别 `no_credential` 并展示友好提示，不影响其余全部玩法。
7. **外部服务访问**：
   - 默认 `compact` 打包为 **100% 纯静态离线包**，**无需申请任何外部服务域名白名单**。

---

## 4. 审核与上线前自检清单

执行 `npm run check:toy` 会自动通过以下 7 道合规闸门：

- [x] **Gate 1**：根目录存在 `index.html` 且加载官方 `//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js`
- [x] **Gate 2**：全部文件均为 B 站白名单后缀（0 `.map`、0 `.mjs`、0 `.DS_Store`）
- [x] **Gate 3**：总文件数 ≤ 2,000（实测 ~1,322，远低于 10,000 硬上限）
- [x] **Gate 4**：零根路径 `/` 引用，全部 JS `./h/` 与 CSS `../h/` 相对资源物理存在
- [x] **Gate 5**：零外站域名、零埋点、零 Service Worker、零 X.com / Fandom / GitHub 外链残留
- [x] **Gate 6**：标准 `.zip` 完整性通过 `unzip -tq`，且体积 **≤ 50 MB**（实测约 38.81 MiB）
- [x] **Gate 7**：封面（`1200×900`）与图标（`500×500`）尺寸合规，上传目录中的主封面 JPG / PNG 和十四张图标与源文件逐字节一致

### 端内真机 / 预览验证建议

上传至发布后台点击「预览」后（注意：预览态中 `getChargeUnlock` / `llmChat` 按官方规范返回 `unsupported`，进入正式发布或白名单测试链接即可完整联调）：

1. 手机竖屏 & 横屏打开：顶部不被胶囊遮挡，底部导航不被互动条遮挡。
2. 首次进岛起名：测试一键填入 B 站昵称与 `checkInputSafety` 敏感词拦截。
3. 打开底部/顶部「支援福利」面板：
   - 点击宣传视频跳转 → 完成一键三连 → 返回点击「刷新并领取」→ 拆封 **3 包指定包**。
   - 点击「开启 6 元包月充电」→ 完成收银台返回后由 `onChargeUnlockChange` 原地解锁（不刷新页面、不丢当前进度）→ 领取并手撕 **立体全幅动画包**。
   - 切换「全服榜单」查看 5 个榜位（指定图鉴 / 立体全幅 / 风险骰子连胜 / 卡牌对决 / 成就点）的日/周/月/总榜。
4. 打开设置 → 记忆卡：测试 **云存档 3 槽位** 保存/读取，以及携带 B 站扩展段的 `GI2` 记忆码导出与跨端导入。
5. 点击卡牌/图鉴分享海报：确认底部自动合成 B 站官方 Toy 二维码，并可保存相册 / 拉起原生图片分享。

---

## 5. 未来平滑迁移自建后端（可选）

若后续希望把云存档或服务端校验迁移至自有服务器 / Cloudflare Workers，无需改写任何前端页面：

- 入口壳已预置：[`apps/self-host/`](../self-host/)（使用 `@gi/backend-server`）
- B 站身份令牌（`toy.getIdentityToken()`）服务端验签模块已就绪：[`server/bilibili-identity.mjs`](../../server/bilibili-identity.mjs)（支持 ES256 JWKS 本地公钥验签 + `jti` 防重放 + `/x/toy/open/identity/verify` 兜底回源）
