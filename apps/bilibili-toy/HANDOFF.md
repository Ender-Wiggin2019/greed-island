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

- 主图标为集卡书徽记，保留实心圆心、连续圆环与四枚独立三角，背景为靛紫书布与烫金护角。幻彩卡膜和暖色网点版使用同一份徽记。背景绘制位于 `tools/store-book-materials.js`。游戏内卡背、网页图标和桌面图标沿用原稿。
- 「山海」「星芒」「潮汐」三款罗盘保留为备选，共用靛紫等高线底纹。
- 原稿位于 `assets/v2/brand/island-marks/`。渲染命令会在 `dist/bilibili-toy/brand-kit/` 另存透明 SVG 和透明 PNG（32、96、180、512、1024 像素），这些文件不进入游戏 ZIP。
- 上一版集卡册图标取自集卡册封面 `public/art/book/book-cover.webp`，保留四向箭头、山峰、棕榈、海浪和河流的原始构图，裁去书脊与边饰，补上深蓝底和细微纸纹。
- 林间水潭和珊瑚浅海版沿用封面中的徽记，分别使用 `public/art/parallax/` 下 001 和 002 的远景与前景。另保留按 `public/art/brand/island-mark-180.png` 重描的海岛晴空、深蓝卡背和海岛落日三版。
- 爱莲娜版使用 `public/art/intro/attendant.webp`，将视线和耳机放在画面中心区域。全幅包版使用 `public/art/shop-v3/full_art.webp` 及对应的 `full_art-foil.webp`，以 WebGL 2 分开渲染封条和袋身。
- 原画均来自本工作树。图标工具以 2000 × 2000 合成，再导出十四张 500 × 500 PNG。封面导出脚本 `generate-store-assets.py` 只处理封面，不会覆盖图标。

日常执行 `npm run check:toy` 即可。构建直接复制 `store-assets/` 的成品，并把两个说明文档一并放入 `dist/bilibili-toy/upload-ready/`。图标和封面在 B 站后台分栏上传，不放入游戏 ZIP。Gate 7 检查十四张图标和两种格式的主封面尺寸，并逐字节比对上传副本。

图标渲染入口是 `tools/render-store-icons.mjs`。三款罗盘的等高线背景及集卡册、林间水潭、珊瑚浅海在 `tools/store-island-scenes.js` 中合成，另三款徽记在 `tools/store-island-mark.js` 中绘制，全幅包材质绘制在 `tools/store-pack-gl.js`。只更新十二款徽记时，在渲染命令末尾添加 `--island-only`，可跳过其余两张图标。仅重新渲染时需要 Playwright Core 与 Chromium。下面的命令从仓库根目录运行，工具依赖放在忽略目录下，不改项目依赖。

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

### 2.2 正式发布前的环境变量

代码与打包流程已完全就绪，正式上架 B 站前只需填入真实参数重打一次：
- `VITE_BILI_PROMO_BVID`：宣传视频真实 BV 号（当前默认占位值 `BV1xx411c7mD`，定义在 `apps/bilibili-toy/src/offers.ts`）
- `VITE_BILI_CHARGE_MIN_PRICE_FEN`：包月充电档位，单位**分**（当前默认 `600` = 6 元；18 元传 `1800`）
- 可选 `VITE_BILI_SHARED_STORAGE_ID`：在 B 站创作中心「共享存档」创建的 `st_...` ID
- 可选：在 B 站发布后台「AI 接口」配置 Key 并为本 Toy 开启，以启用内置「AI 店长」

```bash
cd /Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy
VITE_BILI_PROMO_BVID=BV1你的真实视频号 VITE_BILI_CHARGE_MIN_PRICE_FEN=600 npm run check:toy
```

---

## 3. 现有全部物料清单

### 3.1 直接上传目录（`dist/bilibili-toy/upload-ready/`，`dist/` 被 gitignore，可随时由 `npm run build:toy` 重建）

| 文件 | 大小 / 规格 | 状态 | 说明 |
|---|---|---|---|
| `greed-island-bilibili-toy.zip` | **38.81 MiB**（≤ 50 MB）、`1,322` 文件 | **已验通可用** | 根目录直出 `index.html`，全 170 卡 + 110 立体全幅卡离线打包 |
| `cover-1200x900.jpg` | `1200 × 900`（4:3，381 KB） | **可用** | 主封面（经典卡牌 + 全幅包 + 手机风险骰子，无外链/群号） |
| `cover-1200x900.png` | `1200 × 900`（4:3，1.6 MB） | **可用** | 主封面无损 PNG 版 |
| `cover-alt-elena-1200x900.jpg` | `1200 × 900`（4:3，379 KB） | **可用** | 备用封面（爱莲娜 + 风险骰子 + 手机电脑都能玩） |
| `icon-500x500.png` | `500 × 500` PNG | **首选** | 集卡书徽记 · 烫金书布 |
| `icon-alt-foil-500x500.png` | `500 × 500` PNG | **备选** | 集卡书徽记 · 幻彩卡膜 |
| `icon-alt-pop-500x500.png` | `500 × 500` PNG | **备选** | 集卡书徽记 · 暖色网点 |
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

## 4. 已完成并验收通过的代码架构与功能全览

> 以下部分**全部实现完毕、无未完成 UI 占位、已通过自动化单测 + 浏览器实包解压端到端验收**，原则上无需返工。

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

### 4.2 已完整接通的 Bilibili Toy 业务功能

