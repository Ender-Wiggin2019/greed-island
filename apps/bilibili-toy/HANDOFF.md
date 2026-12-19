# Bilibili Toy & 多端可扩展架构 — Handoff 交接文档

> 最后更新：2026-12-19  
> 用途：供下一位 AI / 设计师 / 开发者直接接手当前独立 Worktree 中的全部代码与物料，继续打磨图标或调整上线配置，无需重新探索架构。

---

## 1. Worktree 与 Git 信息（接手必看）

- **当前开发 Worktree 路径**：`/Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy`
- **Git 分支**：`feat/multi-platform-bilibili-toy`（已推送至 `origin/feat/multi-platform-bilibili-toy`）
- **Remote**：`origin` → `https://github.com/Ender-Wiggin2019/greed-island.git`
- **切出基线**：`main` @ `0603e54`
- **隔离注意**：**切勿修改主 Worktree `/Users/oushuohuang/Documents/贪婪之岛/greed-island`**（其上保留有用户未提交的 `telemetry` 相关改动）。所有操作均应在 `/Users/oushuohuang/Documents/贪婪之岛/greed-island-bilibili-toy` 中完成。

### 当前分支提交历史

| Commit | 内容 |
|---|---|
| `fc0f07a` | `feat(arch): establish multi-platform monorepo with pluggable backend and platform contracts` |
| `062053b` | `feat(memory-code): add namespaced extensions protocol and platform gift voucher routes` |
| `42bfa2d` | `feat(bilibili-toy): complete Bilibili Toy UI, <50MB packager, store assets, and deploy guide` |
| `735c99b` | `polish(bilibili-toy): craft flagship 500x500 icons, strip finale external links, and unblock guest/preview entry` |
| `73622e9` | `art(bilibili-toy): replace AI icons with deterministic 500x500 icons composited from authentic in-game art` |
| *(本次提交)* | `docs(bilibili-toy): add handoff guide for next-stage icon polish and release` |

---

## 2. 当前待接手事项（用户不满意的点 & 上线前收尾）

### 待处理 1（核心）：重做 Bilibili Toy 1:1 图标（`500 × 500 px` PNG）

用户对目前尝试过的 3 类方案**均不满意**：
1. **已有 PWA 图标**（`public/art/brand/app-icon-maskable-512.png`）：质感偏平、不够精致。
2. **AI 生图重绘版**：质感油腻、偏通用手游风，与游戏原画气质不符（用户反馈：“不要用这种生图，参考游戏内已有素材，你这生图质感不好”）。
3. **当前 Python/PIL 拼贴合成版**（`apps/bilibili-toy/store-assets/icon-500x500.png`、`icon-alt-elena-500x500.png`、`icon-alt-pack-500x500.png`）：用户仍不满意，希望由下一位 AI 重新打磨。

#### 给下一位 AI 的高价值线索（怎么做出用户认可的质感）

项目此前已经有一套**高质量、经过用户认可的封面渲染流水线**（HTML5 Canvas + Playwright Chromium + 真 WebGL 3D 风险骰子 + 定制烫金反射与印刷质感），位于上级目录的 `outputs/` 中：
- 主封面渲染脚本：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/keyart/compose.js`
- 箔面包装纸渲染器：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/film.js`
- 3D 风险骰子与多语封面渲染：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-global/work/render-og-and-covers.mjs`、`src/utils/riskyDice3D.js`
- 爱莲娜与骰子封面脚本：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-dice/work/covers.js`
- 2K 预渲染精装卡面：`/Users/oushuohuang/Documents/贪婪之岛/outputs/greed-island-2.0-mixed/work/faces/`
- 游戏内高分原生素材：`public/art/shop-v3/`、`public/art/book/`、`public/art/intro/`、`public/art/island/`、`public/art/templates/full-v2.webp`、`public/art/brand/`

> 建议：先向用户对齐喜欢的图标构图方向（如特写 3D 风险骰子、特写卡包/实体徽章、角色或极简标识），再采用与封面同等级的 Canvas/SVG/WebGL 精修管线出图，**不要**用生硬的 PIL 旋转贴图或通用 AI 3D 生图。

#### 替换图标的操作方式

1. 将最终 `500 × 500 px` `.png` 覆盖至 `apps/bilibili-toy/store-assets/icon-500x500.png`（如需删减备用图标，同步更新 `apps/bilibili-toy/tools/build.mjs` 的 `storeFiles` 与 `apps/bilibili-toy/tools/verify.mjs` 的 `requiredStoreAssets`）。
2. 注意：`apps/bilibili-toy/tools/build.mjs` **不会**自动运行 `generate-store-assets.py`，它会直接拷贝 `apps/bilibili-toy/store-assets/` 中的成品到 `dist/bilibili-toy/upload-ready/`，并通过 `verify.mjs` Gate 7 校验像素尺寸为精确 `500×500`。
3. 如不想再通过 `generate-store-assets.py` 重写图标，可将 `generate-store-assets.py` 改为新的渲染脚本或仅保留封面导出逻辑。

### 待处理 2：正式发布前的环境变量填入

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
| `greed-island-bilibili-toy.zip` | **38.81 MB**（≤ 50 MB）、`1,322` 文件 | **已验通可用** | 根目录直出 `index.html`，全 170 卡 + 110 立体全幅卡 100% 离线打包，0 外链 |
| `cover-1200x900.jpg` | `1200 × 900`（4:3，381 KB） | **可用** | 主封面（经典卡牌 + 全幅包 + 手机风险骰子，无外链/群号） |
| `cover-1200x900.png` | `1200 × 900`（4:3，1.6 MB） | **可用** | 主封面无损 PNG 版 |
| `cover-alt-elena-1200x900.jpg` | `1200 × 900`（4:3，379 KB） | **可用** | 备用封面（爱莲娜 + 风险骰子 + 手机电脑都能玩） |
| `icon-500x500.png` | `500 × 500`（1:1，324 KB） | **待重做** | 当前为 PIL 原画合成 Book! 版 |
| `icon-alt-elena-500x500.png` | `500 × 500`（1:1，335 KB） | **待重做/可删** | 当前为 PIL 原画合成爱莲娜版 |
| `icon-alt-pack-500x500.png` | `500 × 500`（1:1，359 KB） | **待重做/可删** | 当前为 PIL 原画合成全幅包版 |
| `DEPLOY_CHECKLIST.md` | 发布操作手册 | **已完成** | B 站后台栏位、深色主题、联调清单 |

### 3.2 Git 已追踪的商店素材目录

- `apps/bilibili-toy/store-assets/`：存放上述所有封面与图标源成品（已 commit 并 push）。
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
- `npm run verify:toy`：**7 / 7 合规闸门 PASSED**（ZIP **38.81 MB ≤ 50 MB**，1,322 文件，0 外站域名/禁用词，79 处相对路径可达，5/5 商店素材尺寸精确）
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
