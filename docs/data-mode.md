# 游戏数据模式合同

浏览器端通过 `src/storage/game-api.js` 暴露与现有 `src/game.js` 的 `api(path, options)` 兼容的入口：

```js
import {
  gameApi,
  getGameMode,
  setGameMode,
  getServerUrl,
  setServerUrl,
  quickValidate,
} from "./storage/game-api.js";

await gameApi("cards");
```

## 模式

- `server` 是默认模式，`npm run dev`、`npm start` 和普通 `vite build` 使用 `/api`。`VITE_SERVER_URL` 为空表示同源；设置后必须是 `http://` 或 `https://`，不能含账号、密码、query 或 hash。
- `local` 是纯浏览器模式：卡表由 `data/cards.json` 打包进客户端，游客/账号、本地金币结算、随机卡池、异画、集卡、历史和幂等开包记录写入 IndexedDB。静态模式不向服务器同步，也不把服务器存档复制到本地。
- `setGameMode(next)` 在模式变化时默认只返回确认计划，不写入配置；只有 `setGameMode(next, { confirm: true })` 才切换。这样 `local` 与 `server:<origin>` 存档不会被静默覆盖。
- local 模式支持多个本地档案。游客注册为本地账号后，登出会新建游客档案；旧档案仍保留在同一个 local IndexedDB scope 中，可以重新登录。

`gameApi` 的路径与服务端合同一致：`auth/me`、`auth/guest`、`auth/register`、`auth/login`、`auth/logout`、`cards`、`packs`、`packs/:id/open`、`collection`、`history`，并保留 `/api`、`/cards/catalog`、`/cards/collection`、`/me`、`/session`、`/state`、`/openings` 别名。开包请求应继续携带 `Idempotency-Key` 和 `expectedUserId`。

服务器模式的网络失败抛出 `GameApiError`，其中 `code === "OFFLINE"`、`offline === true`、`status === 0`；不会自动切到 local，也不会覆盖另一模式的存档。

## 快速校验

```js
const report = await quickValidate();
// { ok, mode, serverUrl, scope, checks, errors }
```

local 校验检查内置卡表、IndexedDB 和跨标签页协调能力；缺少 IndexedDB 会返回 `NO_INDEXEDDB`，说明当前只能使用临时内存存档。server 校验只请求 `/api/health`，带超时并使用 `credentials: "include"`，且必须收到 JSON `{ "ok": true }`；静态站 fallback 返回 HTML 200 也会被判为失败。

## 静态构建

```sh
npm run build:static
```

该命令即正式发布构建（同 `npm run build:release`，见下）；只想单独构建 Book! 版静态包用 `npm run build:static:v2`。Cloudflare Workers Builds（环境变量 `WORKERS_CI`）里直接跑根目录 `vite build` 会被拒绝，防止只把 Book! 版发布到 `/`。部署时使用 hash 路由（例如 `/#book`），因此无需服务器端 history fallback；网站挂在根路径时使用默认 Vite `base: "/"` 即可。静态模式直接读取打包卡表及浏览器存档。

### 正式发布（两个版本，同源）

