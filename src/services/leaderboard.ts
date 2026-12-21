import { db } from "./database";
import { LEADERBOARD_WEEKLY_DAYS } from "../utils/constants";
import { daysAgo } from "../utils/time";

export type Period = "week" | "all";

export interface RankedEntry {
  rank: number;
  discordId: string;
  points: number;
  level: number;
}

/** Transaction types that count as "earned" for weekly rankings. */
const EARN_TYPES = ["EARN", "THANKS", "DAILY", "COFFEE"];

/**
 * Full ranking for a period. Community size is small (hundreds, not millions),
 * so computing in memory keeps the logic simple and tie handling correct.
 * Ties share a rank (1, 2, 2, 4) — nobody is placed below someone with the same score.
 */
export async function getRanking(period: Period): Promise<RankedEntry[]> {
  let rows: { discordId: string; points: number; level: number }[];

  if (period === "all") {
    const users = await db.user.findMany({
      where: { azcPoints: { gt: 0 } },
      orderBy: [{ azcPoints: "desc" }, { xp: "desc" }],
      select: { discordId: true, azcPoints: true, level: true },
    });
    rows = users.map((u) => ({ discordId: u.discordId, points: u.azcPoints, level: u.level }));
  } else {
    const grouped = await db.transaction.groupBy({
      by: ["userId"],
      where: {
        createdAt: { gte: daysAgo(LEADERBOARD_WEEKLY_DAYS) },
        type: { in: EARN_TYPES },
      },
      _sum: { amount: true },
    });
    const users = await db.user.findMany({
      where: { id: { in: grouped.map((g) => g.userId) } },
      select: { id: true, discordId: true, level: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    rows = grouped
      .map((g) => {
        const u = byId.get(g.userId);
        return u ? { discordId: u.discordId, points: g._sum.amount ?? 0, level: u.level } : null;
      })
      .filter((r): r is { discordId: string; points: number; level: number } => !!r && r.points > 0)
      .sort((a, b) => b.points - a.points);
  }

  return assignRanks(rows);
}

export function assignRanks<T extends { points: number }>(rows: T[]): (T & { rank: number })[] {
  let lastPoints: number | null = null;
  let lastRank = 0;
  return rows.map((r, i) => {
    const rank = r.points === lastPoints ? lastRank : i + 1;
    lastPoints = r.points;
    lastRank = rank;
    return { ...r, rank };
  });
}

/** Where a user stands and how far the next rank above is. */
export function viewerPosition(
  ranking: RankedEntry[],
  discordId: string,
): { rank: number | null; points: number; gapToNext: number | null } {
  const idx = ranking.findIndex((r) => r.discordId === discordId);
  if (idx === -1) return { rank: null, points: 0, gapToNext: null };
  const me = ranking[idx];
  const above = ranking.slice(0, idx).reverse().find((r) => r.points > me.points);
  return {
    rank: me.rank,
    points: me.points,
    gapToNext: above ? above.points - me.points + 1 : null,
  };
}

export async function getWeeklyPoints(discordId: string): Promise<number> {
  const user = await db.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return 0;
  const agg = await db.transaction.aggregate({
    where: {
      userId: user.id,
      createdAt: { gte: daysAgo(LEADERBOARD_WEEKLY_DAYS) },
      type: { in: EARN_TYPES },
    },
    _sum: { amount: true },
  });
  return agg._sum.amount ?? 0;
}

/** Counts that tell a story about *how* someone contributes, not just how much. */
export async function getContributionStats(discordId: string): Promise<{
  thanksReceived: number;
  dailyAnswers: number;
  coffeeMeetings: number;
}> {
  const user = await db.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return { thanksReceived: 0, dailyAnswers: 0, coffeeMeetings: 0 };
  const [thanksReceived, dailyAnswers, coffeeMeetings] = await Promise.all([
    db.transaction.count({
      where: {
        userId: user.id,
        // Older thanks were stored as generic EARN rows before the THANKS type existed.
        OR: [{ type: "THANKS" }, { type: "EARN", description: { startsWith: "Thanked by " } }],
      },
    }),
    db.dailyParticipation.count({ where: { userId: user.id } }),
    // A trio stores several pairs per week — count distinct weeks, not rows.
    db.coffeePair
      .findMany({
        where: {
          completedAt: { not: null },
          OR: [{ user1Id: user.id }, { user2Id: user.id }],
        },
        distinct: ["week"],
        select: { week: true },
      })
      .then((rows) => rows.length),
  ]);
  return { thanksReceived, dailyAnswers, coffeeMeetings };
}
