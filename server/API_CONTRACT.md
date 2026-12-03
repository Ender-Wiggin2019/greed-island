# Greed Island server API

All JSON endpoints are same-origin under `/api`. Mutating requests send JSON with
`Content-Type: application/json`; responses are JSON. The server owns pack prices,
pack composition, coin timing, and the card catalogue. A `gi_session` HttpOnly,
SameSite=Lax cookie authenticates both guest and account sessions. In production
the cookie also has `Secure` (or set `COOKIE_SECURE=1` in development).

## Authentication

`POST /api/auth/guest`

Creates a temporary guest session, or returns the current valid session. Its browser-session cookie has no Max-Age. The server expires the session after seven days by default and reclaims expired guest saves when creating a new guest. Registered accounts retain their saves. No body.

```json
{
  "user": { "id": "...", "kind": "guest", "username": null },
  "coins": 100,
  "coinRate": { "amount": 1, "intervalMs": 60000 }
}
```

`POST /api/auth/register`

Body: `{ "username": "alice", "password": "at-least-8-chars" }`. If the
current cookie is a guest, the guest is converted in place so its coins, card
book, and opening history are inherited. Without a guest cookie, a new account
is created. The response is the same shape as `/api/auth/me`.

`POST /api/auth/login`

Body: `{ "username": "alice", "password": "...", "remember": true }`.
`identifier` may be used in place of `username`. The account session is persisted
for 30 days by default; `remember: false` makes it a browser-session cookie.

`POST /api/auth/logout`

Revokes the current session and clears `gi_session`. Returns `{ "ok": true }`.

`GET /api/auth/me` (aliases: `/api/me`, `/api/session`, `/api/state`)

Returns `{ "authenticated": false }` with HTTP 200 when there is no valid
cookie. An authenticated response includes `user`, settled `coins`, `coinRate`,
`lastCoinAt`, and `serverTime`. Both timestamps are ISO-8601 UTC strings;
`serverTime` is the server timestamp for that response.

## Cards and packs

`GET /api/cards` (alias: `/api/cards/catalog`)

Returns `{ "cards": [...], "count": n }`, loading the server-owned
`../data/cards.json` records. This catalogue includes `type: "gm"` cards for
the read-only public catalogue; GM cards are never eligible for any public pack, including
the all-card adventure pack.

`GET /api/packs`

Returns the server-owned configuration in default UI order. The historical
`spell`, `relic`, and `adventure` identifiers remain valid for saved history and
idempotency replay; their prices and five-card sizes are unchanged. `rare` is a
new one-card pack whose pool is restricted to non-GM `slot` cards with known
`SS`, `S`, or `A` ranks. `ranks` is included so the UI can display the
authoritative pool instead of maintaining a second eligibility rule.

```json
{
  "defaultOrder": ["relic", "adventure", "rare", "spell"],
  "packs": [
    { "id": "relic", "name": "指定口袋包", "cost": 30, "cardsPerPack": 5, "filter": "slot", "altChance": 0.04 },
    { "id": "adventure", "name": "全卡综合冒险包", "cost": 40, "cardsPerPack": 5, "filter": "all", "altChance": 0.04 },
    { "id": "rare", "name": "稀有典藏包", "cost": 65, "cardsPerPack": 1, "filter": "rare", "cardType": "slot", "ranks": ["SS", "S", "A"], "altChance": 0.04 },
    { "id": "spell", "name": "咒语包", "cost": 20, "cardsPerPack": 5, "filter": "spell", "altChance": 0.04 }
  ]
}
```

`POST /api/packs/:packId/open`

Requires authentication. The server owns both the card count and the price;
the client cannot choose either. Historical packs contain exactly five cards;
the `rare` pack contains exactly one eligible card. Supply `Idempotency-Key` (preferred) or
`{ "idempotencyKey": "..." }`. A missing key is accepted but receives a fresh
key and is not retry-safe. The same key is scoped to the user and returns the
original result without charging a second time.

```json
{
  "openingId": "...",
  "idempotencyKey": "checkout-123",
  "replayed": false,
  "pack": { "id": "rare", "name": "稀有典藏包", "cost": 65, "cardsPerPack": 1, "filter": "rare", "cardType": "slot", "ranks": ["SS", "S", "A"], "altChance": 0.04 },
  "cards": [{ "id": "...", "variant": "normal", "isAltArt": false }],
  "coins": 35
}
```

Each card is `variant: "normal"` or the rarer `variant: "alt"` (also exposed
as `isAltArt`). `altChance` is the per-card probability for every pack,
including `rare`; a one-card rare opening is not forced to full art. An
insufficient balance returns HTTP 409 with error code `INSUFFICIENT_COINS`; the
balance is never accepted from the client.

`GET /api/collection` (alias: `/api/cards/collection`)

Returns `{ "cards": [{ "card": <catalog card>, "variant": "normal|alt", "copies": n }], "count": n }`.

`GET /api/history` (alias: `/api/openings`)

Returns `{ "openings": [...] }`, newest first. Each opening includes its pack,
five cards, cost, and `createdAt`.

## Error shape

Errors are JSON `{ "error": { "code": "...", "message": "..." } }` with
HTTP 400/401/404/409/413 as appropriate. Authentication and card endpoints do
not return password hashes or raw session tokens.

