import test from "node:test";
import assert from "node:assert/strict";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { REGULAR_COLLECTION_TOTAL } from "@gi/runtime-contract";
import { REGULAR_DEX_CARDS } from "../../../src/domain/cards-catalog.ts";
import { createBilibiliLeaderboardAdapter, DEFAULT_BOARD_MAP } from "./leaderboard.ts";

function row(nickname: string, score: number, rank = 1) {
  return { nickname, score, rank, avatar: "" };
}

test("collection replaces a legacy hunter best and excludes even plausible old counts in all periods", async () => {
  assert.equal(REGULAR_COLLECTION_TOTAL, REGULAR_DEX_CARDS.length);
  const { sdk, controller } = createMockToySdk({
    nickname: "returning",
    boards: new Map([[1, [row("returning", 4320), row("points", 4100, 2), row("old", 166, 3), row("ambiguous", 65, 4)]]]),
  });
  sdk.clearScore = async () => assert.fail("migration must not clear a player's other records");
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  assert.deepEqual(await adapter.getBoard("collection"), { total: 0, list: [] });
  assert.deepEqual(await adapter.getMine("collection"), { ranked: false, rank: 0, score: 0 });
  for (const invalid of [-1, 0, 1.5, 167, 4100, Infinity, NaN]) {
    assert.equal(await adapter.submit("collection", invalid), null);
  }
  assert.equal(controller.state.boards.get(1)?.[0].score, 4320);
  assert.deepEqual(await adapter.submit("collection", 87), { score: 87 });
  controller.state.nickname = "full";
  const otherAdapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  assert.deepEqual(await otherAdapter.submit("collection", 166), { score: 166 });
  controller.state.nickname = "returning";
  for (const period of ["all", "month", "week", "day"] as const) {
    assert.deepEqual(await adapter.getBoard("collection", period), {
      total: 2,
      list: [row("full", 166), row("returning", 87, 2)],
    });
    assert.deepEqual(await adapter.getMine("collection", period), { ranked: true, rank: 2, score: 87 });
  }
  assert.deepEqual(await adapter.getBoard("collection", "all", 1), { total: 2, list: [row("full", 166)] });
  assert.deepEqual(await adapter.submit("collection", 75), { score: 87 });
  const reloaded = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  assert.deepEqual(await reloaded.submit("collection", 12), { score: 87 }, "the SDK returns the encoded best");
});

test("old variant, duel, dice and achievement records stay out of the other three boards", async () => {
  const { sdk, controller } = createMockToySdk({
    nickname: "returning",
    boards: new Map([
      [2, [row("returning", 320), row("variants", 140, 2)]],
      [3, [row("returning", 12), row("dice", 5, 2)]],
      [4, [row("returning", 9200), row("duel", 1650, 2)]],
      [5, [row("old wealth", 16_777_215), row("achievements", 1750, 2)]],
    ]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  for (const [metric, score] of [["hunterStar", 55], ["bounty", 15], ["wealth", 1]] as const) {
    assert.deepEqual(await adapter.getBoard(metric), { total: 0, list: [] });
    assert.deepEqual(await adapter.submit(metric, score), { score });
    assert.deepEqual(await adapter.getBoard(metric), { total: 1, list: [row("returning", score)] });
    assert.deepEqual(await adapter.getMine(metric), { ranked: true, score, rank: 1 });
  }
  assert.equal(controller.state.boards.get(5)?.[0].score, 16_777_215);
  for (const score of [20, 25, 30, 35, 40, 45, 100, 255, 1085, 999_995, 16_777_215]) {
    assert.deepEqual(await adapter.submit("bounty", score), { score });
    assert.equal((await adapter.getBoard("bounty")).list[0].score, score);
    assert.equal((await adapter.getMine("bounty"))?.score, score);
    assert.notEqual(controller.state.boards.get(4)![0].score % 5, 0);
  }
  assert.deepEqual(await adapter.submit("wealth", 10_000_000), { score: 10_000_000 });
});

test("legacy rows below the SDK page limit cannot inflate the count or crowd out the new top 50", async () => {
  const { sdk, controller } = createMockToySdk({ nickname: "new" });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  await adapter.submit("collection", 166);
  const top = controller.state.boards.get(1)![0].score;
  const legacy = Array.from({ length: 150 }, (_, i) => row(`old-${i}`, 4500 - i, 101 + i));
  const current = Array.from({ length: 100 }, (_, i) => row(`new-${i}`, top - i, i + 1));
  controller.state.boards.set(1, [...current, ...legacy]);
  const first = await adapter.getBoard("collection");
  assert.equal(first.list.length, 50);
  assert.equal(first.list[49].score, 117);
  assert.equal(first.total, null, "the top 100 don't establish the total of new players");
  controller.state.boards.set(1, [...current.slice(0, 60), ...legacy]);
  assert.equal((await adapter.getBoard("collection")).total, 60);
  sdk.getRankInfo = async () => { throw Object.assign(new Error("old host"), { type: "unsupported" }); };
  const fallback = await adapter.getBoard("collection", "week", 75);
  assert.equal(fallback.list.length, 60);
  assert.equal(fallback.list[0].score, 166);
  assert.equal(fallback.total, 60);
});

test("invalid board overrides cannot silently route multiple metrics to one slot", () => {
  const { sdk } = createMockToySdk();
  for (const collection of [0, 1.5, DEFAULT_BOARD_MAP.hunterStar, 6, NaN]) {
    assert.throws(() => createBilibiliLeaderboardAdapter({
      sdk, isSupported: () => true, boardMap: { collection },
    }), RangeError);
  }
});

test("an extreme old duel record cannot leave a gap in bounty ranks or change my rank", async () => {
  const { sdk } = createMockToySdk({
    nickname: "returning",
    boards: new Map([[4, [row("duel", 16_777_215)]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  await adapter.submit("bounty", 550);
  let calls = 0;
  const fetch = sdk.getRankInfo;
  sdk.getRankInfo = async (req) => { calls++; return fetch(req); };
  const [board, mine] = await Promise.all([adapter.getBoard("bounty"), adapter.getMine("bounty")]);
  assert.deepEqual(board, { total: 1, list: [row("returning", 550)] });
  assert.deepEqual(mine, { ranked: true, rank: 1, score: 550 });
  assert.equal(calls, 1);
});

test("an account change or a new ranking day allows progress below the old high score", async () => {
  const { sdk, controller } = createMockToySdk({ nickname: "first" });
  let now = Date.parse("2026-12-27T23:59:59+08:00");
  const submissions: number[] = [];
  const submit = sdk.submitScore;
  sdk.submitScore = async (req) => { submissions.push(req.score); return submit(req); };
  const adapter = createBilibiliLeaderboardAdapter({
    sdk, isSupported: () => true, now: () => now, getOwner: () => controller.state.nickname,
  });
  await adapter.submit("collection", 166);
  controller.state.nickname = "second";
  await adapter.submit("collection", 80);
  await adapter.submit("collection", 80);
  assert.equal(submissions.length, 2);
  assert.equal((await adapter.getMine("collection"))?.score, 80);
  now += 1000;
  await adapter.submit("collection", 50);
  await adapter.submit("collection", 60);
  await adapter.submit("collection", 60);
  assert.equal(submissions.length, 4);
  assert.equal(submissions[3] - submissions[2], 10);
});
