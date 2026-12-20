import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  EQUIPMENT,
  GM,
  PRIZES,
  allowed,
  canEnterLadder,
  collected,
  folios,
  gearFor,
  hasPage,
  heistComplete,
  locations,
  mergeProfiles,
  milestones,
  normalize,
  pageCount,
  prizes,
  settle,
  unlocked,
} from "../experiments/nen-arena/progress.js";
import { ALBUM_RIVALS, GUIDES, LADDER, LESSONS, RAZOR, RIVALS } from "../experiments/nen-arena/roster.js";

const CARDS = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const EMPTY = { done: [], seen: 0, wins: [], gear: null, gmStolen: [], gmRepeats: 0 };
const lessonIds = LESSONS.map((stage) => stage.id);
const rivalIds = ALBUM_RIVALS.map((stage) => stage.id);

test("normalizes legacy arrays and rejects malformed progress claims", () => {
  assert.deepEqual(normalize(["basics", "arena", "razor"]), {
    done: ["basics", "arena", "razor"],
    invites: ["sight", "range"],
    seen: LADDER.length,
    wins: LADDER,
    gear: null,
    gmStolen: [],
    gmRepeats: 0,
    legacyGm: [GM.champion, GM.final],
  });

  assert.deepEqual(
    normalize({
      done: ["basics", "not-a-place", null, "razor"],
      seen: "2",
      wins: ["genthru", "not-a-rival"],
      gear: "086",
    }),
    { done: ["basics"], seen: 0, wins: [], gear: null, gmStolen: [], gmRepeats: 0 },
  );
  assert.deepEqual(normalize(null), EMPTY);
  assert.deepEqual(normalize({ done: {}, wins: {}, seen: 99, gear: "not-equipment" }), {
    ...EMPTY,
    seen: LADDER.length,
  });
});

test("story gates start empty, reject direct boss claims, and open Razor only after all 166 regular cards", () => {
  const fresh = normalize();
  assert.deepEqual(unlocked(fresh), []);
  assert.equal(allowed(fresh, RIVALS[0]), false);
  assert.equal(allowed(fresh, RAZOR), false);
  assert.deepEqual(normalize({ done: ["razor"] }).done, []);

  // Winning the arena alone is not enough — all 166 regular cards (15 album pages) are required.
  const championOnly = normalize({ done: [...lessonIds, "arena"], gmStolen: [] });
  assert.equal(allowed(championOnly, RAZOR), false);
  assert.equal(locations(championOnly).some((place) => place.id === "razor"), false);

  // Completing all 15 regular album pages (= 166 regular cards) unlocks hidden boss Razor.
  const fullAlbum = normalize({ done: [...lessonIds, "arena"], wins: rivalIds, gmStolen: [] });
  assert.equal(allowed(fullAlbum, RAZOR), true);
  assert.ok(locations(fullAlbum).some((place) => place.id === "razor"));

  // In Book! v2 journey mode, Razor requires all 166 regular cards recorded in islandProgress.
  const allRegularIds = CARDS.filter((c) => c.type !== "gm").map((c) => c.id);
  const journeyPartial = normalize({
    journey: true,
    done: [...lessonIds, "arena"],
    wins: rivalIds,
    islandProgress: { bookState: { catalogUnlocked: allRegularIds.slice(0, 165) } },
  });
  assert.equal(allowed(journeyPartial, RAZOR), false);
  const journeyComplete = normalize({
    journey: true,
    done: [...lessonIds, "arena"],
    islandProgress: { bookState: { catalogUnlocked: allRegularIds } },
  });
  assert.equal(allowed(journeyComplete, RAZOR), true);

  const bossWon = settle(fullAlbum, {
    mode: "boss",
    won: true,
    done: true,
    stage: RAZOR,
    history: [
      { id: "1007", attack: true, gained: null },
      { id: "1007", attack: true, gained: GM.final },
    ],
  });
  assert.deepEqual(bossWon.done, [...lessonIds, "arena", "razor"]);
  assert.deepEqual(bossWon.gmStolen, [GM.final]);
  assert.deepEqual(prizes(bossWon), [GM.final]);
  assert.equal(milestones(bossWon).includes(GM.final), true);
});

test("hosted ladder access requires all three encounter discoveries", () => {
  const beforeMeetings = normalize({ done: lessonIds, journey: true, known: ["collector"] });
  assert.equal(canEnterLadder(beforeMeetings), false);
  assert.equal(allowed(beforeMeetings, RIVALS.find((stage) => stage.id === "hisoka")), false);

  const afterMeetings = normalize({ done: lessonIds, journey: true, known: LADDER });
  assert.equal(canEnterLadder(afterMeetings), true);
  assert.equal(allowed(afterMeetings, RIVALS.find((stage) => stage.id === "hisoka")), true);
});

