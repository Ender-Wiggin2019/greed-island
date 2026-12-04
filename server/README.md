# Server runtime notes

Node entry: `node server/index.mjs` (or import `createApp` / `start` from
`server/index.mjs`). It listens on `HOST` (default `127.0.0.1`) and `PORT`
(default `3000`). The default paths are `data/cards.json`, `server/data.sqlite`,
and `dist/client`.

Supported Node settings are `DATABASE_PATH`, `PORT`, `HOST`, `COOKIE_SECURE=1`,
`POCKET_INTERVAL_MS`, `POCKET_COINS_PER_CHARGE`, `POCKET_MAX_CHARGES`, `MAX_BODY_BYTES`,
and `PASSWORD_ITERATIONS` (capped at `100000` for Worker parity). SQLite is
provided by Node 22's `node:sqlite`. The pocket defaults are 300000 ms,
10 coins, and 3 charges. A new wallet receives its first 100 coins through
the free A-22 starter event.

Cloudflare runs `server/worker.mjs` with `DB` for D1 and `ASSETS` for the
built client. The Worker bundles `data/cards.json` and serves the catalog
through `/api/cards`. Sites applies the migrations in `drizzle/` in order.
For a standalone D1 deployment, apply the same migrations before serving requests.

Shared HTTP, card, pack, coin, auth, and idempotency logic is in `shared.mjs`.
`node-db.mjs` and `d1-db.mjs` only adapt the SQLite APIs.

