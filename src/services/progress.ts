import type { User } from "@prisma/client";
import { db } from "./database.js";
import { awardXp } from "./gamification.js";
import { awardPoints, ensureUser } from "./points.js";
import { loadQuestFit } from "./questFit.js";
import {
  ALL_QUESTS_BONUS,
  QUEST_SLOTS,
  pickQuest,
  pickQuests,
  questByKey,
  questProgress,
} from "../domain/quests.js";
import type { QuestDefinition, QuestSlot } from "../domain/quests.js";
import { newlyEarned } from "../domain/achievements.js";
import type { AchievementStats } from "../domain/achievements.js";
import {
  ACTIVITY_METRICS,
  emptyCounts,
  isOwnAction,
} from "../domain/metrics.js";
import type { MetricCounts, MetricDelta } from "../domain/metrics.js";
import { isMotivationType } from "../domain/motivation.js";
import { advanceStreak } from "../domain/streak.js";
import type { StreakOutcome } from "../domain/streak.js";
import {
  DAILY_PASSIVE_XP_CAP,
  STREAK_MILESTONE_POINTS,
} from "../utils/constants.js";
import { withLock } from "../utils/lock.js";
import { dayKey } from "../utils/time.js";

/** Something worth telling the member about. */
export type ProgressEvent =
  | { type: "level_up"; level: number }
  | {
      type: "streak";
      outcome: Exclude<StreakOutcome, "unchanged">;
      days: number;
      milestone: number | null;
      points: number;
      freezeEarned: boolean;
    }
  | { type: "quest"; key: string; points: number; xp: number }
  | { type: "all_quests"; points: number; xp: number }
  | { type: "achievement"; key: string; emoji: string; points: number };

export interface TrackInput {
  discordId: string;
  username: string;
  /** Counters to add for today. */
  metrics?: MetricDelta;
  /** XP that ignores the daily cap (answers, thanks, coffee). */
  xp?: number;
  /** Message and voice XP, limited by DAILY_PASSIVE_XP_CAP. */
  passiveXp?: number;
  /** AzC Points, with the ledger description. */
  points?: { amount: number; reason: string };
}

export interface QuestView {
  quest: QuestDefinition;
  slot: QuestSlot;
  current: number;
  target: number;
  completed: boolean;
}

function toCounts(row: Partial<MetricCounts> | null): MetricCounts {
  const counts = emptyCounts();
  if (!row) return counts;
  for (const metric of ACTIVITY_METRICS) counts[metric] = row[metric] ?? 0;
  return counts;
}

/**
 * Runs `task` while no other progress write for this member can happen. Do not
 * call `track` inside it.
 */
export function withMemberLock<T>(
  discordId: string,
  task: () => Promise<T>,
): Promise<T> {
  return withLock(`member:${discordId}`, task);
}

/** Members who asked the bot to forget them. Nothing may be recorded. */
export async function isOptedOut(discordId: string): Promise<boolean> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: { trackingOptOut: true },
  });
  return user?.trackingOptOut ?? false;
}

/**
 * The single entry point for "a member did something". Updates counters, XP,
 * points, streak, quests and achievements, and returns what to celebrate.
 * Members who opted out of tracking are ignored.
 */
export function track(input: TrackInput): Promise<ProgressEvent[]> {
  return withMemberLock(input.discordId, () => trackLocked(input));
}

