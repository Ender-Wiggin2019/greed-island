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
  "coins": 0,
  "starterClaimed": false,
  "pocket": { "unlocked": false, "charges": 0, "claimableCoins": 0 }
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
cookie. An authenticated response includes the spendable wallet balance in
`coins`, the starter milestone in `starterClaimed`, and the unclaimed A-22
funds in `pocket.claimableCoins`. The pocket clock uses the response's
`serverTime`. The legacy `coinRate.amount` is zero.

## A-22 and the wallet

`POST /api/starter/open` gives the player card 022 in a free opening. New
players start with an empty wallet. The first starter opening awards 100 coins
immediately. The response includes `welcomeReward`, `coins`, `pocket`, and the
opening ID. Replaying the opening returns the recorded reward amount and the
current balance. Accounts from the earlier economy keep their balance and
have a welcome reward of zero because they already received their starting
funds. The opening history records the event.

`POST /api/pocket/claim` transfers the accumulated pocket charges to the
wallet. Each full five-minute interval earns 10 coins, up to three charges.
The first interval starts on receipt of the free starter. Normal and full-art
copies share that clock. The response includes `claimed`, `earnedCoins`,
`coins`, and the updated `pocket`. A locked pocket returns HTTP 409 with
`POCKET_LOCKED`. Reading a session or buying a pack only uses the existing
wallet balance.

## Cards and packs

`GET /api/cards` (alias: `/api/cards/catalog`)

Returns `{ "cards": [...], "count": n }`, loading the server-owned
`../data/cards.json` records. This catalogue includes `type: "gm"` cards for
the read-only public catalogue; GM cards are never eligible for any public pack, including
the all-card adventure pack.

`GET /api/packs`

Returns the server-owned configuration in default UI order. The main `relic`
(`指定口袋包`) pack is the one-card basic pack at 10 coins. The `adventure` and
`spell` packs remain three cards at their existing prices, and `rare` remains a
one-card pack whose pool is restricted to non-GM `slot` cards with known
`SS`, `S`, or `A` ranks. `ranks` is included so the UI can display the
authoritative pool instead of maintaining a second eligibility rule. Existing
opening history and idempotency replays retain the price and card count recorded
when those purchases were made.

```json
{
  "defaultOrder": ["relic", "adventure", "rare", "spell"],
  "packs": [
    { "id": "relic", "name": "指定口袋包", "cost": 10, "cardsPerPack": 1, "filter": "slot", "altChance": 0.04 },
    { "id": "adventure", "name": "全卡综合冒险包", "cost": 40, "cardsPerPack": 3, "filter": "all", "altChance": 0.04 },
    { "id": "rare", "name": "稀有典藏包", "cost": 65, "cardsPerPack": 1, "filter": "rare", "cardType": "slot", "ranks": ["SS", "S", "A"], "altChance": 0.04 },
    { "id": "spell", "name": "咒语包", "cost": 20, "cardsPerPack": 3, "filter": "spell", "altChance": 0.04 }
  ]
}
```

`POST /api/packs/:packId/open`

Requires authentication. The server owns both the card count and the price;
the client cannot choose either. The current `relic` basic pack contains one
card; `adventure` and `spell` contain three cards; `rare` contains exactly one
eligible card. A replay of an older opening returns its recorded price and card
count. Supply `Idempotency-Key` (preferred) or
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

### First Accompany card guide

The first real acquisition of card `1039` (`同行`) from a pack or an adventure
reward sets the persistent `adventure.accompanyGuidePending` flag. The flag is
also present in `session.adventure`; previews never set it. `catalogUnlocked`
is the permanent first-acquisition register, so duplicate draws, cards that
were spent and later obtained again, and old saves that already recorded `1039`
do not reopen the guide.

Dismiss the pending guide through the existing adventure acknowledgement route:

```json
POST /api/adventure/ack
{ "kind": "accompany-guide", "expectedUserId": "<current user id>" }
```

The normal `expectedUserId` session guard applies. A successful acknowledgement
atomically clears the persistent pending flag with the action (the field is
omitted when no guide is pending).

`GET /api/collection` (alias: `/api/cards/collection`)

Returns `{ "cards": [{ "card": <catalog card>, "variant": "normal|alt", "copies": n }], "count": n }`.

`GET /api/history` (alias: `/api/openings`)

