# Server runtime notes

Node entry: `node server/index.mjs` (or import `createApp` / `start` from
`server/index.mjs`). It listens on `HOST` (default `127.0.0.1`) and `PORT`
(default `3000`). The default paths are `data/cards.json`, `server/data.sqlite`,
and `dist/client`.

Supported Node settings are `DATABASE_PATH`, `PORT`, `HOST`, `COOKIE_SECURE=1`,
`COIN_INTERVAL_MS`, `COINS_PER_INTERVAL`, `INITIAL_COINS`, `MAX_BODY_BYTES`,
and `PASSWORD_ITERATIONS` (capped at `100000` for Worker parity). SQLite is
provided by Node 22's `node:sqlite`; `schema.sql` is also the D1 migration.

Cloudflare entry: `server/worker.mjs` with bindings `DB` (D1) and `ASSETS`
(static files). `ASSETS` should expose `/data/cards.json` and the built client;
`CARDS_JSON` may be supplied as an environment fallback. Worker settings mirror
the Node settings. Apply `schema.sql` to D1 before deployment; the Worker
intentionally does not run migrations during requests.

Shared HTTP, card, pack, coin, auth, and idempotency logic is in `shared.mjs`.
`node-db.mjs` and `d1-db.mjs` only adapt the SQLite APIs.

