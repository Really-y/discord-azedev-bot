import type { CommunityGoal } from "@prisma/client";
import type { EmbedBuilder } from "discord.js";
import { db } from "./database.js";
import { memberTotals, VISIBLE_MEMBER } from "./leaderboard.js";
import { track } from "./progress.js";
import type { ProgressEvent } from "./progress.js";
import { getChannelIds } from "./settings.js";
import {
  GOAL_REWARD,
  goalTarget,
  isGoalMetric,
  nextGoalMetric,
} from "../domain/communityGoal.js";
import { progressBar } from "../domain/bars.js";
import { tGoal } from "../i18n/goal.js";
import type { Lang } from "../i18n/translate.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";
import {
  addDays,
  dayKey,
  dayKeyToDate,
  isoWeek,
  weekdayIndex,
  weekStart,
} from "../utils/time.js";

const HISTORY_WEEKS = 4;
/** With fewer, replies to them depend on whether one person writes at all. */
const MIN_NEWCOMERS = 3;

export interface Contribution {
  discordId: string;
  username: string;
  amount: number;
}

export interface GoalStatus {
  goal: CommunityGoal;
  total: number;
  contributions: Contribution[];
}

/**
 * The goal of the week that contains `day`, with its progress. None while the
 * community channel is off: nobody would be rewarded.
 */
export async function getGoalStatus(
  day: string = dayKey(),
): Promise<GoalStatus | null> {
  const { community } = await getChannelIds();
  if (!community) return null;
  const goal = await db.communityGoal.findUnique({
    where: { week: isoWeek(day) },
  });
  if (!goal) return null;
  const { metric } = goal;
  if (!isGoalMetric(metric)) return null;
  const members = await memberTotals(goal.startDay, goal.endDay);
  const contributions = members
    .map(({ discordId, username, counts }) => ({
      discordId,
      username,
      amount: counts[metric],
    }))
    .filter(({ amount }) => amount > 0);
  return {
    goal,
    total: contributions.reduce((sum, { amount }) => sum + amount, 0),
    contributions,
  };
}

export function goalEmbed(status: GoalStatus, lang: Lang): EmbedBuilder {
  const { goal, total, contributions } = status;
  const { target } = goal;
  const lines = [
    isGoalMetric(goal.metric) ? tGoal(lang, goal.metric, { target }) : "",
    tGoal(lang, "progress", {
      bar: progressBar(total, target, 15),
      total,
      target,
      contributors: contributions.length,
    }),
    tGoal(lang, goal.completedAt ? "reached" : "reward", GOAL_REWARD),
  ];
  return brandEmbed(tGoal(lang, "title"), lines.join("\n\n")).setFooter({
    text: tGoal(lang, "footer"),
  });
}

/** Creates this week's goal. Does nothing when it already exists. */
export async function ensureGoal(today: string): Promise<void> {
  const week = isoWeek(today);
  if (await db.communityGoal.findUnique({ where: { week } })) return;

  const startDay = weekStart(today);
  const newSince = dayKeyToDate(addDays(today, -NEWCOMER_DAYS));
  const [{ dailyQuestion }, previous, newcomers] = await Promise.all([
    getChannelIds(),
    db.communityGoal.findFirst({ orderBy: { startDay: "desc" } }),
    db.user.count({
      where: {
        ...VISIBLE_MEMBER,
        joinedAt: { gte: newSince },
        // Someone who wrote before that has only come back.
        OR: [{ firstMessageAt: null }, { firstMessageAt: { gte: newSince } }],
      },
    }),
  ]);
  const metric = nextGoalMetric(previous?.metric ?? null, {
    newcomers: newcomers >= MIN_NEWCOMERS,
    dailyQuestion: Boolean(dailyQuestion),
  });

  const history: number[] = [];
  for (let i = 1; i <= HISTORY_WEEKS; i++) {
    const from = addDays(startDay, -7 * i);
    const members = await memberTotals(from, addDays(from, 6));
    // A week without any data was before the bot counted, not a quiet one.
    if (members.length === 0) continue;
    history.push(members.reduce((sum, { counts }) => sum + counts[metric], 0));
  }
  const soFar = await memberTotals(startDay, today);
  const done = soFar.reduce((sum, { counts }) => sum + counts[metric], 0);
  const daysLeft = 7 - weekdayIndex(today);
  await db.communityGoal.create({
    data: {
      week,
      metric,
      target: goalTarget(metric, history, { daysLeft, done }),
      startDay,
      endDay: addDays(startDay, 6),
    },
  });
}

/** Marks the goal reached. True for exactly one caller. */
export async function claimCompletion({
  goal,
  total,
}: GoalStatus): Promise<boolean> {
  if (goal.completedAt || total < goal.target) return false;
  const { count } = await db.communityGoal.updateMany({
    where: { week: goal.week, completedAt: null },
    data: { completedAt: new Date() },
  });
  return count === 1;
}

/** Lets the next run claim it again, after the celebration could not be posted. */
export async function releaseCompletion(week: string): Promise<void> {
  await db.communityGoal.update({
    where: { week },
    data: { completedAt: null },
  });
}

/**
 * Gives every contributor the same reward once. The ledger remembers who was
 * paid, so this can run again after a restart, and members who join in after
 * the goal was reached are rewarded too.
 */
export async function rewardContributors({
  goal,
  contributions,
}: GoalStatus): Promise<{ discordId: string; events: ProgressEvent[] }[]> {
  const reason = `Community goal: ${goal.week}`;
  const paid = await db.transaction.findMany({
    where: { description: reason },
    select: { user: { select: { discordId: true } } },
  });
  const done = new Set(paid.map((row) => row.user.discordId));
  const rewarded: { discordId: string; events: ProgressEvent[] }[] = [];
  for (const { discordId, username } of contributions) {
    if (done.has(discordId)) continue;
    try {
      const events = await track({
        discordId,
        username,
        xp: GOAL_REWARD.xp,
        points: { amount: GOAL_REWARD.points, reason },
      });
      rewarded.push({ discordId, events });
    } catch (error) {
      // The next hourly run retries this member.
      logger.error("Could not reward goal contributor", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return rewarded;
}

export async function saveGoalMessage(
  week: string,
  channelId: string,
  messageId: string,
): Promise<void> {
  await db.communityGoal.update({
    where: { week },
    data: { channelId, messageId },
  });
}
