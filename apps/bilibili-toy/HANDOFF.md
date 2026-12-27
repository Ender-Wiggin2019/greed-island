# Bilibili Toy & 多端可扩展架构 — Handoff 交接文档

> 最后更新：2026-12-19  
> 用途：供下一位 AI / 设计师 / 开发者直接接手当前独立 Worktree 中的全部代码与物料，继续打磨图标或调整上线配置，无需重新探索架构。

---

## 1. Worktree 与 Git 信息（接手必看）

- **当前开发 Worktree 路径**：`/Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy`
- **Git 分支**：`feat/multi-platform-bilibili-toy`（跟踪 `origin/feat/multi-platform-bilibili-toy`）
- **Remote**：`origin` → `https://github.com/Ender-Wiggin2019/greed-island.git`
- **切出基线**：`main` @ `0603e54`
- **隔离注意**：**切勿修改主 Worktree `/Users/oushuohuang/Documents/贪婪之岛/greed-island`**（其上保留有用户未提交的 `telemetry` 相关改动）。所有操作均应在 `/Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy` 中完成。

### 初次交接时的提交历史

| Commit | 内容 |
|---|---|
| `fc0f07a` | `feat(arch): establish multi-platform monorepo with pluggable backend and platform contracts` |
| `062053b` | `feat(memory-code): add namespaced extensions protocol and platform gift voucher routes` |
| `42bfa2d` | `feat(bilibili-toy): complete Bilibili Toy UI, <50MB packager, store assets, and deploy guide` |
| `735c99b` | `polish(bilibili-toy): craft flagship 500x500 icons, strip finale external links, and unblock guest/preview entry` |
| `73622e9` | `art(bilibili-toy): replace AI icons with deterministic 500x500 icons composited from authentic in-game art` |
| `efcc9b6` | `docs(bilibili-toy): add handoff guide for next-stage icon polish and release` |

---

## 2. 商店图标与正式发布配置

### 2.1 图标已重制

- 主图标为集卡书徽记，保留实心圆心、连续圆环与四枚独立三角，采用选定的第三款暖色漫画网点背景。幻彩卡膜和靛紫烫金书布版使用同一份徽记。背景绘制位于 `tools/store-book-materials.js`。游戏内卡背、网页图标和桌面图标沿用原稿。
- 「山海」「星芒」「潮汐」三款罗盘保留为备选，共用靛紫等高线底纹。
- 原稿位于 `assets/v2/brand/island-marks/`。渲染命令会在 `dist/bilibili-toy/brand-kit/` 另存透明 SVG 和透明 PNG（32、96、180、512、1024 像素），这些文件不进入游戏 ZIP。
- 上一版集卡册图标取自集卡册封面 `public/art/book/book-cover.webp`，保留四向箭头、山峰、棕榈、海浪和河流的原始构图，裁去书脊与边饰，补上深蓝底和细微纸纹。
- 林间水潭和珊瑚浅海版沿用封面中的徽记，分别使用 `public/art/parallax/` 下 001 和 002 的远景与前景。另保留按 `public/art/brand/island-mark-180.png` 重描的海岛晴空、深蓝卡背和海岛落日三版。
- 爱莲娜版使用 `public/art/intro/attendant.webp`，将视线和耳机放在画面中心区域。全幅包版使用 `public/art/shop-v3/full_art.webp` 及对应的 `full_art-foil.webp`，以 WebGL 2 分开渲染封条和袋身。
- 原画均来自本工作树。图标工具以 2000 × 2000 合成，再导出十四张 500 × 500 PNG。封面导出脚本 `generate-store-assets.py` 只处理封面，不会覆盖图标。

日常执行 `npm run check:toy` 即可。构建直接复制 `store-assets/` 的成品，并把两个说明文档一并放入 `dist/bilibili-toy/upload-ready/`。图标和封面在 B 站后台分栏上传，不放入游戏 ZIP。Gate 7 检查十四张图标和三张封面的尺寸、图标体积，并逐字节比对上传副本。