1. **可配置福利与赠券系统**（`apps/bilibili-toy/src/offers.ts` + `src/adventure-actions.js` + `src/storage/local-game-api.js`）
   - 一键三连（点赞 + 投币 + 收藏）→ **3 × 指定包（`pure_slot`）**
   - 包月充电（默认 6 元 = `600` 分，支持 `once`/`monthly` 频次配置）→ **1 × 立体全幅动画包（`stereo_art`）**，通过 `onChargeUnlockChange` 付款返回原地解锁不刷页，支持新手跳过卡包阶梯锁直接手撕拆封。
2. **记忆码 `extensions` 扩展协议**（`src/storage/memory-code-codec.js` / `memory-code.js` / `save-archive.js`）
   - 写入加密防篡改 `overflowDoc.x`，按平台命名空间（如 `bilibili`）隔离；无扩展时 0 字节开销；未知命名空间跨端往返无损保留；通用进度全端 100% 互通。
3. **全套端内 UI**
   - `src/components/PlatformPerksModal.jsx`：**支援福利** + **全服榜单**（5 榜 × 日/周/月/总榜）+ **AI 店长**（`toy.llmChat` 多轮对话）
   - `src/components/MemoryCardPanel.jsx` & `src/components/CloudSyncConflictDialog.jsx`：自动分片云存档 + **3 个云端手动槽位（`ms1..ms3`）** + 跨 Toy 共享存档 + 切号/冲突安全护栏
   - `src/components/ImageShareModal.jsx`：Canvas 自动底部合成官方 `getQrCode` 二维码海报 + `saveImageToAlbum` / `sharePicture`（<1.85 MB 压缩护栏）/ `share`，已剔除 X.com 分享
   - `src/components/FirstArrival.jsx`：一键填入 B 站昵称 + `checkInputSafety`（已登录严格校验；游客 `not_logged_in` 与预览态 `unsupported` 不阻塞单机起名）
   - 全站 73 处 CSS 安全区统一迁移至 `--gi-safe-top/right/bottom/left`，由 `getContainerState` / `onContainerChange` 实时驱动。

---

## 5. 常用开发、构建与验证命令

```bash
cd /Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy

# 本地启动 Bilibili Toy + 悬浮 Toy 模拟器（无需 B 站真机即可调三连/充电/安全区/云存储/AI）
npm run dev:toy

# 完整验证并重新打包 Bilibili Toy（架构门禁 + TS 类型 + 789 单测 + 压缩打包 + 7 项合规闸门）
npm run check:toy

# 单独重打/重验 Bilibili Toy（替换图标后快速重打包用）
npm run build:toy && npm run verify:toy

# 验证独立 Web v1+v2 发行版零回归（含 v1 1090 资产字节锁）
npm run check:release

# 验证自建服务端版构建
npm run build:self-host
```

### 截至交接时的实测状态（全绿）

- `npm run verify:arch`：11 workspaces PASSED
- `npm run typecheck`：0 errors
- `npm test`：**789 / 789 PASSED**
- `npm run verify:toy`：**7 / 7 合规闸门 PASSED**（ZIP **38.81 MiB ≤ 50 MB**，1,322 文件，0 外站域名/禁用词，79 处相对路径可达，16/16 商店素材尺寸和副本一致）
- `npm run build:self-host` & `npm run build:release`：全部 PASSED
- **浏览器实包解压端到端实测**：将 `dist/bilibili-toy/upload-ready/greed-island-bilibili-toy.zip` 完整解压至干净目录并挂载于 `/toy/2bWHiv9nfxMjlmAI/` 实测游客模式与 App 模式，**0 本地 404、0 控制台错误**，开包、三连、充电原地解锁手撕立体全幅卡、5 榜排行、AI 店长、Book! 分享海报、云端槽位与 `GI2-` 记忆码全部跑通。

---

## 6. 接手开发必须遵守的约束与坑点

1. **Node 22 `strip-types` 与 `erasableSyntaxOnly: true`**：`.ts` 测试由 `node --test` 直接跑，内部务必使用 `import type` 与显式 `.ts` 后缀；Node 测试链路中禁止导入 `.tsx`（因此拆分了无 JSX 的 `packages/runtime-contract/src/state.ts`）。
2. **Bilibili Toy 硬性合规红线**：
   - 压缩包必须 **≤ 50 MB**（默认包体上限），`index.html` 位于 ZIP 根目录，0 `.map` / `.mjs` / `.DS_Store`。
   - 严禁出现根路径 `/` 静态资源引用，严禁残留外链（`verify.mjs` 已锁死 `umami.ender-wiggin.com`、`hxh.ender-wiggin.com`、`github.com/Ender-Wiggin2019`、`x.com`、`hunterxhunter.fandom.com`、`xiaohongshu.com`、`BV1CbCXzLEKF`、`manifest.webmanifest`、`gi-prefetch.json`）。
   - `minPrice` 单位必须是**分**（6 元 = `600`），且 `openChargePanel` / `navigate` 只能在用户点击事件中调用；`onChargeUnlockChange` 回调中禁止 `location.reload()`。
3. **V1 字节锁不可破坏**：`shared/pwa/assets.js` 与 `shared/ui/help.css` 被 v1 共享，严禁引入任何 v2/Book! 标识符（`npm run build:release` 会校验）。
4. **UI 规范**：严禁使用 Unicode Emoji 充当 UI 图标，统一使用 `lucide-react` 或项目原生 SVG/插画资产。
