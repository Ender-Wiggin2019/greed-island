import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  GM,
  canEnterLadder,
  folios,
  heistComplete,
  normalize,
  pageCount,
  milestones,
  prizes,
  mergeProfiles,
  loadProfile,
  PROGRESS,
  unlocked,
} from "../experiments/nen-arena/progress.js";
import { mergedInvites, unseen } from "../experiments/nen-arena/catchup.js";
import { RECORDS, bossMedals, flawless, recordOuting } from "../experiments/nen-arena/achievements.js";
import { ALBUM_RIVALS, GUIDES, LADDER, LESSONS, RAZOR, RIVALS } from "../experiments/nen-arena/roster.js";
import { LOOT_IDS, POCKETS, drawPocket, lootRank } from "../experiments/nen-arena/spoils.js";
import { randomFor } from "../experiments/nen-arena/engine.js";
import { PACK_LADDER, RESERVED_EVENT_CARD_IDS, packPool } from "../src/pack-ladder.js";

const CARDS = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const rankOrder = ["A", "S", "SS"];
const regularIds = new Set(CARDS.filter((card) => card.type !== "gm").map((card) => card.id));

test("host progress independently backfills veteran invitations without wins or a boss spoiler", () => {
  const aliases = [
    "arrogant_riverbank_collector",
    "wandering_hunter",
    "bounty_hunter",
    "gang_boss",
    "unknown-opponent",
  ];
  const host = (uniqueOwned, completedMainStoryIds = []) =>
    normalize({
      islandProgress: {
        bookState: {
          eventGauge: { completedMainStoryIds },
          knownOpponents: aliases,
        },
        facts: { uniqueOwned },
      },
    });

  const beforeThreshold = host(23);
  const veteran = host(24);
  const storyVeteran = host(0, ["story_07_rare_auction"]);

  assert.deepEqual(beforeThreshold.invites, ["basics", "sight", "range"]);
  assert.deepEqual(
    veteran.invites,
    GUIDES.map((place) => place.id),
  );
  assert.deepEqual(
    storyVeteran.invites,
    GUIDES.map((place) => place.id),
  );
  assert.deepEqual(veteran.known, ["collector", "wanderer", "bounty", "boss"]);
  assert.deepEqual(veteran.done, []);
  assert.deepEqual(veteran.wins, []);
  assert.equal(veteran.done.includes("razor"), false);
  assert.equal(veteran.wins.includes("razor"), false);
  assert.deepEqual(prizes(veteran), []);
});

test("journey encounters gate the ladder while Chrollo remains an event-only medal", () => {
  const lessons = LESSONS.map((stage) => stage.id);
  const beforeMeetings = normalize({ journey: true, done: lessons, known: ["collector"] });
  assert.equal(canEnterLadder(beforeMeetings), false);
  assert.equal(unlocked(beforeMeetings).some((stage) => stage.id === "chrollo"), false);

  const met = normalize({ journey: true, done: lessons, known: [...LADDER, "chrollo"] });
  assert.equal(canEnterLadder(met), true);
  assert.ok(unlocked(met).some((stage) => stage.id === "chrollo"));
  assert.deepEqual(bossMedals(met).map((medal) => medal.id), ["hisoka", "chrollo", "genthru"]);

  const earned = normalize({ journey: true, done: lessons, known: [...LADDER, "chrollo"], wins: ["hisoka"] });
  assert.equal(bossMedals(earned).find((medal) => medal.id === "hisoka")?.earned, true);
  assert.equal(bossMedals(earned).find((medal) => medal.id === "chrollo")?.earned, false);
  assert.equal(new Set(bossMedals(earned).map((medal) => medal.label)).size, bossMedals(earned).length);
  assert.equal(ALBUM_RIVALS.some((stage) => stage.id === "chrollo"), false);
});

test("dismissed invitations and cross-tab unions are deduplicated and idempotent", () => {
  const first = {
    known: ["collector"],
    invites: ["basics", "sight"],
    read: ["basics"],
  };
  const second = {
    known: ["collector", "boss"],
    invites: ["sight", "range"],
    read: ["sight", "range"],
  };
  const merged = mergedInvites(first, second);

  assert.deepEqual(merged, {
    known: ["collector", "boss"],
    invites: ["basics", "sight", "range"],
    read: ["basics", "sight", "range"],
  });
  assert.deepEqual(unseen(first), ["sight"]);
  assert.deepEqual(unseen(merged), []);
  assert.deepEqual(mergedInvites(merged, {}), merged);
  assert.deepEqual(mergedInvites({}, merged), merged);
  assert.deepEqual(mergedInvites(merged, merged), merged);
});

