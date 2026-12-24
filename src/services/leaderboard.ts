import { db } from "./database.js";
import { ACTIVITY_METRICS, emptyCounts } from "../domain/metrics.js";
import type { MetricCounts } from "../domain/metrics.js";
import { helperScore, rankScores } from "../domain/leaderboard.js";
import type {
  LeaderboardCategory,
  LeaderboardPeriod,
  RankedScore,
  Score,
} from "../domain/leaderboard.js";
import { visibleStreak } from "../domain/streak.js";
import { dayKey, weekStart } from "../utils/time.js";

/** Ledger prefix for money handed back, which is not something earned. */
export const REFUND_PREFIX = "Refund: ";

/** Members who may appear in anything shown to others. */
export const VISIBLE_MEMBER = { trackingOptOut: false, leftAt: null } as const;

export interface MemberTotals {
  discordId: string;
  username: string;
  /** Agreed to be named in public posts about achievements. */
  celebrate: boolean;
  counts: MetricCounts;
  xp: number;
  points: number;
}

const SUM_COLUMNS = {
  ...(Object.fromEntries(
    ACTIVITY_METRICS.map((metric) => [metric, true]),
  ) as Record<(typeof ACTIVITY_METRICS)[number], true>),
  xpEarned: true,
  pointsEarned: true,
} as const;

/** Each visible member's summed activity, first and last day included. */
export async function memberTotals(
  from?: string,
  to?: string,
): Promise<MemberTotals[]> {
  const [members, sums] = await Promise.all([
    db.user.findMany({
      where: VISIBLE_MEMBER,
      select: {
        id: true,
        discordId: true,
        username: true,
        levelUpNotices: true,
      },
    }),
    db.dailyActivity.groupBy({
      by: ["userId"],
      where: { day: { gte: from, lte: to } },
      _sum: SUM_COLUMNS,
    }),
  ]);
  const byId = new Map(members.map((member) => [member.id, member]));
  return sums.flatMap(({ userId, _sum }): MemberTotals[] => {
    const member = byId.get(userId);
    if (!member) return [];
    const counts = emptyCounts();
    for (const metric of ACTIVITY_METRICS) counts[metric] = _sum[metric] ?? 0;
    return [
      {
        discordId: member.discordId,
        username: member.username,
        celebrate: member.levelUpNotices,
        counts,
        xp: _sum.xpEarned ?? 0,
        points: _sum.pointsEarned ?? 0,
      },
    ];
  });
}

/**
 * Everything ever earned. The balance would push members down the board for
 * using the shop.
 */
async function lifetimePoints(): Promise<Score[]> {
  const [members, sums] = await Promise.all([
    db.user.findMany({
      where: VISIBLE_MEMBER,
      select: { id: true, discordId: true },
    }),
    db.transaction.groupBy({
      by: ["userId"],
      where: {
        type: "EARN",
        OR: [
          { description: null },
          { description: { not: { startsWith: REFUND_PREFIX } } },
        ],
      },
      _sum: { amount: true },
    }),
  ]);
  const earned = new Map(sums.map((row) => [row.userId, row._sum.amount ?? 0]));
  return members.map(({ id, discordId }) => ({
    discordId,
    score: earned.get(id) ?? 0,
  }));
}

async function streaks(today: string): Promise<Score[]> {
  const members = await db.user.findMany({
    where: { ...VISIBLE_MEMBER, currentStreak: { gt: 0 } },
    select: {
      discordId: true,
      currentStreak: true,
      longestStreak: true,
      lastStreakWeek: true,
    },
  });
  return members.map((member) => ({
    discordId: member.discordId,
    score: visibleStreak(member, today),
  }));
}

const KEEP_BOARD_MS = 60_000;
type Board = Promise<RankedScore[]>;
/** All-time boards read the whole history, so members share one for a minute. */
const allTime = new Map<LeaderboardCategory, { at: number; board: Board }>();

/** For when a member may no longer be shown. */
export function forgetBoards(): void {
  allTime.clear();
}

/** The complete board, best first. Streaks are always the current ones. */
export function getBoard(
  period: LeaderboardPeriod,
  category: LeaderboardCategory,
): Board {
  if (period !== "all" || category === "streak") {
    return computeBoard(period, category);
  }
  const kept = allTime.get(category);
  if (kept && Date.now() - kept.at < KEEP_BOARD_MS) return kept.board;
  const board = computeBoard(period, category);
  allTime.set(category, { at: Date.now(), board });
  board.catch(() => allTime.delete(category));
  return board;
}

async function computeBoard(
  period: LeaderboardPeriod,
  category: LeaderboardCategory,
): Promise<RankedScore[]> {
  const today = dayKey();
  if (category === "streak") return rankScores(await streaks(today));
  if (category === "points" && period === "all") {
    return rankScores(await lifetimePoints());
  }
  const totals =
    period === "week"
      ? await memberTotals(weekStart(today), today)
      : await memberTotals();
  return rankScores(
    totals.map((member) => ({
      discordId: member.discordId,
      score:
        category === "helpers" ? helperScore(member.counts) : member.points,
    })),
  );
}