图标渲染入口是 `tools/render-store-icons.mjs`。三款罗盘的等高线背景及集卡册、林间水潭、珊瑚浅海在 `tools/store-island-scenes.js` 中合成，另三款徽记在 `tools/store-island-mark.js` 中绘制，全幅包材质绘制在 `tools/store-pack-gl.js`。只更新十二款徽记时，在渲染命令末尾添加 `--island-only`，可跳过其余两张图标。仅重新渲染时需要 Playwright Core、Chromium 和 PATH 中的 FFmpeg。若 PNG 超过 512 KiB，脚本会尝试无损重编码。下面的命令从仓库根目录运行，工具依赖放在忽略目录下，不改项目依赖。

```bash
npm install --prefix dist/bilibili-toy/art-tools --no-save --package-lock=false playwright-core@1.59.1
dist/bilibili-toy/art-tools/node_modules/.bin/playwright-core install chromium
PW_CORE="$PWD/dist/bilibili-toy/art-tools/node_modules/playwright-core" node apps/bilibili-toy/tools/render-store-icons.mjs
npm run build:toy && npm run verify:toy
```

### 封面原始工程（仅供美术参考）

- 主封面渲染脚本：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/keyart/compose.js`
- 箔面包装纸渲染器：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/film.js`
- 3D 风险骰子与多语封面渲染：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-global/work/render-og-and-covers.mjs`、`src/utils/riskyDice3D.js`
- 爱莲娜与骰子封面脚本：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-dice/work/covers.js`
- 2K 预渲染精装卡面：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/faces/`
- 游戏内高分原生素材：`public/art/shop-v3/`、`public/art/book/`、`public/art/intro/`、`public/art/island/`、`public/art/templates/full-v2.webp`、`public/art/brand/`

### 2.2 福利配置和联调

- 右上角礼物图标打开「登岛福利」。三个横幅的开关、文案、卡图、奖励、宣传视频和包月充电门槛都在 [benefits.config.json](./benefits.config.json)。改动后运行 `npm run check:toy`。
- 关注福利：关注发布账号后领 1 个稀有包，每份存档一次。SDK 的 `getAuthorRelation` 只查当前 Toy 作者，所以 `follow.authorMid` 必须填发布账号的 UID。作者本人无法关注自己，要用另一个账号验收。
- 三连福利已配置 [宣传视频 BV1oESwzrEkU](https://www.bilibili.com/video/BV1oESwzrEkU/)，每份存档可领一次，奖励 3 个指定包。视频页挂 Toy 入口需另行绑定。
- [创作中心](https://member.bilibili.com/platform/allowance/upower-manage/home) 已显示 6 元和 30 元两个包月档位，充电礼已启用。门槛为 600 分，空间跳转目标为 UID 12411973。
- 平台 SDK 检测资格，游戏本地接口发券。当前 Toy 壳锁定本地模式，独立服务端账户级发券没有接入。详见 [投稿核对表](./DEPLOY_CHECKLIST.md)。
- 直接投稿用 `dist/bilibili-toy/submit/` 的 ZIP、JPG 和主图标。完整备选目录如下。

---

## 3. 现有全部物料清单

### 3.1 完整物料目录（`dist/bilibili-toy/upload-ready/`，`dist/` 被 gitignore，可随时由 `npm run build:toy` 重建）

| 文件 | 大小 / 规格 | 状态 | 说明 |
|---|---|---|---|
| `greed-island-bilibili-toy.zip` | **38.72 MiB**（≤ 50 MB）、`1,322` 文件 | **本地通过** | 根目录直出 `index.html`，全 170 卡 + 110 立体全幅卡离线打包 |
| `cover-1200x900.jpg` | `1200 × 900`（4:3，381 KB） | **可用** | 主封面（经典卡牌 + 全幅包 + 手机风险骰子，无外链/群号） |
| `cover-1200x900.png` | `1200 × 900`（4:3，1.6 MB） | **可用** | 主封面无损 PNG 版 |
| `cover-alt-elena-1200x900.jpg` | `1200 × 900`（4:3，379 KB） | **可用** | 备用封面（爱莲娜 + 风险骰子 + 手机电脑都能玩） |
| `icon-500x500.png` | `500 × 500` PNG | **首选** | 集卡书徽记 · 暖色漫画网点（第三款） |
| `icon-alt-foil-500x500.png` | `500 × 500` PNG | **备选** | 集卡书徽记 · 幻彩卡膜 |
| `icon-alt-cloth-500x500.png` | `500 × 500` PNG | **备选** | 集卡书徽记 · 烫金书布 |
| `icon-alt-summit-500x500.png` | `500 × 500` PNG | **备选** | 山海罗盘 |
| `icon-alt-northstar-500x500.png` | `500 × 500` PNG | **备选** | 星芒罗盘 |
| `icon-alt-breaker-500x500.png` | `500 × 500` PNG | **备选** | 潮汐罗盘 |
| `icon-alt-album-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 集卡册原画 |
| `icon-alt-grove-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 林间水潭 |
| `icon-alt-reef-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 珊瑚浅海 |
| `icon-alt-sky-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 海岛晴空 |
| `icon-alt-night-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 深蓝卡背 |
| `icon-alt-sunset-500x500.png` | `500 × 500` PNG | **备选** | 贪婪之岛徽记 · 海岛落日 |
| `icon-alt-elena-500x500.png` | `500 × 500` PNG | **备选** | 爱莲娜头像 |
| `icon-alt-pack-500x500.png` | `500 × 500` PNG | **备选** | 全幅包撕封特写 |
| `DEPLOY_CHECKLIST.md` | 发布操作手册 | **已完成** | B 站后台栏位、深色主题、联调清单 |

