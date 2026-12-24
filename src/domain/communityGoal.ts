import { median } from "../utils/median.js";
import type { ActivityMetric } from "./metrics.js";
import { weekdayIndex } from "../utils/time.js";

/** Actions that involve other people, in the order the weeks rotate. */
export const GOAL_METRICS = [
  "replies",
  "dailyAnswers",
  "newcomerReplies",
] as const satisfies readonly ActivityMetric[];

export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GOAL_REWARD = { points: 10, xp: 30 } as const;

/** For the first weeks, when nothing is known about the server yet. */
const FIRST_TARGETS: Record<GoalMetric, number> = {
  replies: 15,
  dailyAnswers: 10,
  newcomerReplies: 3,
};

/** Below this one person meets the goal in a few minutes. */
const LOWEST_TARGETS: Record<GoalMetric, number> = {
  replies: 5,
  dailyAnswers: 5,
  newcomerReplies: 3,
};

/** Part of a normal week. Reaching it most weeks is what makes it shared. */
const SHARE_OF_NORMAL = 0.9;
const START_HOUR = 10;
const LAST_START_WEEKDAY = 3;

export function isGoalMetric(value: string): value is GoalMetric {
  return (GOAL_METRICS as readonly string[]).includes(value);
}

/** The metric after `previous` in the rotation, without impossible ones. */
export function nextGoalMetric(
  previous: string | null,
  has: { newcomers: boolean; dailyQuestion: boolean },
): GoalMetric {
  const start = GOAL_METRICS.findIndex((metric) => metric === previous) + 1;
  const rotation = [
    ...GOAL_METRICS.slice(start),
    ...GOAL_METRICS.slice(0, start),
  ];
  return (
    rotation.find(
      (metric) =>
        (metric !== "newcomerReplies" || has.newcomers) &&
        (metric !== "dailyAnswers" || has.dailyQuestion),
    ) ?? GOAL_METRICS[0]
  );
}

function roundDownNicely(value: number): number {
  const step =
    value < 10
      ? 1
      : value <= 50
        ? 5
        : value <= 200
          ? 10
          : value <= 1000
            ? 50
            : 100;
  return Math.floor(value / step) * step;
}

/**
 * Slightly below a normal week, so the goal is usually reached: a shared goal
 * that fails every week only shows people that joining in changes nothing. The
 * median keeps one unusually busy or quiet
 * week from making the goal impossible or pointless.
 */
export function goalTarget(
  metric: GoalMetric,
  recentWeeks: readonly number[],
  /** For a goal that starts later than Monday: what is left and what is done. */
  { daysLeft, done } = { daysLeft: 7, done: 0 },
): number {
  // Rounded first, so that floating point cannot take a whole step away.
  const normal = Math.round(median(recentWeeks) * SHARE_OF_NORMAL * 100) / 100;
  const week =
    recentWeeks.length === 0 ? FIRST_TARGETS[metric] : roundDownNicely(normal);
  if (daysLeft >= 7) return Math.max(LOWEST_TARGETS[metric], week);
  // On top of what is done already, or it might be reached the moment it starts.
  const rest = Math.ceil((week * daysLeft) / 7);
  return Math.max(LOWEST_TARGETS[metric], done + rest);
}

/** From Monday morning to Thursday: later there is too little week left. */
export function canStartGoal(day: string, hour: number): boolean {
  const weekday = weekdayIndex(day);
  if (weekday === 0) return hour >= START_HOUR;
  return weekday <= LAST_START_WEEKDAY;
}
