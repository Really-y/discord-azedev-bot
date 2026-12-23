import type { MetricCounts } from "./metrics.js";

export interface AchievementStats {
  totals: MetricCounts;
  longestStreak: number;
  level: number;
  coffeeChats: number;
}

export interface AchievementDefinition {
  key: string;
  emoji: string;
  points: number;
  target: number;
  value: (stats: AchievementStats) => number;
}

export const ACHIEVEMENTS = [
  {
    key: "first_words",
    emoji: "🌱",
    points: 5,
    target: 1,
    value: (s) => s.totals.messages,
  },
  {
    key: "first_answer",
    emoji: "💡",
    points: 5,
    target: 1,
    value: (s) => s.totals.dailyAnswers,
  },
  {
    key: "thinker",
    emoji: "🧠",
    points: 25,
    target: 10,
    value: (s) => s.totals.dailyAnswers,
  },
  {
    key: "philosopher",
    emoji: "🦉",
    points: 75,
    target: 50,
    value: (s) => s.totals.dailyAnswers,
  },
  {
    key: "grateful",
    emoji: "🙏",
    points: 10,
    target: 5,
    value: (s) => s.totals.thanksGiven,
  },
  {
    key: "helping_hand",
    emoji: "🤝",
    points: 15,
    target: 5,
    value: (s) => s.totals.thanksReceived,
  },
  {
    key: "mentor",
    emoji: "🎓",
    points: 60,
    target: 25,
    value: (s) => s.totals.thanksReceived,
  },
  {
    key: "good_listener",
    emoji: "👂",
    points: 15,
    target: 50,
    value: (s) => s.totals.replies,
  },
  {
    key: "conversationalist",
    emoji: "💬",
    points: 40,
    target: 250,
    value: (s) => s.totals.replies,
  },
  {
    key: "greeter",
    emoji: "👋",
    points: 20,
    target: 3,
    value: (s) => s.totals.newcomerReplies,
  },
  {
    key: "host",
    emoji: "🏡",
    points: 60,
    target: 20,
    value: (s) => s.totals.newcomerReplies,
  },
  {
    key: "voice_regular",
    emoji: "🎙️",
    points: 30,
    target: 300,
    value: (s) => s.totals.voiceMinutes,
  },
  {
    key: "first_coffee",
    emoji: "☕",
    points: 15,
    target: 1,
    value: (s) => s.coffeeChats,
  },
  {
    key: "coffee_lover",
    emoji: "🫖",
    points: 50,
    target: 5,
    value: (s) => s.coffeeChats,
  },
  {
    key: "quest_10",
    emoji: "🎯",
    points: 20,
    target: 10,
    value: (s) => s.totals.questsCompleted,
  },
  {
    key: "quest_100",
    emoji: "🏹",
    points: 100,
    target: 100,
    value: (s) => s.totals.questsCompleted,
  },
  {
    key: "month_streak",
    emoji: "🔥",
    points: 20,
    target: 4,
    value: (s) => s.longestStreak,
  },
  {
    key: "season_streak",
    emoji: "🌋",
    points: 80,
    target: 12,
    value: (s) => s.longestStreak,
  },
  { key: "level_5", emoji: "⭐", points: 25, target: 5, value: (s) => s.level },
  {
    key: "level_10",
    emoji: "🌟",
    points: 60,
    target: 10,
    value: (s) => s.level,
  },
] as const satisfies readonly AchievementDefinition[];

export type AchievementKey = (typeof ACHIEVEMENTS)[number]["key"];

export function achievementByKey(
  key: string,
): AchievementDefinition | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.key === key);
}

export function newlyEarned(
  stats: AchievementStats,
  owned: ReadonlySet<string>,
): AchievementDefinition[] {
  return ACHIEVEMENTS.filter(
    (achievement) =>
      !owned.has(achievement.key) &&
      achievement.value(stats) >= achievement.target,
  );
}

/** The unearned achievements a member is closest to, nearest first. */
export function closestAchievements(
  stats: AchievementStats,
  owned: ReadonlySet<string>,
  limit: number,
): { achievement: AchievementDefinition; current: number }[] {
  return ACHIEVEMENTS.filter((achievement) => !owned.has(achievement.key))
    .map((achievement: AchievementDefinition) => ({
      achievement,
      current: Math.min(achievement.value(stats), achievement.target),
    }))
    .sort(
      (a, b) =>
        b.current / b.achievement.target - a.current / a.achievement.target,
    )
    .slice(0, limit);
}