async function trackLocked(input: TrackInput): Promise<ProgressEvent[]> {
  const { discordId, username, metrics = {} } = input;
  if (await isOptedOut(discordId)) return [];
  await ensureUser(discordId, username);
  const user = await db.user.findUniqueOrThrow({ where: { discordId } });

  const today = dayKey();
  const active = isOwnAction(metrics);
  const events: ProgressEvent[] = [];
  let xp = input.xp ?? 0;
  let points = 0;

  const increments = Object.fromEntries(
    ACTIVITY_METRICS.filter((metric) => metrics[metric]).map((metric) => [
      metric,
      { increment: metrics[metric] },
    ]),
  );
  const activity = await db.dailyActivity.upsert({
    where: { userId_day: { userId: user.id, day: today } },
    update: increments,
    create: { userId: user.id, day: today, ...metrics },
  });

  const passiveXp = Math.min(
    input.passiveXp ?? 0,
    Math.max(0, DAILY_PASSIVE_XP_CAP - activity.messageXp),
  );
  xp += passiveXp;

  if (input.points && input.points.amount > 0) {
    await awardPoints(discordId, input.points.amount, input.points.reason);
    points += input.points.amount;
  }

  if (active) {
    const streak = advanceStreak(user, today);
    if (streak.outcome !== "unchanged") {
      const bonus = streak.milestone
        ? (STREAK_MILESTONE_POINTS[streak.milestone] ?? 0)
        : 0;
      if (bonus > 0) {
        await awardPoints(discordId, bonus, `Streak: ${streak.milestone} days`);
        points += bonus;
      }
      events.push({
        type: "streak",
        outcome: streak.outcome,
        days: streak.state.currentStreak,
        milestone: streak.milestone,
        points: bonus,
        freezeEarned: streak.freezeEarned,
      });
    }
    await db.user.update({
      where: { discordId },
      data: { ...streakColumns(streak.state), lastActive: new Date(), reminderCount: 0 },
    });

    const quests = await completeQuests(user, today, toCounts(activity));
    events.push(...quests.events);
    xp += quests.xp;
    points += quests.points;
  }

  // Level first: some achievements depend on the level reached just now.
  if (xp > 0) {
    const { leveledUp, newLevel } = await awardXp(discordId, username, xp);
    if (leveledUp) events.push({ type: "level_up", level: newLevel });
  }

  for (const achievement of await grantAchievements(user.id)) {
    await awardPoints(
      discordId,
      achievement.points,
      `Achievement: ${achievement.key}`,
    );
    points += achievement.points;
    events.push({ type: "achievement", ...achievement });
  }

  if (xp > 0 || points > 0) {
    await db.dailyActivity.update({
      where: { id: activity.id },
      data: {
        messageXp: { increment: passiveXp },
        xpEarned: { increment: xp },
        pointsEarned: { increment: points },
      },
    });
  }

  return events;
}

function streakColumns(state: {
  currentStreak: number;
  longestStreak: number;
  lastStreakDay: string | null;
  streakFreezes: number;
}) {
  return {
    currentStreak: state.currentStreak,
    longestStreak: state.longestStreak,
    lastStreakDay: state.lastStreakDay,
    streakFreezes: state.streakFreezes,
  };
}

type QuestMember = Pick<User, "id" | "discordId" | "motivationType" | "joinedAt">;

async function ensureQuests(user: QuestMember, day: string) {
  const { id: userId, discordId, motivationType } = user;
  const existing = await db.userQuest.findMany({
    where: { userId, day },
    orderBy: { slot: "asc" },
  });
  const missing = QUEST_SLOTS.filter(
    (slot) => !existing.some((quest) => quest.slot === slot),
  );
  if (missing.length === 0) return existing;

  const motivation = isMotivationType(motivationType) ? motivationType : null;
  await db.userQuest.createMany({
    data: pickQuests(
      `${discordId}:${day}`,
      missing,
      motivation,
      await loadQuestFit(user, day),
    ).map(({ slot, key }) => ({ userId, day, slot, questKey: key })),
  });
  return db.userQuest.findMany({
    where: { userId, day },
    orderBy: { slot: "asc" },
  });
}

async function completeQuests(
  user: QuestMember,
  day: string,
  counts: MetricCounts,
): Promise<{ events: ProgressEvent[]; xp: number; points: number }> {
  const { id: userId, discordId } = user;
  const events: ProgressEvent[] = [];
  let xp = 0;
  let points = 0;
  const rows = await ensureQuests(user, day);
  let completedNow = 0;

  for (const row of rows) {
    const quest = questByKey(row.questKey);
    if (!quest || row.completedAt || !questProgress(quest, counts).done) {
      continue;
    }
    await db.userQuest.update({
      where: { id: row.id },
      data: { completedAt: new Date() },
    });
    await awardPoints(discordId, quest.points, `Quest: ${quest.key}`);
    completedNow += 1;
    xp += quest.xp;
    points += quest.points;
    events.push({
      type: "quest",
      key: quest.key,
      points: quest.points,
      xp: quest.xp,
    });
  }

  if (completedNow > 0) {
    await db.dailyActivity.update({
      where: { userId_day: { userId, day } },
      data: { questsCompleted: { increment: completedNow } },
    });
    const alreadyDone = rows.filter((row) => row.completedAt).length;
    if (alreadyDone + completedNow === rows.length) {
      await awardPoints(
        discordId,
        ALL_QUESTS_BONUS.points,
        "All daily quests completed",
      );
      xp += ALL_QUESTS_BONUS.xp;
      points += ALL_QUESTS_BONUS.points;
      events.push({ type: "all_quests", ...ALL_QUESTS_BONUS });
    }
  }
  return { events, xp, points };
}

