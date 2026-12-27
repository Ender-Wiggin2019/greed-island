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
const STORAGE_KEY = "gi_bili_lb_submitted_v4";

// Keep the original boards. v3 put a second set of wealth records on the
// old dice board. It stays readable, never joined by nickname or written to.
export const DEFAULT_BOARD_MAP: Readonly<Record<LeaderboardMetricKey, number>> = Object.freeze({
  collection: 1,
  hunterStar: 2,
  bounty: 4,
  wealth: 5,
});
const WEALTH_ARCHIVE = 3;
const V3_BASE = {
  collection: 16_777_049,
  hunterStar: 1_000_000,
  bounty: 12_500_000,
  wealth: 12,
} as const;

function validScore(metric: LeaderboardMetricKey, score: number) {
  if (!Number.isSafeInteger(score) || score <= 0 || score > MAX_SCORE) return false;
  if (metric === "collection") return score <= REGULAR_COLLECTION_TOTAL;
  if (metric === "hunterStar") return score >= 10 && score % 5 === 0;
  if (metric === "bounty") return score >= 15 && score % 5 === 0;
  return true;
}

function isV3(metric: LeaderboardMetricKey, stored: number) {
  if (metric === "wealth" || stored <= V3_BASE[metric]) return false;
  return metric !== "bounty" || stored % 5 !== 0;
}

// Only existing v3 players need to keep using the higher range. Otherwise
// even a one-card save would outrank or overwrite an original 166-card best.
function encodeV3(metric: LeaderboardMetricKey, score: number): number {
  if (metric === "bounty") {
    const units = score / 5 - 1;
    return V3_BASE.bounty + Math.floor(units / 4) * 5 + (units % 4) + 1;
  }
  return V3_BASE[metric] + score;
}

function decodeScore(metric: LeaderboardMetricKey, stored: number): number | null {
  if (!Number.isSafeInteger(stored) || stored > MAX_SCORE) return null;
  let score = stored;
  if (isV3(metric, stored)) {
    const value = stored - V3_BASE[metric];
    score = metric === "bounty" ? (value - Math.floor(value / 5)) * 5 : value;
  }
  return validScore(metric, score) ? score : null;
}

function decodeBoard(metric: LeaderboardMetricKey, rows: readonly ToyRankItem[], total: number | null) {
  const history: ToyRankItem[] = [];
  const normalized = rows.flatMap((entry) => {
    const score = decodeScore(metric, entry.score);
    if (score === null) {
      history.push(entry);
      return [];
    }
    return [{ ...entry, score }];
  }).sort((a, b) => b.score - a.score || a.rank - b.rank);

  // The SDK returns a prefix in storage order. Unseen ordinary scores can
  // outrank low v3 scores. Only assign places that the prefix proves.
  const complete = total === rows.length || (total === null && rows.length < 100);
  const tail = rows.at(-1)?.score ?? 0;
  const cutoff = complete ? 0 : metric === "collection" ? Math.min(tail, REGULAR_COLLECTION_TOTAL) : tail;
  const ranked = normalized.filter((entry) => entry.score >= cutoff);
  const list = ranked.map((entry, i) => ({ ...entry, rank: i + 1 }));
  // Once we reach raw card counts, all out-of-range old points are visible.
  const regularTail = metric === "collection" && tail > 0 && tail <= REGULAR_COLLECTION_TOTAL;
  const rankedTotal = total !== null && (complete || regularTail || metric === "wealth")
    ? total - history.length : null;

  function adjustedRank(nativeRank: number, stored: number) {
    if (metric === "wealth") return nativeRank;
    const entry = rows.find((row) => row.rank === nativeRank);
    if (entry) {
      if (entry.score !== stored) return 0; // standings changed between the two reads
      return ranked.findIndex((row) => row.rank === nativeRank) + 1;
    }
    if (regularTail && stored <= tail && nativeRank > rows.length) {
      // Every unseen row before this player is an ordinary card count.
      return nativeRank - rows.length + normalized.filter((row) => row.score >= stored).length;
    }
    return 0;
  }
  return { total, rankedTotal, list, history, adjustedRank };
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

  async function readRows(board: number, period: LeaderboardPeriod) {
    const request = { board, period, limit: 100 };
    if (sdk && isSupported("getRankInfo") && typeof sdk.getRankInfo === "function") {
      try {
        const info = await sdk.getRankInfo(request);
        return { list: info.list ?? [], total: info.total };
      } catch (err) {
        if ((err as ToyError)?.type !== "unsupported") throw err;
      }
    }
    const list = sdk && isSupported("getRankList") ? await sdk.getRankList(request) : [];
    return { list: list ?? [], total: null };
  }

  async function readPage(metric: LeaderboardMetricKey, period: LeaderboardPeriod) {
    const { list, total } = await readRows(map[metric], period);
    return decodeBoard(metric, list, total);
  }

  // The list and personal rank must use the same sorted snapshot.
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
      if (!sdk || !isSupported("submitScore") || !validScore(metric, rawScore)) return null;
      const board = map[metric];
      const { key, scores } = submissionCache();
      const prev = scores.get(board);
      const cached = prev === undefined ? null : decodeScore(metric, prev);
      if (cached !== null && rawScore <= cached) return { score: cached };

      // Learn this player's format once. Never convert a compatible old best
      // to the v3 range just because the player opened an older save.
      let previous = prev;
      if (previous === undefined && metric !== "wealth" && isSupported("getMyRank")) {
        const mine = await sdk.getMyRank({ board, period: "all" });
        if (submissionCache().key !== key) return null;
        if (mine.ranked) previous = mine.score;
      }
      // Even for an old points record (e.g. 4,320), send only the ordinary
      // 1..166 count. The host keeps the higher all-time record, while a
      // fresh day/week can still accept this player's real card count.
      const encoded = previous !== undefined && isV3(metric, previous);
      const score = encoded ? encodeV3(metric, rawScore) : rawScore;
      if (score > MAX_SCORE) return null;
      const res = await sdk.submitScore({ board, score });
      const best = decodeScore(metric, Math.max(score, Number(res?.score) || score));
      scores.set(board, Math.max(score, scores.get(board) ?? 0));
      writeSessionCache(key, scores);
      return best === null ? null : { score: best };
    },
    async getBoard(metric, period: LeaderboardPeriod = "all", limit = 50): Promise<LeaderboardBoardResult> {
      const { total, rankedTotal, list, history } = await pageFor(metric, period);
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      const result = { total, rankedTotal, list: list.slice(0, safeLimit) };
      if (metric === "wealth" && map.wealth === 5 && !boards.includes(WEALTH_ARCHIVE)) {
        const archive = await readRows(WEALTH_ARCHIVE, period).catch(() => null);
        const records = archive?.list.filter((row) => row.score > V3_BASE.wealth)
          .map((row) => ({ ...row, score: row.score - V3_BASE.wealth }));
        if (records?.length) return { ...result, history: records };
      }
      return history.length ? { ...result, history } : result;
    },
    async getMine(metric, period: LeaderboardPeriod = "all"): Promise<MyLeaderboardRank | null> {
      if (!sdk || !isSupported("getMyRank")) return null;
      const [mine, page] = await Promise.all([
        sdk.getMyRank({ board: map[metric], period }),
        pageFor(metric, period),
      ]);
      if (!mine.ranked) return { ranked: false, rank: 0, score: 0 };
      const score = decodeScore(metric, mine.score);
      if (score === null) return { ranked: false, rank: 0, score: 0, historicalScore: mine.score };
      return { ranked: true, rank: page.adjustedRank(mine.rank, mine.score), score };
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
