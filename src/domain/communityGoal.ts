import type { ActivityMetric } from "./metrics.js";
import { weekdayIndex } from "../utils/time.js";

/** Actions that involve other people, in the order the weeks rotate. */
export const GOAL_METRICS = [
  "replies",
  "thanksGiven",
  "dailyAnswers",
  "newcomerReplies",
] as const satisfies readonly ActivityMetric[];

export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GOAL_REWARD = { points: 10, xp: 30 } as const;

/** Reachable by a handful of active members in a week. */
const MINIMUM_TARGETS: Record<GoalMetric, number> = {
  replies: 40,
  thanksGiven: 10,
  dailyAnswers: 15,
  newcomerReplies: 5,
};

const GROWTH = 1.15;
const START_HOUR = 10;
const LAST_START_WEEKDAY = 3;

export function isGoalMetric(value: string): value is GoalMetric {
  return (GOAL_METRICS as readonly string[]).includes(value);
}

/** The metric after `previous` in the rotation. */
export function nextGoalMetric(
  previous: string | null,
  hasNewcomers: boolean,
): GoalMetric {
  const start = GOAL_METRICS.findIndex((metric) => metric === previous) + 1;
  const rotation = [
    ...GOAL_METRICS.slice(start),
    ...GOAL_METRICS.slice(0, start),
  ];
  return (
    rotation.find((metric) => metric !== "newcomerReplies" || hasNewcomers) ??
    GOAL_METRICS[0]
  );
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function roundUpNicely(value: number): number {
  const step = value <= 50 ? 5 : value <= 200 ? 10 : value <= 1000 ? 50 : 100;
  return Math.ceil(value / step) * step;
}

/**
 * Slightly above a normal week. The median keeps one unusually busy or quiet
 * week from making the goal impossible or pointless.
 */
export function goalTarget(
  metric: GoalMetric,
  recentWeeks: readonly number[],
): number {
  // Rounded first: 100 * 1.15 is 114.999… in floating point.
  const stretched = Math.round(median(recentWeeks) * GROWTH * 100) / 100;
  return Math.max(MINIMUM_TARGETS[metric], roundUpNicely(stretched));
}

/** From Monday morning to Thursday: later there is too little week left. */
export function canStartGoal(day: string, hour: number): boolean {
  const weekday = weekdayIndex(day);
  if (weekday === 0) return hour >= START_HOUR;
  return weekday <= LAST_START_WEEKDAY;
}