推送或合并到 GitHub 的 `main` 后，`Deploy production` 使用 Node.js 22 安装锁定依赖，运行 `npm run check:release`，通过后才部署 Cloudflare Worker `greed-island-hxh`。提交到 `main` 的 pull request 由 `CI` 运行同一套检查。发布日志可在 [GitHub Actions](https://github.com/Ender-Wiggin2019/greed-island/actions) 查阅，Cloudflare 的部署记录会标注 Git 提交 SHA。

GitHub 的 `production` 环境只允许 `main` 发布。它使用环境变量 `CLOUDFLARE_ACCOUNT_ID` 和环境密钥 `CLOUDFLARE_API_TOKEN`。更新密钥时，可在 Cloudflare 的 Worker 设置中为该 Worker 创建新的外部 CI/CD 凭据。需要重发 `main` 时，可在 GitHub Actions 手动运行 `Deploy production`。测试站通过 `npm run deploy:test` 发布，使用独立的 Worker 和 D1。

```sh
npm run build:release   # 构建 + 隔离校验
npm run check:release   # 本地运行发布前的测试与构建校验
npm run deploy:prod     # 使用本机 Wrangler 登录手动发布正式站
```

| 路径 | 内容 |
| --- | --- |
| `/` | 统一入口，先只读检查存档，再加载经典版（`editions/v1/`）或 Book! 版（`src/`） |
| `/v2/` | 仅兼容旧书签，保留查询参数与页面锚点后转到根目录，`noindex` |
| `/h/<sha256 前 10 位>/<文件名>` | 两个版本的内容寻址美术，`immutable` 长缓存 |
| `/art/...` | 第一版的原始美术（冻结字节），兼容旧链接 |

- 仓库结构：`editions/v1/` 是第一版冻结代码（取自 `dc21f35`）加有意回补的存档功能；`shared/` 放两版共用模块（存储引擎、记忆卡区块、记忆卡面板、激活码、帮助页、公告、PWA）；`src/` 是 Book! 版。
- 第一版美术由 `editions/v1/asset-lock.json`（全量 sha256）锁定。`public/` 中被 Book! 版替换的文件从 `editions/v1/asset-overrides/` 取原字节；替换美术后运行 `node tools/freeze-v1-assets.mjs` 补齐。锁定文件缺失时构建直接失败。
- 构建期把字面量 `/art/...` 改写为 `/h/` 地址；运行时拼出的路径必须包在 `assetUrl()`（`shared/pwa/assets.js`）里，并登记在 `tools/build-release.mjs` 的 `DYNAMIC_ART_PREFIXES`，否则发布校验失败。
- `tools/build-release.mjs` 会校验：第一版产物不含 Book! 版的 scope、数据库、存储键和名称；所有 `/h/` 引用存在且字节与哈希一致；第一版 `/art/` 与锁定字节一致；根 service worker 覆盖两版资源，统一入口不提前执行任一版的代码；`/v2/` 带 `noindex`。

### PWA 与缓存

- 两版从根目录注册同一个 `/sw.js`，缓存统一入口、两版脚本和样式。旧预览版已注册的 `/v2/sw.js` 仍可更新。页面优先访问网络，4.5 秒超时后回落到缓存。`/h/`、`/assets/` 与 `/v2/assets/` 优先使用缓存，`/api/` 请求直连。美术沿用原根目录缓存，按内容哈希区分。
- 新部署接管后页面提示「新版本已就绪 · 刷新」，从不自动刷新（拆包过程中不提示）。
- 进入游戏 2.5 秒后在后台低优先级下载 `gi-prefetch.json` 列出的界面美术和已收藏卡图（不解码，两路并发，拆包时暂停，每次会话 40 MB 上限，省流量模式不下载）。
- 存档不在 service worker 缓存里，始终在 IndexedDB / localStorage。iOS 主屏幕 App 与 Safari 的存储互相独立，帮助页提示先在 Safari 写出记忆卡再到主屏幕版读取。

## 两个版本与浏览器存档

- 第一版在 `/` 运行，读写原来的 IndexedDB `greed-island-browser`、scope `local` 和镜像 `greed-island:mirror:v1:local`，记忆卡区块在 `greed-island-memory-card`，公告已读状态在 `gi:v1:announcements:seen`。Book! 版只读第一版存档（加入补给用），自己写 scope `local:v2`、区块库 `greed-island-memory-card-v2`、所有本机键带 `:v2:`。两边共用数据库，**不得升级 `DB_VERSION`**，否则第一版无法打开。
- 入口先读取两版存档，再根据 `gi:edition:current` 继续上次选择。首次访问优先延续第一版，只有两版都确认无档时才默认新建 Book! 版。读取异常或上次选择的存档丢失时暂停新建，允许重读或选择可验证的存档。
- Book! 版配置键为 `greed-island:game-config:v2`，第一版仍用 `…:v1`，由构建脚本固定为本机模式。
- `local:v2` 的每一行带 HMAC 封印（`{ scope, v: 2, revision, data, sig }`）。被改动的副本拒绝读取，自动改读完好的副本；所有副本都读不出或被改动时，启动停在「记忆卡」提示，不会新建空白存档覆盖旧进度。
- 没有 Book! 进度的经典版玩家会收到邀请。只有玩家明确关闭或选择继续经典版，才按当前档案记录决定。旧预览页创建的单一空白游客档也可直接加入并保留原档案 ID。启程礼只按当前第一版存档计算，至少收录 1 种非 GM 卡才可领取。基础 80 金币，另计图鉴稀有度、全幅异画、重复卡（最多 160）及余额的 20%（最多 100），合计 100–1,200 金币。详见 `src/domain/legacy-valuation.ts`。首次加入 Book! 时重新核对金额，礼金和领取记录一起保存，原档不扣币、不搬卡。
- 取出卡包仅展示未拆封包装，关闭或刷新不扣费。横向撕开或按下明示价格的撕开按钮后，才校验档案、成交价和赠包券，完成开包。刷新已结算的开包时直接续播，不重复收费。
- 本机开包需 IndexedDB 或已签名镜像至少一处写入成功才展示结果。中途刷新时，按请求标识在已保存的开包手札中查找记录，恢复同一包的动画。读取会话、图鉴和手札共用一次快照，普通读取不轮换备份。
- 记忆卡（游戏设置内，两版共用面板）：区块 0 由游戏在拆包后自动刷新（至多每 3 分钟一次，收藏变少时不覆盖），区块 1–3 手动存读。写出的文件经过加密与 HMAC。密钥随前端分发，只能防止随手改档，不是安全边界。
- 碎片扫描只读遍历本源全部存档副本，每个版本只列出本版本的碎片，可放进空区块后读取。
- 帮助页（`#help`）含联系方式、存档守则、保存到主屏幕说明和公告列表；公告数据在 `editions/v1/src/announcements.js` 与 `src/announcements.js`，按 `id` 记录已读。

## 补偿激活码

激活码 `GIR-XXXX-XXXX-XXXX` 在当前存档上**追加**金币，不清空进度。

- 服务器模式：`node tools/seed-recovery-codes.mjs` 生成码表与 D1 SQL，全局一次性。
- 本机模式：`node tools/build-activation-manifest.mjs --sheet=<码表.txt>` 把码表写成 `shared/data/activation-codes.json`（只含加盐迭代哈希与金额，不含明文），随前端打包。静态站无法全局核销，同一个码在每台设备上只能用一次（换设备仍可再用）。
- 明文码表不得提交或公开。

部署服务器版前须对 D1 执行 `drizzle/0005_legacy_claims.sql`。

## Node / 外部服务 CORS

服务端默认仅同源；外部前端必须配置精确 origin allowlist：

```dotenv
CORS_ORIGINS=https://cards.example,https://preview.example
COOKIE_SECURE=1
COOKIE_SAMESITE=None
```

不支持 `*`。允许的 origin 才能收到 `Access-Control-Allow-Origin`、`Access-Control-Allow-Credentials: true`；预检只允许 `GET`、`POST` 以及 `Content-Type`、`Idempotency-Key`。`SameSite=None` 必须同时使用 `Secure` 和 HTTPS。未列入 allowlist 的跨源请求返回 `403 CORS_ORIGIN_DENIED`；同源 `Origin` 始终可用。