test("spar victories never award the arena crown", () => {
  let profile = normalize({ done: lessonIds, seen: LADDER.length, gmStolen: [] });
  for (const stage of RIVALS) {
    profile = settle(profile, { mode: "spar", won: true, stage });
  }

  assert.deepEqual(profile.done, lessonIds);
  assert.deepEqual(profile.wins, RIVALS.map((stage) => stage.id));
  assert.equal(profile.done.includes("arena"), false);
  assert.deepEqual(prizes(profile), []);
  assert.equal(milestones(profile).includes(GM.champion), false);
  assert.equal(milestones(profile).includes(GM.apprentice), true);
  assert.equal(milestones(profile).includes(GM.master), true);
});

test("a ladder loss retains completed challengers and does not crown the player", () => {
  const afterLoss = settle(normalize(), {
    mode: "ladder",
    won: false,
    wins: 2,
    stage: RIVALS[2],
  });
  assert.equal(afterLoss.seen, 3);
  assert.deepEqual(afterLoss.wins, LADDER.slice(0, 2));
  assert.equal(afterLoss.done.includes("arena"), false);
  assert.deepEqual(prizes(afterLoss), []);
  assert.ok(unlocked(afterLoss).some((stage) => stage.id === LADDER[2]));

  const champion = settle(afterLoss, { mode: "ladder", won: true, wins: 3, stage: RIVALS[2] });
  assert.equal(champion.done.includes("arena"), true);
  assert.deepEqual(champion.wins, LADDER);
});

test("gear is derived from completed lessons and invalid gear is discarded", () => {
  assert.deepEqual(
    gearFor(normalize()).map((item) => item.id),
    [],
  );
  assert.deepEqual(
    gearFor(normalize({ done: ["basics"] })).map((item) => item.id),
    ["085", "090"],
  );
  assert.deepEqual(
    gearFor(normalize({ done: ["basics", "sight"] })).map((item) => item.id),
    ["084", "085", "090", "086", "094"],
  );
  assert.deepEqual(
    gearFor(normalize({ done: [...lessonIds] })).map((item) => item.id),
    EQUIPMENT.map((item) => item.id),
  );

  assert.equal(normalize({ done: ["basics"], gear: "086" }).gear, null);
  assert.equal(normalize({ done: ["basics"], gear: "085" }).gear, "085");
  assert.equal(normalize({ done: lessonIds, gear: "999" }).gear, null);
});

test("folios partition the canonical 166 regular cards into 15 pages", () => {
  const pages = folios(CARDS);
  const regular = CARDS.filter((card) => card.type !== "gm");
  const pageCards = pages.flatMap((page) => page.cards);

  assert.equal(regular.length, 166);
  assert.equal(pages.length, 15);
  assert.deepEqual(
    pages.map((page) => page.cards.length),
    [9, 9, 8, ...Array(10).fill(10), 20, 20],
  );
  assert.equal(pageCards.length, 166);
  assert.equal(new Set(pageCards.map((card) => card.id)).size, 166);
  assert.deepEqual(pageCards.map((card) => card.id).sort(), regular.map((card) => card.id).sort());
  assert.equal(
    pageCards.some((card) => card.type === "gm"),
    false,
  );
  assert.deepEqual(
    pages.map((page) => page.id),
    [...lessonIds, ...rivalIds],
  );
  assert.equal(RIVALS.length, 13);
  assert.equal(ALBUM_RIVALS.length, 12);
  assert.equal(pages.some((page) => page.id === "chrollo"), false);
});

test("all folios and all four legacy prizes complete in either input order and remain idempotent", () => {
  const pages = folios(CARDS);
  const forward = normalize({
    done: [...lessonIds, "arena", "razor"],
    seen: LADDER.length,
    wins: rivalIds,
  });
  const reverse = normalize({
    done: ["razor", "arena", ...lessonIds.slice().reverse()],
    seen: 0,
    wins: rivalIds.slice().reverse(),
  });

  for (const profile of [forward, reverse]) {
    assert.equal(pageCount(profile, pages), 166);
    assert.ok(pages.every((page) => hasPage(profile, page)));
    assert.deepEqual(milestones(profile), PRIZES);
    assert.deepEqual(prizes(profile), PRIZES);
    assert.equal(new Set(prizes(profile)).size, 4);
    assert.equal(collected(profile), true);
    assert.equal(heistComplete(profile), false, "legacy medals are not four new steals");
    assert.deepEqual(normalize(profile), profile);
    assert.deepEqual(prizes(normalize(profile)), PRIZES);
  }
  assert.deepEqual(reverse, forward);
  assert.deepEqual(prizes(forward), [GM.champion, GM.apprentice, GM.master, GM.final]);

  const heist = normalize({
    done: [...lessonIds, "arena", "razor"],
    seen: LADDER.length,
    wins: rivalIds,
    gmStolen: PRIZES,
  });
  assert.equal(heistComplete(heist), true);
  assert.deepEqual(prizes(heist), PRIZES);
});

