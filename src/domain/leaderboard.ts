import type { MetricCounts } from "./metrics.js";

export const LEADERBOARD_PERIODS = ["week", "all"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

export const LEADERBOARD_CATEGORIES = ["points", "helpers", "streak"] as const;
export type LeaderboardCategory = (typeof LEADERBOARD_CATEGORIES)[number];

export interface Score {
  discordId: string;
  score: number;
}

export interface RankedScore extends Score {
  rank: number;
}

export interface Standing {
  rank: number;
  score: number;
  /** Points missing to draw level with the next place; null in first place. */
  gap: number | null;
}

/** Welcoming a newcomer weighs double: it is rarer and matters more. */
export function helperScore(
  counts: Pick<
    MetricCounts,
    "thanksReceived" | "newcomerReplies" | "questionsAnswered"
  >,
): number {
  return (
    counts.thanksReceived +
    counts.questionsAnswered +
    counts.newcomerReplies * 2
  );
}

/** Sorts by score, drops zeros, and gives equal scores the same rank (1, 1, 3). */
export function rankScores(scores: readonly Score[]): RankedScore[] {
  const sorted = scores
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) => b.score - a.score || a.discordId.localeCompare(b.discordId),
    );
  let rank = 0;
  return sorted.map((entry, index) => {
    if (index === 0 || entry.score < sorted[index - 1].score) rank = index + 1;
    return { ...entry, rank };
  });
}

export function standingOf(
  board: readonly RankedScore[],
  discordId: string,
): Standing | null {
  const own = board.find((entry) => entry.discordId === discordId);
  if (!own) return null;
  const above = board.filter((entry) => entry.score > own.score).at(-1);
  return {
    rank: own.rank,
    score: own.score,
    gap: above ? above.score - own.score : null,
  };
}

const PODIUM_PLACES = 3;
const PODIUM_LIMIT = 6;

/**
 * The first three places. Members with the same score are all named or none is,
 * because picking among them would be unfair.
 */
export function podium(scores: readonly Score[]): RankedScore[] {
  const placed = rankScores(scores).filter(({ rank }) => rank <= PODIUM_PLACES);
  const next = placed[PODIUM_LIMIT];
  return next ? placed.filter(({ rank }) => rank < next.rank) : placed;
}