### 3.2 Git 已追踪的商店素材目录

- `apps/bilibili-toy/store-assets/`：存放上述所有封面与图标成品。
- `apps/bilibili-toy/DEPLOY_CHECKLIST.md`：B 站发布核对清单。
- `apps/bilibili-toy/HANDOFF.md`：本交接文档。

---

## 4. 架构与功能

> 以下记录代码实现。SDK 权限、真实账号联调和内容审核状态以投稿核对表为准。

### 4.1 11 Workspace 多端架构（由 `tools/verify-architecture.mjs` 强制单向分层）

- `packages/core`（`@gi/core`）：纯规则、记忆码、纯 JS 加密门面
- `packages/runtime-contract`（`@gi/runtime-contract`）：正交契约 `GameBackend` × `PlatformHost`、`AssetResolver`（含 `document.baseURI` 解析修复 CSS 自定义属性相对路径）、`extensions.ts`、JSX-free `state.ts`、`react.tsx`
- `packages/backend-local`（`@gi/backend-local`）：可插拔本地 IndexedDB/LocalStorage 规则后端
- `packages/backend-server`（`@gi/backend-server`）：可插拔自建 HTTP/Worker 服务端后端
- `packages/platform-web`（`@gi/platform-web`）：独立 Web/PWA 宿主
- `packages/platform-bilibili`（`@gi/platform-bilibili`）：完整 Bilibili Toy SDK 适配器（`sdk-types.ts`、`cloud-sync.ts`、`entitlements.ts`、`media.ts`、`viewport.ts`、`leaderboard.ts`、`identity.ts`、`index.ts`）
- `packages/platform-mock`（`@gi/platform-mock`）：内存级 `MockToySdk` + 悬浮 `ToyDevSimulator`（生产构建自动 tree-shake）
- `packages/game-ui`（`@gi/game-ui`）：共享 React 前端门面
- `apps/bilibili-toy`：Bilibili Toy 独立入口壳、`<50 MB` 资源优化打包器（`tools/optimize-assets.py` + `tools/build.mjs` + 7 项合规闸门 `tools/verify.mjs`）
- `apps/self-host`：自建后端独立分发入口壳（搭配 `server/bilibili-identity.mjs` ES256 JWKS 验签）
- `apps/web-release`：原有独立 Web/PWA v1+v2 发行版兼容壳

