/* ============================================================================
 * BILIBILI TOY LEADERBOARD ADAPTER
 *
 * - Maps semantic metric keys to boards 1..5
 * - Clamps integer scores to SDK bounds [-16777216, 16777215]
 * - Deduplicates repeated submitScore calls (prevents wasting rate-limit quota)
 * - Auto-falls back from getRankInfo -> getRankList on older host `unsupported`
 * ============================================================================ */

import type {
  LeaderboardAdapter,
  LeaderboardBoardResult,
  LeaderboardMetricKey,
  LeaderboardPeriod,
  MyLeaderboardRank,
} from "@gi/runtime-contract";
import type { ToyError, ToySdk } from "./sdk-types.ts";

const MIN_SCORE = -16_777_216;
const MAX_SCORE = 16_777_215;

export const DEFAULT_BOARD_MAP: Readonly<Record<LeaderboardMetricKey, number>> = Object.freeze({
  collection: 1,
  stereoAlt: 2,
  riskDiceStreak: 3,
  duelScore: 4,
  achievements: 5,
});

export function createBilibiliLeaderboardAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
  boardMap?: Partial<Record<LeaderboardMetricKey, number>>;
}): LeaderboardAdapter {
  const { sdk, isSupported } = options;
  const map: Record<LeaderboardMetricKey, number> = { ...DEFAULT_BOARD_MAP, ...(options.boardMap ?? {}) };
  const lastSubmitted = new Map<number, number>();

  function boardOf(metric: LeaderboardMetricKey): number {
    const b = map[metric] ?? 1;
    return Math.max(1, Math.min(5, Math.floor(b)));
  }

  return {
    async submit(metric, rawScore) {
      if (!sdk || !isSupported("submitScore")) return null;
      const board = boardOf(metric);
      const score = Math.max(MIN_SCORE, Math.min(MAX_SCORE, Math.floor(Number(rawScore) || 0)));
      // SDK only keeps highest score and still charges rate limit for duplicate submits
      const prev = lastSubmitted.get(board);
      if (prev !== undefined && score <= prev) {
        return { score: prev };
      }
      const res = await sdk.submitScore({ board, score });
      const best = Math.max(score, Number(res?.score) || score);
      lastSubmitted.set(board, best);
      return { score: best };
    },
    async getBoard(metric, period: LeaderboardPeriod = "all", limit = 50): Promise<LeaderboardBoardResult> {
      if (!sdk) return { total: null, list: [] };
      const board = boardOf(metric);
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      if (isSupported("getRankInfo") && typeof sdk.getRankInfo === "function") {
        try {
          const info = await sdk.getRankInfo({ board, period, limit: safeLimit });
          return { total: Number(info.total) || 0, list: info.list ?? [] };
        } catch (err) {
          const te = err as ToyError;
          if (te?.type !== "unsupported") throw err;
          // Per SDK spec: fallback to getRankList when host rejects getRankInfo as unsupported
        }
      }
      if (!isSupported("getRankList")) return { total: null, list: [] };
      const list = await sdk.getRankList({ board, period, limit: safeLimit });
      return { total: null, list: list ?? [] };
    },
    async getMine(metric, period: LeaderboardPeriod = "all"): Promise<MyLeaderboardRank | null> {
      if (!sdk || !isSupported("getMyRank")) return null;
      const board = boardOf(metric);
      const mine = await sdk.getMyRank({ board, period });
      return {
        ranked: Boolean(mine.ranked),
        rank: mine.ranked ? Number(mine.rank) || 0 : 0,
        score: mine.ranked ? Number(mine.score) || 0 : 0,
      };
    },
    async clearMine(metrics) {
      if (!sdk || !isSupported("clearScore")) return;
      const boards = [...new Set(metrics.map(boardOf))];
      if (boards.length === 0) return;
      await sdk.clearScore({ boards });
      for (const b of boards) lastSubmitted.delete(b);
    },
  };
}
