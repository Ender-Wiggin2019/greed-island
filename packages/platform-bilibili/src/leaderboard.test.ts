import test from "node:test";
import assert from "node:assert/strict";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { REGULAR_COLLECTION_TOTAL } from "@gi/runtime-contract";
import { REGULAR_DEX_CARDS } from "../../../src/domain/cards-catalog.ts";
import { createBilibiliLeaderboardAdapter, DEFAULT_BOARD_MAP } from "./leaderboard.ts";

function row(nickname: string, score: number, rank = 1) {
  return { nickname, score, rank, avatar: "" };
}

const collectionBase = 16_777_049;

test("all periods keep original card counts, decode v3 and separate out-of-range points without writing", async () => {
  assert.equal(REGULAR_COLLECTION_TOTAL, REGULAR_DEX_CARDS.length);
  const rows = [
    row("v3-low", collectionBase + 1), row("points", 4320, 2),
    row("full", 166, 3), row("returning", 87, 4), row("old", 65, 5),
  ];
  const before = structuredClone(rows);
  const { sdk } = createMockToySdk({ nickname: "returning", boards: new Map([[1, rows]]) });
  sdk.clearScore = async () => assert.fail("must not clear records");
  sdk.submitScore = async () => assert.fail("reading a board must never submit");
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  for (const period of ["all", "month", "week", "day"] as const) {
    const [board, mine] = await Promise.all([adapter.getBoard("collection", period), adapter.getMine("collection", period)]);
    assert.deepEqual(board, {
      total: 5, rankedTotal: 4, history: [rows[1]],
      list: [row("full", 166), row("returning", 87, 2), row("old", 65, 3), row("v3-low", 1, 4)],
    });
    assert.deepEqual(mine, { ranked: true, rank: 2, score: 87 });
  }
  const top = await adapter.getBoard("collection", "all", 1);
  assert.equal(top.total, 5);
  assert.deepEqual(top.list, [row("full", 166)]);
  assert.deepEqual(rows, before);
});

test("a lower local save cannot replace a raw or encoded collection best and fresh players use raw counts", async () => {
  const { sdk, controller } = createMockToySdk({
    nickname: "returning", boards: new Map([[1, [row("v3", collectionBase + 87), row("returning", 166, 2)]]]),
  });
  sdk.clearScore = async () => assert.fail("never reset a score");
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true, getOwner: () => controller.state.nickname });
  for (const invalid of [-1, 0, 1.5, 167, 4100, Infinity, NaN]) {
    assert.equal(await adapter.submit("collection", invalid), null);
  }
  assert.deepEqual(await adapter.submit("collection", 1), { score: 166 });
  controller.state.nickname = "v3";
  assert.deepEqual(await adapter.submit("collection", 25), { score: 87 });
  assert.deepEqual(await adapter.submit("collection", 95), { score: 95 });
  controller.state.nickname = "fresh";
  assert.deepEqual(await adapter.submit("collection", 7), { score: 7 });
  assert.deepEqual(controller.state.boards.get(1), [
    row("v3", collectionBase + 95), row("returning", 166, 2), row("fresh", 7, 3),
  ]);
});