### 4.2 Bilibili Toy 业务功能

1. **可配置福利与赠券系统**（`benefits.config.json`、`src/offers.ts` 和本地游戏接口）
   - 关注 UP 主 → **1 × 稀有包（`rare`）**，去空间页关注后返回会自动复查
   - 一键三连（点赞 + 投币 + 收藏）→ **3 × 指定包（`pure_slot`）**
   - 包月充电（默认 6 元 = `600` 分，支持 `once`/`monthly` 频次配置）→ **1 × 立体全幅动画包（`stereo_art`）**，通过 `onChargeUnlockChange` 付款返回原地解锁不刷页，支持新手跳过卡包阶梯锁直接手撕拆封。
2. **记忆码 `extensions` 扩展协议**（`src/storage/memory-code-codec.js` / `memory-code.js` / `save-archive.js`）
   - 写入加密防篡改 `overflowDoc.x`，按平台命名空间（如 `bilibili`）隔离；无扩展时 0 字节开销。未知命名空间随存档保留。
3. **全套端内 UI**
   - `src/components/PlatformPerksModal.jsx`：**登岛福利** + **全服榜单**（卡牌收集、猎人星级、悬赏、财力，均有日榜、周榜、月榜和总榜）
   - `src/components/MemoryCardPanel.jsx` & `src/components/CloudSyncConflictDialog.jsx`：自动分片云存档 + **3 个云端手动槽位（`ms1..ms3`）** + 跨 Toy 共享存档 + 切号/冲突安全护栏
   - `src/components/ImageShareModal.jsx`：Canvas 自动底部合成官方 `getQrCode` 二维码海报 + `saveImageToAlbum` / `sharePicture`（<1.85 MB 压缩护栏）/ `share`，已剔除 X.com 分享
   - `src/components/FirstArrival.jsx`：可选择系统预设昵称或填入 B 站昵称，头像由系统分配。
   - 全站 73 处 CSS 安全区统一迁移至 `--gi-safe-top/right/bottom/left`，由 `getContainerState` / `onContainerChange` 实时驱动。规则见「手机端适配」。

### 4.3 排行榜数据兼容

平台按玩家和榜位保留最高分。不要清榜、要求玩家重新上榜或把全部旧成绩改成高位编码。`packages/platform-bilibili/src/leaderboard.ts` 读取后统一单位，再按实际成绩降序、平台原名次升序排列。新玩家和原始分值账号继续使用原始分值。仅在本人已经使用 v3 高位编码时才沿用该编码。提交缓存按账号、榜位和北京时间日期隔离。

| 榜单 | 平台榜位 | 历史数据处理 |
|---|---|---|
| 卡牌收集 | 1 | 合并 1 至 166 张常规图鉴和 v3 偏移 16,777,049 的记录。超出卡数范围的旧积分单列，不换算、不覆盖。 |
| 猎人星级 | 2 | 兼容原始积分和 v3 偏移 1,000,000 的积分。不符合计分规则的旧记录单列。 |
| 悬赏 | 4 | 兼容原始赏金和 v3 编码。后者使用 12,500,000 以上非 5 的倍数，每 5 点赏金一档。 |
| 财力 | 5 | 继续使用原 5 号榜。3 号榜中高于骰子连胜上限 12 的成绩减 12 后另行展示，仅读取，不能依昵称去重。 |