async function grantAchievements(
  userId: string,
): Promise<{ key: string; emoji: string; points: number }[]> {
  const [stats, owned] = await Promise.all([
    getAchievementStats(userId),
    db.userAchievement.findMany({ where: { userId }, select: { key: true } }),
  ]);
  const earned = newlyEarned(stats, new Set(owned.map((row) => row.key)));
  if (earned.length === 0) return [];
  await db.userAchievement.createMany({
    data: earned.map((achievement) => ({ userId, key: achievement.key })),
  });
  return earned.map(({ key, emoji, points }) => ({ key, emoji, points }));
}

export async function getAchievementStats(
  userId: string,
): Promise<AchievementStats> {
  const sumSelect = Object.fromEntries(
    ACTIVITY_METRICS.map((metric) => [metric, true]),
  ) as Record<(typeof ACTIVITY_METRICS)[number], true>;
  const [user, totals, coffeeChats] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId } }),
    db.dailyActivity.aggregate({ where: { userId }, _sum: sumSelect }),
    db.coffeePair.count({
      where: {
        completedAt: { not: null },
        OR: [{ user1Id: userId }, { user2Id: userId }],
      },
    }),
  ]);
  const counts = emptyCounts();
  for (const metric of ACTIVITY_METRICS) {
    counts[metric] = totals._sum[metric] ?? 0;
  }
  return {
    totals: counts,
    longestStreak: user.longestStreak,
    level: user.level,
    coffeeChats,
  };
}

/** Today's three quests with progress, creating them when needed. */
export async function getTodayQuests(
  discordId: string,
  username: string,
): Promise<{ quests: QuestView[]; canReroll: boolean }> {
  return withMemberLock(discordId, async () => {
    await ensureUser(discordId, username);
    const user = await db.user.findUniqueOrThrow({ where: { discordId } });
    const day = dayKey();
    const [rows, activity] = await Promise.all([
      ensureQuests(user, day),
      db.dailyActivity.findUnique({
        where: { userId_day: { userId: user.id, day } },
      }),
    ]);
    const counts = toCounts(activity);
    const quests = rows.flatMap((row): QuestView[] => {
      const quest = questByKey(row.questKey);
      if (!quest) return [];
      const { current, target } = questProgress(quest, counts);
      return [
        {
          quest,
          slot: row.slot as QuestSlot,
          current,
          target,
          completed: row.completedAt !== null,
        },
      ];
    });
    return {
      quests,
      canReroll:
        !rows.some((row) => row.rerolled) &&
        quests.some((view) => !view.completed),
    };
  });
}

export type RerollResult = "ok" | "already_used" | "completed" | "missing";

/**
 * Swaps one unfinished quest, once per day. The replacement is never one the
 * member has already met today, otherwise a reroll would be a free reward.
 */
export async function rerollQuest(
  discordId: string,
  slot: QuestSlot,
): Promise<RerollResult> {
  return withMemberLock(discordId, async () => {
    const user = await db.user.findUnique({ where: { discordId } });
    if (!user) return "missing";
    const day = dayKey();
    const rows = await db.userQuest.findMany({
      where: { userId: user.id, day },
    });
    const row = rows.find((quest) => quest.slot === slot);
    if (!row) return "missing";
    if (row.completedAt) return "completed";
    if (rows.some((quest) => quest.rerolled)) return "already_used";

    const activity = await db.dailyActivity.findUnique({
      where: { userId_day: { userId: user.id, day } },
    });
    const counts = toCounts(activity);
    const fit = await loadQuestFit(user, day);
    const tried = [row.questKey];
    const pick = () =>
      pickQuest(`${discordId}:${day}:reroll`, slot, null, fit, tried);
    let next = pick();
    while (questProgress(next, counts).done && !tried.includes(next.key)) {
      tried.push(next.key);
      next = pick();
    }
    if (tried.includes(next.key)) return "missing";
    await db.userQuest.update({
      where: { id: row.id },
      data: { questKey: next.key, rerolled: true },
    });
    return "ok";
  });
}

/** Adds to the anonymous hourly histogram. */
export async function recordHour(day: string, hour: number): Promise<void> {
  await db.hourlyActivity.upsert({
    where: { day_hour: { day, hour } },
    update: { messages: { increment: 1 } },
    create: { day, hour, messages: 1 },
  });
}
