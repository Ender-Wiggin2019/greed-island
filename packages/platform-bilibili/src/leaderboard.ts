/* Bilibili Toy stores one high score per player and board, across game updates. */
import {
  REGULAR_COLLECTION_TOTAL,
  type LeaderboardAdapter,
  type LeaderboardBoardResult,
  type LeaderboardMetricKey,
  type LeaderboardPeriod,
  type MyLeaderboardRank,
} from "@gi/runtime-contract";
import type { ToyError, ToyRankItem, ToySdk } from "./sdk-types.ts";

const MAX_SCORE = 16_777_215;
const STORAGE_KEY = "gi_bili_lb_submitted_v3";

// These slots have ALL been used before. Never reuse a slot with a different
// unit without also reserving a new, higher score range for that unit.
export const DEFAULT_BOARD_MAP: Readonly<Record<LeaderboardMetricKey, number>> = Object.freeze({
  collection: 1, // previously also hunter points
  hunterStar: 2, // previously also variant counts
  bounty: 4,     // previously also duel points
  wealth: 3,     // dice streaks were capped at 12; retire the mixed wealth/achievements slot 5
});

const BASE = {
  collection: MAX_SCORE - REGULAR_COLLECTION_TOTAL,
  hunterStar: 1_000_000,
  bounty: 12_500_000,
  wealth: 12,
} as const;

// A higher encoded score replaces an old best without clearScore, even when
// the new player-facing score is smaller. Only the adapter sees these values.
function encodeScore(metric: LeaderboardMetricKey, score: number): number | null {
  if (!Number.isSafeInteger(score) || score <= 0) return null;
  if (metric === "collection" && score > REGULAR_COLLECTION_TOTAL) return null;
  if (metric === "bounty") {
    // Both legacy formulas produced multiples of 5. Store the new five-point
    // units in the four other positions of each block, preserving their order.
    if (score % 5 !== 0) return null;
    const units = Math.min(score, MAX_SCORE) / 5 - 1;
    return BASE.bounty + Math.floor(units / 4) * 5 + (units % 4) + 1;
  }
  return Math.min(MAX_SCORE, BASE[metric] + score);
}

function decodeScore(metric: LeaderboardMetricKey, stored: number): number | null {
  const value = stored - BASE[metric];
  if (!Number.isSafeInteger(stored) || stored > MAX_SCORE || value <= 0) return null;
  if (metric === "bounty") {
    if (value % 5 === 0) return null;
    const score = (value - Math.floor(value / 5)) * 5;
    return score <= MAX_SCORE ? score : null;
  }
  return value;
}

function decodeBoard(
  metric: LeaderboardMetricKey,
  rows: readonly ToyRankItem[],
  total: number | null,
) {
  const excludedRanks: number[] = [];
  const list = rows.flatMap((entry) => {
    const score = decodeScore(metric, entry.score);
    if (score === null) {
      excludedRanks.push(entry.rank);
      return [];
    }
    return [{ ...entry, rank: entry.rank - excludedRanks.length, score }];
  });
  // SDK totals include legacy players. Only count the new prefix when we
  // can see its end, otherwise omit the total (and hence the percentile).
  const last = rows.at(-1);
  const complete = total === rows.length || (last && last.score <= BASE[metric]);
  return { total: complete ? list.length : null, list, excludedRanks };
}

function readSessionCache(key: string): Map<number, number> {
  const cache = new Map<number, number>();
  try {
    const raw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(key) : null;
    if (!raw) return cache;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        const board = Number(k);
        const score = Number(v);
        if (Number.isInteger(board) && board >= 1 && board <= 5 && Number.isSafeInteger(score)) {
          cache.set(board, score);
        }
      }
    }
  } catch {
    /* ignore storage restrictions */
  }
  return cache;
}

function writeSessionCache(key: string, cache: Map<number, number>): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(cache)));
  } catch {
    /* ignore storage restrictions */
  }
}

export function createBilibiliLeaderboardAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
  boardMap?: Partial<Record<LeaderboardMetricKey, number>>;
  getOwner?: () => string | null;
  now?: () => number;
}): LeaderboardAdapter {
  const { sdk, isSupported } = options;
  const map = { ...DEFAULT_BOARD_MAP, ...options.boardMap };
  const boards = Object.values(map);
  if (new Set(boards).size !== boards.length || boards.some((b) => !Number.isInteger(b) || b < 1 || b > 5)) {
    throw new RangeError("Toy leaderboard metrics require distinct boards from 1 to 5");
  }
  // A reload may reuse sessionStorage after a switch of account or a new
  // ranking day. An old best must not suppress the first report in either.
  let currentCache: { key: string; scores: Map<number, number> } | undefined;
  function submissionCache() {
    const now = options.now?.() ?? Date.now();
    const day = Math.floor((now + 8 * 3_600_000) / 86_400_000); // China Standard Time
    const key = `${STORAGE_KEY}:${boards.join("")}:${day}:${options.getOwner?.() ?? ""}`;
    if (currentCache?.key !== key) currentCache = { key, scores: readSessionCache(key) };
    return currentCache;
  }

  async function readPage(metric: LeaderboardMetricKey, period: LeaderboardPeriod) {
    if (!sdk) return decodeBoard(metric, [], null);
    // Request the longest available prefix to find the legacy boundary.
    const request = { board: map[metric], period, limit: 100 };
    if (isSupported("getRankInfo") && typeof sdk.getRankInfo === "function") {
      try {
        const info = await sdk.getRankInfo(request);
        return decodeBoard(metric, info.list ?? [], info.total);
      } catch (err) {
        if ((err as ToyError)?.type !== "unsupported") throw err;
      }
    }
    const list = isSupported("getRankList") ? await sdk.getRankList(request) : [];
    return decodeBoard(metric, list ?? [], null);
  }

  // Only old duel scores can interleave with the new range. Share the same
  // top page between the list and personal rank, even when fetched in parallel.
  const pending = new Map<string, ReturnType<typeof readPage>>();
  function pageFor(metric: LeaderboardMetricKey, period: LeaderboardPeriod) {
    const key = `${metric}:${period}`;
    const existing = pending.get(key);
    if (existing) return existing;
    const page = readPage(metric, period).finally(() => pending.delete(key));
    pending.set(key, page);
    return page;
  }

  return {
    async submit(metric, rawScore) {
      if (!sdk || !isSupported("submitScore")) return null;
      const board = map[metric];
      const score = encodeScore(metric, rawScore);
      if (score === null) return null;
      const { key, scores } = submissionCache();
      const prev = scores.get(board);
      if (prev !== undefined && score <= prev) {
        const cached = decodeScore(metric, prev);
        if (cached !== null) return { score: cached };
      }
      const res = await sdk.submitScore({ board, score });
      const best = Math.max(score, Number(res?.score) || score);
      const decoded = decodeScore(metric, best);
      if (decoded === null) return null;
      // The returned all-time best can exceed today's actual submission.
      scores.set(board, Math.max(score, scores.get(board) ?? 0));
      writeSessionCache(key, scores);
      return { score: decoded };
    },
    async getBoard(metric, period: LeaderboardPeriod = "all", limit = 50): Promise<LeaderboardBoardResult> {
      const { total, list } = await pageFor(metric, period);
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      return { total, list: list.slice(0, safeLimit) };
    },
    async getMine(metric, period: LeaderboardPeriod = "all"): Promise<MyLeaderboardRank | null> {
      if (!sdk || !isSupported("getMyRank")) return null;
      const [mine, page] = await Promise.all([
        sdk.getMyRank({ board: map[metric], period }),
        metric === "bounty" ? pageFor(metric, period) : null,
      ]);
      const score = mine.ranked ? decodeScore(metric, mine.score) : null;
      if (score === null) return { ranked: false, rank: 0, score: 0 };
      const excluded = page?.excludedRanks.filter((rank) => rank < mine.rank).length ?? 0;
      return { ranked: true, rank: mine.rank - excluded, score };
    },
    async clearMine(metrics) {
      if (!sdk || !isSupported("clearScore")) return;
      const boards = [...new Set(metrics.map((metric) => map[metric]))];
      if (boards.length === 0) return;
      const { key, scores } = submissionCache();
      await sdk.clearScore({ boards });
      for (const b of boards) scores.delete(b);
      writeSessionCache(key, scores);
    },
  };
}