早期版本曾复用榜位，分值重叠时平台没有提供可靠的单位标记，按兼容分值保留。已被平台最高分覆盖的历史值无法由当前榜单还原。榜首总记录数取自平台，包含单列的旧记录。SDK 最多返回前 100 条，只有能确定名次的记录才显示排名。只有能确定参与排名的记录数时才计算超越比例。不要把返回的页长或某种编码的条数当成总记录数。

---

## 5. 常用开发、构建与验证命令

```bash
cd /Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy

# 本地启动 Bilibili Toy + 悬浮 Toy 模拟器（无需 B 站真机即可调三连/充电/安全区/云存储）
npm run dev:toy

# 完整验证并重新打包 Bilibili Toy（架构门禁 + TS 类型 + 项目单测 + 压缩打包 + 7 项合规闸门）
npm run check:toy

# 单独重打/重验 Bilibili Toy（替换图标后快速重打包用）
npm run build:toy && npm run verify:toy

# 验证独立 Web v1+v2 发行版零回归（含 v1 1090 资产字节锁）
npm run check:release

# 验证自建服务端版构建
npm run build:self-host
```

### 本次验证范围

- 架构检查、TypeScript 和 961 项自动化测试通过。独立 Web 发行版和自建服务版构建通过。
- 本地七项打包检查通过。ZIP 约 38.72 MiB，1,322 个文件，核对了 81 处资源引用、14 张图标和 3 张封面。官方 toy_doctor 检查 ZIP 和主封面未报告问题。
- 解压投稿包挂在 /toy/ 子路径，用浏览器测试游客和模拟 App。覆盖首包、帮助页、三连预告、包月领取和记忆卡。另用隔离构建测试填入 BV 号后的跳转和返回复查。模拟 SDK 不能验证真实账号、充电档位或发布权限。

---

## 6. 接手开发必须遵守的约束与坑点

1. **Node 22 `strip-types` 与 `erasableSyntaxOnly: true`**：`.ts` 测试由 `node --test` 直接跑，内部务必使用 `import type` 与显式 `.ts` 后缀；Node 测试链路中禁止导入 `.tsx`（因此拆分了无 JSX 的 `packages/runtime-contract/src/state.ts`）。
2. **Bilibili Toy 硬性合规红线**：
   - 压缩包必须 **≤ 50 MB**（默认包体上限），`index.html` 位于 ZIP 根目录，0 `.map` / `.mjs` / `.DS_Store`。
   - 严禁出现根路径 `/` 静态资源引用，严禁残留外链（`verify.mjs` 已锁死 `umami.ender-wiggin.com`、`hxh.ender-wiggin.com`、`github.com/Ender-Wiggin2019`、`x.com`、`hunterxhunter.fandom.com`、`xiaohongshu.com`、视频直链和占位 BV 号、`manifest.webmanifest`、`gi-prefetch.json`）。
   - `minPrice` 单位必须是**分**（6 元 = `600`），且 `openChargePanel` / `navigate` 只能在用户点击事件中调用；`onChargeUnlockChange` 回调中禁止 `location.reload()`。
3. **V1 字节锁不可破坏**：`shared/pwa/assets.js` 与 `shared/ui/help.css` 被 v1 共享，严禁引入任何 v2/Book! 标识符（`npm run build:release` 会校验）。
4. **UI 规范**：严禁使用 Unicode Emoji 充当 UI 图标，统一使用 `lucide-react` 或项目原生 SVG/插画资产。

## 手机端适配

App 全屏展示 Toy，并在页面上方盖一排自己的按钮：左侧关注，右侧充电、分享和关闭。官方预览里，这排按钮高 32px，下沿距安全区底边约 5px。