test("GM collection requires actual catalogue pages as well as four recorded cards", () => {
  const allGm = normalize({ done: ["arena", "razor"], gmStolen: PRIZES });
  assert.equal(heistComplete(allGm), true);
  assert.equal(collected(allGm), false);

  const pages = folios(CARDS);
  const complete = normalize({
    done: [...lessonIds, "arena", "razor"],
    seen: LADDER.length,
    wins: rivalIds,
    gmStolen: PRIZES,
  });
  assert.equal(pageCount(complete, pages), 166);
  assert.equal(collected(complete), true);
});

test("replaying the same simulated reward settlement does not duplicate progress", () => {
  const lesson = settle(normalize(), { mode: "lesson", won: true, stage: LESSONS[0] });
  assert.deepEqual(settle(lesson, { mode: "lesson", won: true, stage: LESSONS[0] }), lesson);

  const spar = settle(lesson, { mode: "spar", won: true, stage: RIVALS[0] });
  assert.deepEqual(settle(spar, { mode: "spar", won: true, stage: RIVALS[0] }), spar);
  assert.equal(pageCount(spar, folios(CARDS)), 9 + 10);
});

test("each 比斯吉 lesson ignores a loss and keeps its first-win reward one-time", () => {
  for (const stage of LESSONS) {
    const before = normalize();
    const failed = settle(before, {
      mode: "lesson",
      stage,
      won: false,
      done: true,
      damage: 2,
      history: [{ lost: "003" }],
      loot: ["003"],
    });
    assert.deepEqual(failed, before);

    const outing = {
      mode: "lesson",
      stage,
      won: true,
      done: true,
      damage: 0,
      history: [],
      loot: ["003"],
    };
    const won = settle(before, outing);
    assert.ok(won.done.includes(stage.id));
    assert.deepEqual(won.finds, ["003"]);
    assert.deepEqual(settle(won, outing), won);
  }
});

test("two saved tabs keep earlier wins, the first visible zero and the selected equipment", () => {
  const first = normalize({ done: ["sight", "basics"], wins: ["rookie"], firstDigit: 0, gear: "090" });
  const second = normalize({ done: ["range", "arena"], wins: ["bara"], gear: "083", firstDigit: 7 });
  const merged = mergeProfiles(first, second);
  assert.equal(merged.firstDigit, 0);
  assert.equal(merged.gear, "083");
  assert.deepEqual(merged.done, [...lessonIds, "arena"]);
  assert.deepEqual(merged.wins, ["rookie", "pickpocket", "bara", "hisoka", "genthru"]);
  assert.deepEqual(mergeProfiles(merged, second), merged);
  assert.equal(mergeProfiles(merged, { ...first, gear: null }).gear, null);
  for (const invalid of [-1, 10, "1", 0.1, null, undefined, NaN]) {
    assert.equal(normalize({ firstDigit: invalid }).firstDigit, undefined);
  }
});

test("ordinary characters become available by lesson, and Razor opens only after all 166 regular cards", () => {
  const expected = [3, 4, 11];
  let p = normalize();
  for (const [i, stage] of LESSONS.entries()) {
    p = settle(p, { stage, mode: "lesson", won: true });
    assert.equal(unlocked(p).length, expected[i]);
  }
  p = settle(p, { mode: "ladder", stage: RIVALS.at(-1), wins: 3, won: true });
  assert.equal(unlocked(p).length, 13);
  assert.equal(unlocked(p).includes(RAZOR), false);
  assert.equal(allowed(p, RAZOR), false);
  for (const stage of ALBUM_RIVALS) {
    p = settle(p, { mode: "spar", stage, won: true });
  }
  assert.ok(allowed(p, RAZOR));
  const loss = settle(p, { mode: "boss", stage: RAZOR, won: false });
  assert.equal(unlocked(loss).includes(RAZOR), false);
  const final = settle(loss, {
    mode: "boss",
    stage: RAZOR,
    won: true,
    done: true,
    history: [
      { id: "1007", attack: true, gained: null },
      { id: "1007", attack: true, gained: GM.final },
    ],
  });
  assert.equal(unlocked(final).length, 14);
  assert.equal(unlocked(final).at(-1), RAZOR);
});
