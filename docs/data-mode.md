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

该命令等价于 `VITE_GAME_MODE=local vite build`，输出到 `dist/client`。部署时使用 hash 路由（例如 `/#book`），因此无需服务器端 history fallback；网站挂在根路径时使用默认 Vite `base: "/"` 即可。静态模式直接读取打包卡表及浏览器存档。

## Node / 外部服务 CORS

服务端默认仅同源；外部前端必须配置精确 origin allowlist：

```dotenv
CORS_ORIGINS=https://cards.example,https://preview.example
COOKIE_SECURE=1
COOKIE_SAMESITE=None
```

不支持 `*`。允许的 origin 才能收到 `Access-Control-Allow-Origin`、`Access-Control-Allow-Credentials: true`；预检只允许 `GET`、`POST` 以及 `Content-Type`、`Idempotency-Key`。`SameSite=None` 必须同时使用 `Secure` 和 HTTPS。未列入 allowlist 的跨源请求返回 `403 CORS_ORIGIN_DENIED`；同源 `Origin` 始终可用。
