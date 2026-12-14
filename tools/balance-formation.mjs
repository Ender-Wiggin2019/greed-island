// Same collection, clock and level for every formation. Exercise the real
// save-deck and claim routes, including normalization between interactions.
import assert from "node:assert/strict";
import { createLocalGameApi } from "../src/storage/local-game-api.js";
import { createMemorySnapshotStore } from "../src/storage/index.js";
import { PACK_LADDER_IDS, packPool, findLadderPack } from "../src/pack-ladder.js";
import { CARD_CATALOG } from "../src/domain/cards-catalog.ts";
import { MAIN_STORY_EVENTS } from "../src/domain/event-engine.ts";
import { mulberry32 } from "./benchmark-sim.mjs";

const decks = {
  solo: ["022"],
  trio: ["048", "022", "049"],
  forward: ["048", "001", "022", "049"],
  reverse: ["049", "022", "001", "048"],
};
const ids = [...new Set([...Object.values(decks).flat(), "013", "025",
  ...packPool(CARD_CATALOG, findLadderPack("relic")).map(c => c.id)])].slice(0, 60);
const start = Date.UTC(2026, 11, 14, 17);
const post = body => ({ method: "POST", body });

async function measure(deck, xp) {
  const bookState = {
    schemaVersion: 6, growthVersion: 2, bookVersion: 2, rulesVersion: 4, deck: [],
    unlockedPacks: [...PACK_LADDER_IDS], tutorial: { step: "done" },
    cardExp: Object.fromEntries(deck.map(id => [id, xp])),
    stats: { eventsDone: 45, widgetActions: 50, widgetCoinsTotal: 1000 },
    eventGauge: { max: 220, completedMainStoryIds: MAIN_STORY_EVENTS.map(s => s.id) },
  };
  const profile = {
    id: "review", kind: "guest", coins: 0, luck: 0, coinAccrualAt: start,
    starterClaimed: true, starterWelcomeGranted: true, bookState,
    collection: Object.fromEntries(ids.map(id => [id + "|normal", deck.includes(id) ? xp + 1 : 1])),
    openings: [], idempotency: {}, createdAt: start, updatedAt: start,
  };
  const store = createMemorySnapshotStore({
    version: 2, activeProfileId: "review", revision: 1, profiles: { review: profile },
  });
  let minute = 0;
  const api = createLocalGameApi({ store, now: () => start + minute * 60000, random: mulberry32(11) });
  await api("book/deck", post({ deck }));
  const earnings = [0, 0];
  for (minute = 5; minute <= 120; minute += 5) {
    const claim = await api("widgets/interact", post({ cardId: "022", action: "primary" }));
    earnings[minute <= 60 ? 0 : 1] += claim.coinDelta;
  }
  assert.equal((await api("auth/me")).coins, earnings[0] + earnings[1]);
  return { hour1: earnings[0], hour2: earnings[1] };
}

export async function measureFormations() {
  const results = {};
  for (const [name, deck] of Object.entries(decks)) {
    results[name] = { deck, lv1: await measure(deck, 0), lv3: await measure(deck, 3), lv5: await measure(deck, 18) };
  }
  return results;
}
