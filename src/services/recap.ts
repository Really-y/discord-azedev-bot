import { db } from "./database.js";
import { getGoalStatus } from "./communityGoal.js";
import { mostAnswered } from "./dailyQuestion.js";
import { memberTotals, VISIBLE_MEMBER } from "./leaderboard.js";
import { helperScore, podium } from "../domain/leaderboard.js";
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

export interface WeekRecap {
  active: number;
  /** The daily question that most members answered. */
  question: { text: string; url: string; answers: number } | null;
  helpers: RankedScore[];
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
  const best = await mostAnswered(from, to);
  if (!best?.question.channelId || !best.question.messageId) return null;
  const { question, channelId, messageId } = best.question;
  return {
    text: question,
    url: messageUrl(guildId, channelId, messageId),
    answers: best.answers,
  };
}

/** What the community did in the week that contains `today`, up to that day. */
export async function getWeekRecap(
  guildId: string,
  today: string,
): Promise<WeekRecap> {
  const from = weekStart(today);
  const [current, newcomers, goal, question] = await Promise.all([
    memberTotals(from, today),
    countNewVoices(from, today),
    getGoalStatus(today),
    favouriteQuestion(guildId, from, today),
  ]);

  const helpers = podium(
    current
      .filter(({ celebrate }) => celebrate)
      .map(({ discordId, counts }) => ({
        discordId,
        score: helperScore(counts),
      })),
  );

  return {
    active: current.filter(({ counts }) => isOwnAction(counts)).length,
    question,
    helpers,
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