- **这排区域不放任何可点的东西。** 新增全屏层、弹窗或顶栏时用 `var(--gi-safe-top)` 留白，弹窗的 `max-height` 也要减去上下安全区。直接写 `env(safe-area-inset-top)` 在 Toy 里读不到胶囊高度。节奏对决在 Shadow DOM 里，同样继承这个变量。
- 竖屏且顶部安全区不小于 72px 时，根节点带 `data-gi-host-bar="1"`。`apps/bilibili-toy/src/toy.css` 据此把字标放进两个胶囊之间（纯装饰，不接收点击），钱包和图标按钮单独占下一行。
- App 还没回报安全区时先留 92px（`APP_FALLBACK_SAFE_TOP`），回报后换成真实值。确认当前环境没有容器能力后归零。
- SDK 的 `onContainerChange` 和 `onPageClose` 只订阅一次，握手没完成时订阅会静默失效。所以要等宿主应答后再订阅，冷启动没拿到容器能力时按 1.5、5、15 秒重查。
- 模拟器可以调安全区高度、关注状态，也能「模拟 iOS 杀进程」。`?bridge=5000` 模拟宿主晚 5 秒应答，`?login=0` 模拟未登录。

## 杀进程后的恢复

Toy 跑在 `bilibili.com` 页面里的跨站 iframe。按 [WebKit 的说明](https://webkit.org/tracking-prevention/)，这类 iframe 的本地存储不保证留存，杀掉 App 后可能清空。因此云存储是唯一可靠的存档，本机存储只当缓存。

- 本机没有存档时，`src/components/CloudGate.jsx` 先读云端，再决定是恢复还是播放登岛剧情。7 秒后可选「先登岛」。读取失败也能离线新开局，云端旧档不会被覆盖，连上后由玩家对比选择。
- 云端主存档元数据带有本游戏生成的档案 ID 和创建时间，恢复后通行证编号、名字和头像不变。手动粘贴的记忆码不带这些信息。
- 音效、开包速度、边框、看过的公告和提示、当天领过的彩蛋存在云端键 `gi_prefs`，不超过 1,000 字节。本机已有的设置优先。对应代码在 `src/storage/device-prefs.js`。新增「只出现一次」的提示时，记得把标记加进去。
- 未登录 B 站的玩家没有云存储，杀进程后仍可能从头开始。

## 存档核对与卡顿保护

「游戏设置与记忆卡」中的「对比进度」会重新读取云端与本机，展示各自保存时间、版本、卡种、全幅异画、立体卡、金币和开包记录。核对操作不会向云端写入游戏进度。记忆码导入会重建本机档案和部分开包记录，所以跨设备的版本数字和手札长度只供参考。

- 确认上传或载入成功后，设备保留最近一次确认的本机版本标识和云端内容摘要。主存档元数据最多保留四个上游版本摘要，用于识别另一台设备延续的进度。没有额外的玩家信息上传接口。
- 本机独自前进且原云档仍在时可自动备份。云端更新、两端分叉、切号或无法判断时，已有游戏进度的设备需要人工选择。选定后再次读取两端，若数据改变则停止替换。本机载入以本地存档锁内的版本校验为准。新设备只有在本机确认为未开始的游客时才自动恢复。
- 后台按普通操作 60 秒、重要操作 15 秒的最小上传间隔预检，连续操作合并 350 毫秒。间隔内的改动会等到间隔结束后上传，不会丢弃。切到后台或关闭页面时只受 3 秒间隔限制。首次核对和上传失败都会自动重试。只在满足条件时核对、打包。启动最多等 1.5 秒就显示页面，首次 SDK 脚本下载不计入。能力探测会继续，晚到的结果直接启用云存档和安全区，不刷新页面。云端请求等候 10 秒。未返回的写入占用对应云槽，直到 SDK 明确回应或重新打开页面。
- Toy 的本机锁等待和单次 IndexedDB 操作各有 6 秒保护，已取得锁的结算不会因锁等待计时器被截断。手动云槽未成功读取前暂停写入。读不到云端时先保留本机进度，避免清缓存或重建记忆卡。
- 平台读写分为两次调用。最后一次核对结束到实际写入之间，仍可能有另一台设备提交进度。请避免多台设备同时操作同一存档。
