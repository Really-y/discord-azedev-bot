import { addDays, daysBetween, weekStart } from "../utils/time.js";

/**
 * Streaks count weeks with at least one active day, not days. A daily streak
 * resets everyone who is only around on working days, and it rewards token
 * messages. One missed week does not end a streak, and an ended one is never
 * announced as a loss.
 */
export const STREAK_MILESTONES = [2, 4, 8, 12, 26, 52] as const;
type StreakMilestone = (typeof STREAK_MILESTONES)[number];

const WEEK_DAYS = 7;
/** Weeks between two active ones before the streak starts over. */
const FORGIVEN_WEEKS = 1;

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  /** Monday of the last active week. */
  lastStreakWeek: string | null;
}

export type StreakOutcome = "unchanged" | "started" | "extended" | "restarted";

export interface StreakResult {
  state: StreakState;
  outcome: StreakOutcome;
  milestone: StreakMilestone | null;
}

/** Whole weeks without activity between the last active week and this one. */
function missedWeeks(lastWeek: string, today: string): number {
  return daysBetween(lastWeek, weekStart(today)) / WEEK_DAYS - 1;
}

export function advanceStreak(state: StreakState, today: string): StreakResult {
  const { currentStreak, longestStreak, lastStreakWeek } = state;
  let outcome: StreakOutcome = "started";
  let current = 1;
  if (lastStreakWeek && currentStreak > 0) {
    const missed = missedWeeks(lastStreakWeek, today);
    if (missed < 0) return { state, outcome: "unchanged", milestone: null };
    if (missed <= FORGIVEN_WEEKS) {
      outcome = "extended";
      current = currentStreak + 1;
    } else {
      outcome = "restarted";
    }
  }
  return {
    state: {
      currentStreak: current,
      longestStreak: Math.max(longestStreak, current),
      lastStreakWeek: weekStart(today),
    },
    outcome,
    milestone: STREAK_MILESTONES.find((weeks) => weeks === current) ?? null,
  };
}

/** The streak to display: 0 once activity would start a new one. */
export function visibleStreak(state: StreakState, today: string): number {
  const { currentStreak, lastStreakWeek } = state;
  if (!lastStreakWeek) return 0;
  return missedWeeks(lastStreakWeek, today) > FORGIVEN_WEEKS
    ? 0
    : currentStreak;
}

export function nextMilestone(current: number): number | null {
  return STREAK_MILESTONES.find((milestone) => milestone > current) ?? null;
}

/** Whether the streak would survive this week without any activity. */
export function canSkipThisWeek(state: StreakState, today: string): boolean {
  return visibleStreak(state, addDays(weekStart(today), WEEK_DAYS)) > 0;
}

/** Whether this week already counts. */
export function countsThisWeek(state: StreakState, today: string): boolean {
  return state.lastStreakWeek === weekStart(today);
}