test("a defeat keeps lost loot pending until a successful retry returns it", () => {
  const stage = RIVALS[0];
  const initial = { finds: [], clean: [], rematches: {} };
  const failed = recordOuting(initial, {
    mode: "spar",
    stage,
    won: false,
    done: true,
    damage: 0,
    history: [{ lost: "003" }, { lost: "-003" }, { lost: null }],
  });

  assert.deepEqual(failed.finds, []);
  assert.deepEqual(failed.rematches[stage.id], {
    n: 1,
    pending: true,
    cards: ["003"],
  });

  const retried = recordOuting(failed, {
    mode: "spar",
    stage,
    won: true,
    done: true,
    damage: 0,
    loot: ["009"],
    history: [],
  });
  assert.deepEqual(retried.finds, ["009", "003"]);
  assert.deepEqual(retried.rematches[stage.id], {
    n: 2,
    pending: false,
    cards: [],
  });

  const noClaim = normalize({
    done: ["basics", "arena"],
    wins: [stage.id],
    finds: ["003", "003", GM.champion, GM.final],
  });
  assert.deepEqual(noClaim.finds, ["003"]);
  assert.deepEqual(prizes(noClaim), [GM.champion]);
  assert.deepEqual(milestones(noClaim), [GM.champion]);
  assert.equal(heistComplete(noClaim), false);
  assert.equal(new Set(prizes(noClaim)).size, prizes(noClaim).length);
});

test("new profiles keep GM theft separate from legacy milestones and reject invalid claims", () => {
  const fresh = normalize({ done: ["basics", "arena", "razor"], gmStolen: [GM.final, GM.final, "not-a-gm"] });
  assert.deepEqual(fresh.gmStolen, [GM.final]);
  assert.deepEqual(prizes(fresh), [GM.final]);
  assert.deepEqual(milestones(fresh), [GM.champion, GM.final]);
  assert.equal(heistComplete(fresh), false);

  const legacy = normalize({ done: ["basics", "arena"] });
  assert.deepEqual(legacy.gmStolen, []);
  assert.deepEqual(prizes(legacy), [GM.champion]);
  assert.equal(heistComplete(legacy), false);
});

test("all flawless records are unique and require a settled zero-damage outing", () => {
  assert.equal(RECORDS.length, 18);
  assert.equal(new Set(RECORDS).size, RECORDS.length);
  assert.ok(RECORDS.includes("chrollo"));

  const lessonOutings = LESSONS.map((stage) => ({
    mode: "lesson",
    stage,
    won: true,
    done: true,
    damage: 0,
    history: [{ id: "1003", attack: false, absorbed: true }],
  }));
  const sparOutings = RIVALS.map((stage) => ({
    mode: "spar",
    stage,
    won: true,
    done: true,
    damage: 0,
  }));
  const tournament = {
    mode: "ladder",
    stage: RIVALS[0],
    won: true,
    done: true,
    damage: 0,
  };
  const boss = {
    mode: "boss",
    stage: RAZOR,
    won: true,
    done: true,
    damage: 0,
  };

  let profile = { clean: [] };
  for (const outing of [...lessonOutings, ...sparOutings, tournament, boss]) {
    profile = recordOuting(profile, outing);
  }
  profile = recordOuting(profile, tournament);
  profile = recordOuting(profile, boss);

  assert.equal(profile.clean.length, RECORDS.length);
  assert.deepEqual(new Set(profile.clean), new Set(RECORDS));
  assert.equal(flawless(profile), true);

  for (const incomplete of [
    { won: false, done: true, damage: 0 },
    { won: true, done: false, damage: 0 },
    { won: true, done: true, damage: 1 },
  ]) {
    assert.deepEqual(recordOuting({ clean: [] }, { mode: "lesson", stage: LESSONS[0], ...incomplete }).clean, []);
  }
});

test("folios exclude dark GM cards and page counts deduplicate fetched cards", () => {
  const pages = folios(CARDS);
  const pageCards = pages.flatMap((page) => page.cards);
  const gmIds = new Set(CARDS.filter((card) => card.type === "gm").map((card) => card.id));

  assert.ok(gmIds.size > 0);
  assert.equal(
    pageCards.some((card) => gmIds.has(card.id)),
    false,
  );
  assert.ok(pageCards.every((card) => regularIds.has(card.id)));
  assert.equal(pageCount({ finds: ["003", "003", "005"] }, []), 2);
});

test("each real pocket band has its boosted rank mix and never repeats a card", () => {
  assert.equal(RESERVED_EVENT_CARD_IDS.has("017"), true);
  assert.deepEqual(
    LOOT_IDS.filter((id) => RESERVED_EVENT_CARD_IDS.has(id)),
    [],
  );
  assert.ok(LOOT_IDS.every((id) => CARDS.some((c) => c.id === id && c.type === "slot")));
  assert.ok(!LOOT_IDS.includes("083"));
  assert.deepEqual(LOOT_IDS.filter((id) => lootRank(id) === "SS").sort(), ["001", "081"]);

  for (const [band, ranks] of POCKETS.entries()) {
    const expected = ranks.slice().sort((a, b) => rankOrder.indexOf(a) - rankOrder.indexOf(b));
    for (let seed = 0; seed < 100; seed += 1) {
      const hand = drawPocket(band, randomFor(seed));
      assert.equal(hand.length, ranks.length);
      assert.equal(new Set(hand).size, hand.length, `band ${band} repeated a card`);
      assert.ok(hand.every((id) => LOOT_IDS.includes(id)));
      assert.deepEqual(
        hand.map(lootRank).sort((a, b) => rankOrder.indexOf(a) - rankOrder.indexOf(b)),
        expected,
      );
    }
  }
});