test("opening a small save never replaces legacy points or turns them into a card count", async () => {
  const { sdk, controller } = createMockToySdk({
    nickname: "old-points", boards: new Map([[1, [row("old-points", 4320), row("returning", 20, 2)]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true, getOwner: () => controller.state.nickname });
  const submit = sdk.submitScore;
  sdk.clearScore = async () => assert.fail("must not clear old records");
  const dailyScores: number[] = [];
  sdk.submitScore = async (req) => { dailyScores.push(req.score); return submit(req); };
  assert.equal(await adapter.submit("collection", 1), null);
  assert.equal(await adapter.submit("collection", 166), null);
  assert.deepEqual(dailyScores, [1, 166], "fresh periods can still accept real counts without overwriting points");
  assert.deepEqual(await adapter.getMine("collection"), { ranked: false, rank: 0, score: 0, historicalScore: 4320 });
  assert.deepEqual((await adapter.getBoard("collection")).history, [row("old-points", 4320)]);
  sdk.submitScore = submit;
  controller.state.nickname = "returning";
  assert.deepEqual(await adapter.submit("collection", 40), { score: 40 });
  assert.deepEqual(controller.state.boards.get(1), [row("old-points", 4320), row("returning", 40, 2)]);
});

test("a change of owner during the format lookup cannot apply another player's encoding", async () => {
  const { sdk } = createMockToySdk();
  let owner = "before";
  sdk.getMyRank = async () => {
    owner = "after";
    return { ranked: true, rank: 1, score: collectionBase + 1 };
  };
  sdk.submitScore = async () => assert.fail("the old account's pending score must be discarded");
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true, getOwner: () => owner });
  assert.equal(await adapter.submit("collection", 2), null);
});

test("a page of only v3 scores cannot establish the comparable total or positions below the cap", async () => {
  const current = Array.from({ length: 100 }, (_, i) => row(`v3-${i}`, collectionBase + (i === 0 ? 166 : 1), i + 1));
  const { sdk } = createMockToySdk({
    nickname: "v3-1", boards: new Map([[1, [...current, row("points", 700, 101), row("full", 166, 102)]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  const board = await adapter.getBoard("collection");
  assert.equal(board.total, 102);
  assert.equal(board.rankedTotal, null);
  assert.deepEqual(board.list, [row("v3-0", 166)]);
  assert.deepEqual(await adapter.getMine("collection"), { ranked: true, rank: 0, score: 1 });
});

test("883 records and a 100-row response yield the real top 50, not the 21 v3 records", async () => {
  const current = Array.from({ length: 21 }, (_, i) => row(`v3-${i}`, collectionBase + (i === 0 ? 166 : 1), i + 1));
  const points = [4320, 340, 300, 215].map((s, i) => row(`points-${i}`, s, i + 22));
  const original = Array.from({ length: 858 }, (_, i) => row(`old-${i}`, Math.max(1, 166 - i), i + 26));
  const { sdk, controller } = createMockToySdk({
    nickname: "old-0", boards: new Map([[1, [...current, ...points, ...original]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  const board = await adapter.getBoard("collection");
  assert.equal(board.total, 883);
  assert.equal(board.rankedTotal, 879);
  assert.equal(board.list.length, 50);
  assert.deepEqual(board.history, points);
  assert.deepEqual(board.list.slice(0, 3), [row("v3-0", 166), row("old-0", 166, 2), row("old-1", 165, 3)]);
  assert.deepEqual(board.list[49], row("old-48", 118, 50));
  assert.deepEqual(await adapter.getMine("collection"), { ranked: true, rank: 2, score: 166 });
  controller.state.nickname = "old-110";
  assert.deepEqual(await adapter.getMine("collection"), { ranked: true, rank: 112, score: 56 });
  controller.state.nickname = "v3-1";
  assert.deepEqual(await adapter.getMine("collection"), { ranked: true, rank: 0, score: 1 });
  sdk.getRankInfo = async () => { throw Object.assign(new Error("old host"), { type: "unsupported" }); };
  const fallback = await adapter.getBoard("collection", "week");
  assert.equal(fallback.total, null);
  assert.deepEqual(fallback.list, board.list);
});

test("historical points and encoded scores are normalized together, while board 3 remains a separate read-only archive", async () => {
  const { sdk, controller } = createMockToySdk({
    nickname: "returning",
    boards: new Map([
      [2, [row("v3", 1_000_055), row("points", 4220, 2), row("variants", 276, 3)]],
      [3, [row("returning", 30_012), row("dice", 12, 2)]],
      [4, [row("v3", 12_500_019), row("returning", 1925, 2), row("duel", 10, 3)]],
      [5, [row("returning", 20_000), row("old", 1750, 2)]],
    ]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  const stars = await adapter.getBoard("hunterStar");
  assert.deepEqual(stars.list, [row("points", 4220), row("v3", 55, 2)]);
  assert.equal(stars.total, 3);
  const bounty = await adapter.getBoard("bounty");
  assert.deepEqual(bounty.list, [row("returning", 1925), row("v3", 80, 2)]);
  assert.equal(bounty.rankedTotal, 2);
  assert.deepEqual(await adapter.getMine("bounty"), { ranked: true, rank: 1, score: 1925 });
  const wealth = await adapter.getBoard("wealth");
  assert.equal(wealth.total, 2);
  assert.deepEqual(wealth.list, [row("returning", 20_000), row("old", 1750, 2)]);
  assert.deepEqual(wealth.history, [row("returning", 30_000)]);
  await adapter.submit("wealth", 10_000);
  assert.equal(controller.state.boards.get(5)?.[0].score, 20_000);
  assert.equal(controller.state.boards.get(3)?.[0].score, 30_012);
  await adapter.submit("wealth", 16_777_215);
  assert.equal((await adapter.getMine("wealth"))?.score, 16_777_215);
});

test("v3 bounty improvements retain the encoded scale including the largest supported score", async () => {
  const { sdk, controller } = createMockToySdk({
    nickname: "returning", boards: new Map([[4, [row("returning", 12_500_003)]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  for (const score of [20, 25, 30, 35, 40, 45, 100, 255, 1085, 999_995, 16_777_215]) {
    assert.deepEqual(await adapter.submit("bounty", score), { score });
    assert.equal((await adapter.getBoard("bounty")).list[0].score, score);
    assert.equal((await adapter.getMine("bounty"))?.score, score);
    assert.notEqual(controller.state.boards.get(4)![0].score % 5, 0);
  }
});

test("invalid board overrides cannot silently route multiple metrics to one slot", () => {
  const { sdk } = createMockToySdk();
  for (const collection of [0, 1.5, DEFAULT_BOARD_MAP.hunterStar, 6, NaN]) {
    assert.throws(() => createBilibiliLeaderboardAdapter({
      sdk, isSupported: () => true, boardMap: { collection },
    }), RangeError);
  }
});

test("a mixed snapshot is shared by the list and the player rank", async () => {
  const { sdk } = createMockToySdk({
    nickname: "returning",
    boards: new Map([[4, [row("duel", 10)]]]),
  });
  const adapter = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
  await adapter.submit("bounty", 550);
  let calls = 0;
  const fetch = sdk.getRankInfo;
  sdk.getRankInfo = async (req) => { calls++; return fetch(req); };
  const [board, mine] = await Promise.all([adapter.getBoard("bounty"), adapter.getMine("bounty")]);
  assert.deepEqual(board, { total: 2, rankedTotal: 1, list: [row("returning", 550)], history: [row("duel", 10, 2)] });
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
