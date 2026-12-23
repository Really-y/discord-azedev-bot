import { db } from "./database.js";
import { getGoalStatus } from "./communityGoal.js";
import { memberTotals, VISIBLE_MEMBER } from "./leaderboard.js";
import {
  helperScore,
  mostImproved,
  rankScores,
} from "../domain/leaderboard.js";
import type { RankedScore } from "../domain/leaderboard.js";
import { isOwnAction } from "../domain/metrics.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";
import {
  addDays,
  dayKey,
  dayKeyToDate,
  daysBetween,
  weekStart,
} from "../utils/time.js";

const PODIUM_SIZE = 3;

export interface WeekRecap {
  active: number;
  top: RankedScore[];
  helpers: RankedScore[];
  improved: string | null;
  newcomers: number;
  thanks: number;
  answers: number;
  goal: { total: number; target: number; reached: boolean } | null;
}

/** New members whose first message fell in the given days. */
async function countNewVoices(from: string, to: string): Promise<number> {
  const members = await db.user.findMany({
    where: {
      ...VISIBLE_MEMBER,
      joinedAt: { not: null },
      // One day of slack for the timezone; exact days are compared below.
      firstMessageAt: { gte: dayKeyToDate(addDays(from, -1)) },
    },
    select: { joinedAt: true, firstMessageAt: true },
  });
  return members.filter(({ joinedAt, firstMessageAt }) => {
    if (!joinedAt || !firstMessageAt) return false;
    const day = dayKey(firstMessageAt);
    return (
      day >= from &&
      day <= to &&
      daysBetween(dayKey(joinedAt), day) <= NEWCOMER_DAYS
    );
  }).length;
}

/** What the community did in the week that contains `today`, up to that day. */
export async function getWeekRecap(today: string): Promise<WeekRecap> {
  const from = weekStart(today);
  const [current, previous, newcomers, goal] = await Promise.all([
    memberTotals(from, today),
    memberTotals(addDays(from, -7), addDays(from, -1)),
    countNewVoices(from, today),
    getGoalStatus(today),
  ]);

  const top = rankScores(
    current.map(({ discordId, points }) => ({ discordId, score: points })),
  ).slice(0, PODIUM_SIZE);
  const helpers = rankScores(
    current.map(({ discordId, counts }) => ({
      discordId,
      score: helperScore(counts),
    })),
  ).slice(0, PODIUM_SIZE);

  return {
    active: current.filter(({ counts }) => isOwnAction(counts)).length,
    top,
    helpers,
    improved: mostImproved(
      current.map(({ discordId, xp }) => ({ discordId, score: xp })),
      new Map(previous.map(({ discordId, xp }) => [discordId, xp])),
      new Set([...top, ...helpers].map(({ discordId }) => discordId)),
    ),
    newcomers,
    thanks: current.reduce((sum, { counts }) => sum + counts.thanksGiven, 0),
    answers: current.reduce((sum, { counts }) => sum + counts.dailyAnswers, 0),
    goal: goal && {
      total: goal.total,
      target: goal.goal.target,
      reached: goal.goal.completedAt !== null || goal.total >= goal.goal.target,
    },
  };
}
