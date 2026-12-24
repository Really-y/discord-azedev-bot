/** Counter columns of DailyActivity that member actions can increase. */
export const ACTIVITY_METRICS = [
  "messages",
  "replies",
  "peopleReached",
  "channelsUsed",
  "reactionsGiven",
  "thanksGiven",
  "thanksReceived",
  "newcomerReplies",
  "questionsAnswered",
  "dailyAnswers",
  "voiceMinutes",
  "questsCompleted",
] as const;

export type ActivityMetric = (typeof ACTIVITY_METRICS)[number];

export type MetricCounts = Record<ActivityMetric, number>;

export type MetricDelta = Partial<MetricCounts>;

export function emptyCounts(): MetricCounts {
  return Object.fromEntries(
    ACTIVITY_METRICS.map((metric) => [metric, 0]),
  ) as MetricCounts;
}

/**
 * Things a member did. Being thanked is something that happened to them, so it
 * must not keep a streak alive or count as their activity.
 */
export function isOwnAction(delta: MetricDelta): boolean {
  return ACTIVITY_METRICS.some(
    (metric) =>
      metric !== "thanksReceived" &&
      metric !== "questsCompleted" &&
      (delta[metric] ?? 0) > 0,
  );
}