test("the pack ladder excludes every reserved event card from regular pools", () => {
  const pooled = PACK_LADDER.flatMap((pack) => packPool(CARDS, pack));
  assert.ok(pooled.length > 0);
  assert.ok(pooled.every((card) => !RESERVED_EVENT_CARD_IDS.has(card.id)));
  assert.ok(pooled.every((card) => card.type !== "gm"));
  for (const id of RESERVED_EVENT_CARD_IDS) {
    assert.equal(
      pooled.some((card) => card.id === id),
      false,
      id,
    );
  }
});

test("only real catalogue entries count, including cards previously traded away", () => {
  const oldBook = CARDS.filter((c) => c.type === "slot")
    .slice(0, 24)
    .map((c) => c.id);
  const contaminated = [...oldBook.slice(0, -1), ...oldBook.slice(0, -1), "1007", "-000", "not-a-card"];
  const first = normalize({ islandProgress: { bookState: { catalogUnlocked: contaminated } } });
  assert.deepEqual(first.invites, ["basics", "sight", "range"]);
  const snapshot = {
    bookState: { catalogUnlocked: contaminated },
    facts: { uniqueOwned: 2, ownedCardIds: new Set([oldBook.at(-1), "1003"]) },
  };
  assert.deepEqual(
    normalize({ islandProgress: snapshot }).invites,
    GUIDES.map((g) => g.id),
  );
  assert.equal(contaminated.at(-1), "not-a-card");
});

test("legacy blanket map access is insufficient without progress or match evidence", () => {
  const unlockedSites = ["antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "limeiro_quiz"];
  const legacy = { unlocked: true, gateVersion: 0, unlockedSites };
  const load = (map) =>
    normalize({ islandProgress: { bookState: { islandMap: map }, facts: { unlockedMapSiteIds: unlockedSites } } });
  assert.equal(load(legacy).invites, undefined);
  assert.deepEqual(
    load({ ...legacy, rps: { championships: 1 } }).invites,
    GUIDES.map((g) => g.id),
  );
  assert.deepEqual(
    load({ ...legacy, minigames: { soufrabi_dodgeball: { plays: 2 } } }).invites,
    GUIDES.map((g) => g.id),
  );
  assert.deepEqual(
    load({ ...legacy, gateVersion: 2 }).invites,
    GUIDES.map((g) => g.id),
  );
  assert.equal(legacy.gateVersion, 0);
  assert.equal(legacy.unlockedSites.length, 4);
});

test("separate losses merge and a stale tab cannot revive a settled debt", () => {
  const ledger = (cards, n = 1, pending = true) =>
    normalize({ done: ["basics"], rematches: { rookie: { n, pending, cards } } });
  const a = ledger(["009", "081"]),
    b = ledger(["001", "009"]);
  const both = mergeProfiles(a, b);
  assert.deepEqual(both.rematches.rookie.cards, ["001", "081", "009"]);
  assert.deepEqual(mergeProfiles(b, a), both);
  const reclaimed = normalize(
    recordOuting(both, { mode: "spar", stage: RIVALS[0], done: true, won: true, damage: 1 }),
  );
  assert.deepEqual(reclaimed.finds, both.rematches.rookie.cards);
  assert.equal(reclaimed.rematches.rookie.pending, false);
  assert.deepEqual(mergeProfiles(reclaimed, a), reclaimed);
  assert.deepEqual(mergeProfiles(a, reclaimed), reclaimed);
  assert.equal(mergeProfiles(reclaimed, ledger(["051"], 3)).rematches.rookie.pending, true);
});
test("a broken v2 save preserves a readable v1 champion and a valid v2 takes priority", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let current = "{";
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (key) => (key === PROGRESS ? current : '["arena"]') },
    });
    const prior = loadProfile(true);
    assert.deepEqual(prizes(prior), [GM.champion]);
    assert.deepEqual(prior.invites, ["basics", "sight", "range"]);
    assert.equal(prior.clean, undefined);
    assert.deepEqual(loadProfile(false), normalize());
    current = JSON.stringify({ done: ["sight"], firstDigit: 0 });
    assert.deepEqual(loadProfile(true), normalize({ done: ["sight"], firstDigit: 0 }));
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});
