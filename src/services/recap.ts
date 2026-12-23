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
import { messageUrl } from "../utils/text.js";
import {
  addDays,
  dayKey,
  dayKeyToDate,
  daysBetween,
  weekStart,
} from "../utils/time.js";

const PODIUM_SIZE = 3;
/** Fewer answers than this are not a discussion worth pointing to. */
const MIN_ANSWERS = 3;

export interface WeekRecap {
  active: number;
  /** The daily question that most members answered. */
  question: { text: string; url: string; answers: number } | null;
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

/** Worth going back to: the question of the week with the most answers. */
async function favouriteQuestion(
  guildId: string,
  from: string,
  to: string,
): Promise<WeekRecap["question"]> {
  const best = await db.dailyQuestion.findFirst({
    where: {
      date: { gte: dayKeyToDate(from), lte: dayKeyToDate(to) },
      channelId: { not: null },
      messageId: { not: null },
    },
    orderBy: [{ participations: { _count: "desc" } }, { date: "desc" }],
    include: { _count: { select: { participations: true } } },
  });
  const answers = best?._count.participations ?? 0;
  if (!best?.channelId || !best.messageId || answers < MIN_ANSWERS) return null;
  return {
    text: best.question,
    url: messageUrl(guildId, best.channelId, best.messageId),
    answers,
  };
}

/** What the community did in the week that contains `today`, up to that day. */
export async function getWeekRecap(
  guildId: string,
  today: string,
): Promise<WeekRecap> {
  const from = weekStart(today);
  const [current, previous, newcomers, goal, question] = await Promise.all([
    memberTotals(from, today),
    memberTotals(addDays(from, -7), addDays(from, -1)),
    countNewVoices(from, today),
    getGoalStatus(today),
    favouriteQuestion(guildId, from, today),
  ]);

  const named = current.filter(({ celebrate }) => celebrate);
  const helpers = rankScores(
    named.map(({ discordId, counts }) => ({
      discordId,
      score: helperScore(counts),
    })),
  ).slice(0, PODIUM_SIZE);

  return {
    active: current.filter(({ counts }) => isOwnAction(counts)).length,
    question,
    helpers,
    improved: mostImproved(
      named.map(({ discordId, xp }) => ({ discordId, score: xp })),
      new Map(previous.map(({ discordId, xp }) => [discordId, xp])),
      new Set(helpers.map(({ discordId }) => discordId)),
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