Returns `{ "openings": [...] }`, newest first. Each opening includes its pack
metadata (including the recorded `cost` and `cardsPerPack`), drawn cards, cost,
and `createdAt`. Starter entries also report `welcomeReward`.

## Island map challenges

Journey encounters discover individual venues once. Both
`/api/map/explore` accepts a `siteId` listed in `adventure.mapIntroductions`.
It opens one pending introduction for the dice table or exchange shop and
leaves the travel gauge intact. Finish it with `/api/event/choose`.
The server derives available introductions from the current map and chapter
progress, and rejects a second visit after discovery.

`/api/arena/accept` accepts an optional `bountyId` from
`adventure.activeBounties` alongside the matching `npcId`. The board is
available after both the arena and shop have opened. A first formal win
grants the card in the duel outcome. An escape leaves the contract open.

`/api/book/deck` accepts `activatePreset: false` to edit a named inactive
preset without replacing the active deck or resetting its timers. Omitting
the flag preserves the original save-and-activate behavior.

`/api/map/minigame-start` and `/api/map/minigame-play` take `siteId`.
The Antokiba aliases `/api/map/rps-start` and `/api/map/rps-play` share the
same saved match. Play requires an active match. Starting an active match
resumes it for free.

Each venue has its own ten-minute wait from the match's `finishedAt` timestamp
after a win or a loss. Before `freeAt`, an ordinary start returns HTTP 409
with `MAP_COOLDOWN`. To pay for an immediate rematch, send `retryFinishedAt`
(the finished match's timestamp in milliseconds), `expectedCost` and
`expectedUserId` with the start request. Antokiba costs 50 coins, Soufrabi
and Limeiro cost 60 each, and Dorias costs 80. A mismatched match or price
returns `MAP_RETRY_STALE`. Once the wait expires, the same match can be
retried for free. Neither a draw nor a shielded roll ends a match.

## Duel preset selection

`POST /api/battle/preset` selects a dedicated Book! preset (`preset_1`,
`preset_2`, or `preset_3`) for hunter duels without changing
`session.bookState.activePresetId` or `session.bookState.deck`. When called
during a non-tutorial duel before Turn 1's first action, it immediately
refreshes Turn-1 opening armory mods and returns the updated `battle` view;
after the duel ends, the player's normal active Book! page and timers remain
untouched. Once Turn 1 action begins, switching returns HTTP 409 with
`DUEL_PRESET_LOCKED`.

## Rhythm duels

New Book! encounters use the Nen rhythm stage through
`POST /api/battle/action`. An active spell encounter may start `nen-v2`
before the practice arena unlocks. This does not unlock training or invitations.
Each rhythm request must supply the current `battleId` and integer `turn`.
Already-played legacy hands and old scripted tutorials keep their original actions.

| Kind | Additional request data | Accepted transition |
| --- | --- | --- |
| `rhythm_start` | `rule: "nen-v2"` for new Book! duels. Omit for the legacy judge. | Lock the chosen duel preset and its effects, create the chart seed and enter `play` on turn 1. |
| `rhythm_score` | `taps` containing one row per tell for `nen-v2`, or the legacy array of `{at, key}` in quarter notes | Replay the chart, checking input order, time windows and minimum elapsed time. Save the resulting `attack` or `guard` phase. |
| `rhythm_use` | One `spellId` from the current choices, optionally with an integer `targetPouchIndex` for an eligible spell, or a single `choice` of `strike` on attack or `endure` on guard | Resolve one action, then enter `play` on the next turn or settle the duel. |

`battle.rhythm` includes `phase`, `seed`, `damage`, `score`, `history`,
`threat`, `protection` and the allowed spell IDs in `choices`. The new rule
also exposes the locked gear, armor use, aura, sneak state, and the next
rally's `reserve` and `capacity`. `score.guardLoss` counts guard points,
while `misses` counts missed tells. `score.reserve` is measured before the
between-rally recovery. `guardLeft`, `capacity`, and `waste` are also replayed.
Every attack has power 1 or 2. A single Ten guards one point. Ken guards
both points and costs two aura. Guarding a heavy hit returns one aura.
On a light hit a timely optional Ren after Ten spends the extra point
without adding a second hit or an equipment trigger. Each new
tell has a row of up to three `[key, delayMs]` pairs. Keys are `ten`,
`zetsu`, `ren`, and `hatsu`. The first delay starts when the move appears
and later delays start at the previous press. An empty row is a timeout.
Existing legacy battles retain their original controls and deadlines. Client-provided hit
counts, success flags and inventory changes carry no authority. Local play,
Node and the Worker share the same action rules.

A valid response contains the updated `battle` or an ended result with
`battle` set to null and `outcome.rhythm` containing `history`, `damage`
and `kept`. Two unblocked attacks forfeit this encounter's spoils.
A duel lasts at most three exchanges. Clearing the card pouch early wins.
In `nen-v2`, passing all three phrases also wins, including against a
four-card pouch. With loot at stake, using 1039 between phrases escapes
with the loot without earning a victory or a bounty.
HTTP 409 rejects repeated, early or incompatible actions. Retrieve the
current session after a lost response before retrying. An already committed
card cannot be spent again for that turn.

## Book! v2 training

These routes use the existing authenticated adventure transaction and
`expectedUserId` guard. Training never consumes the real hand. The session
exposes `adventure.nenArena` for the map and `bookState.nenArena` for recovery.

| POST route | Body | Result |
| --- | --- | --- |
| `/api/arena/settings` | An unlocked `gear` ID or null, or `read: true` | Save equipment for future outings or acknowledge the current invitations. |
| `/api/arena/start` | `stageId` | Validate access, freeze gear and create a seeded match, replacing the previous training outing. Bisky's 3 lessons and special encounters (`arena`, `razor`, `hisoka`, `chrollo`) remain open once unlocked; regular rivals with real Book! duels require owning `S03` (`ARENA_DREAM_LOCKED` otherwise). |
| `/api/arena/turn` | `matchId`, one-based `turn`, `taps`, `card`, zero-based `target`, optional cosmetic `firstDigit` | Replay the recorded segments, validate the new inputs and spend a single borrowed card or take the hit. |

Each action returns the normalized profile and match. Repeating an identical
last turn returns the saved result. A conflicting submission is rejected.
Training loot belongs to the separate training album. Verified GM rewards
are deduplicated in `gmUnlocked` without adding inventory copies.

Razor has one rally with a mandatory final Hatsu. A successful rally only
accepts `card: "1007"` with the default `target: 0`. The server derives a
three-card hand and random slot from the match seed and frozen theft
progress. `profile.gmStolen` records distinct confirmed GM thefts, and
`gmRepeats` caps consecutive duplicates at two, after which a missing
card is guaranteed on the next win. `legacyGm` preserves previously
earned milestone cards without granting the theft achievement.
Unfinished legacy court matches restart at the new rally. Other matches
retain the old guard rule for accepted rows via `legacySteps`. Client
claims about guard, reserves, items, and unlocks are ignored.

## Antokiba Trade Shop

Antokiba Trade Shop is unlocked once by its early-game journey encounter
(`antokiba_trade_invite`, unlocked at 12 unique collectible cards or on
entering later packs), after which the site stays permanently open on the
island map and the introduction event retires. The following POST routes return
the usual adventure response including the updated
`session.bookState.tradeShop`. S-series items live in its `stock` and never
count as catalog cards.

- `/api/trade/visit` creates three offers on the first visit after 00:00 UTC+8.
  Revisiting keeps the same card IDs, editions, prices and sold flags.
- `/api/trade/buy` takes `expectedCost` and either `cardId` plus `variant` or
  `itemId` (`S01`, `S02`, or `S03`). Only the stored quote can be charged.
  Each item is purchased directly and permanently. S01 costs 1,680 coins.
  S02 costs 680 coins and immediately unlocks the ten-draw pack for purchase.
  S03 (`幻梦演武镜`) costs 220 coins and unlocks penalty-free dream sparring
  against all met regular rivals in the Battle Arena.
- `/api/trade/use` takes `itemId: "S01"` to equip or unequip fast-forward.

Send the current `day`, `revision` and `expectedUserId` with each buy or use.
A stale quote returns HTTP 409 with `TRADE_STALE`. Refresh before retrying.
After unlocking S02, `/api/packs/trade_ten/open` follows the paid opening
protocol with the normal idempotency key. The base price is 200 coins
per pack (20 times the basic pack price). Each pack draws ten cards across the regular specified, item and
spell pools and counts once toward paid-pack milestones. The pass remains valid.

## Error shape

Errors are JSON `{ "error": { "code": "...", "message": "..." } }` with
HTTP 400/401/404/409/413 as appropriate. Authentication and card endpoints do
not return password hashes or raw session tokens.

