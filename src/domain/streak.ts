import { daysBetween } from "../utils/time.js";

/**
 * Streak rules.
 *
 * Broken streaks demotivate people more than unbroken ones motivate them, and
 * the effect shrinks when a streak can be repaired. So a freeze is spent
 * automatically for each missed day, and a restart is never announced as a loss.
 */
export const MAX_FREEZES = 2;
export const FREEZE_EVERY_DAYS = 7;
export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365] as const;

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  lastStreakDay: string | null;
  streakFreezes: number;
}

export type StreakOutcome =
  | "unchanged"
  | "started"
  | "extended"
  | "saved"
  | "restarted";

export interface StreakResult {
  state: StreakState;
  outcome: StreakOutcome;
  freezesUsed: number;
  freezeEarned: boolean;
  milestone: number | null;
}

export function advanceStreak(state: StreakState, today: string): StreakResult {
  const unchanged: StreakResult = {
    state,
    outcome: "unchanged",
    freezesUsed: 0,
    freezeEarned: false,
    milestone: null,
  };

  let outcome: StreakOutcome;
  let current: number;
  let freezes = state.streakFreezes;
  let freezesUsed = 0;

  if (!state.lastStreakDay || state.currentStreak === 0) {
    outcome = "started";
    current = 1;
  } else {
    const gap = daysBetween(state.lastStreakDay, today);
    if (gap <= 0) return unchanged;
    const missed = gap - 1;
    if (missed === 0) {
      outcome = "extended";
      current = state.currentStreak + 1;
    } else if (missed <= freezes) {
      outcome = "saved";
      freezesUsed = missed;
      freezes -= missed;
      current = state.currentStreak + 1;
    } else {
      outcome = "restarted";
      current = 1;
    }
  }

  const freezeEarned =
    current % FREEZE_EVERY_DAYS === 0 && freezes < MAX_FREEZES;
  if (freezeEarned) freezes += 1;

  return {
    state: {
      currentStreak: current,
      longestStreak: Math.max(state.longestStreak, current),
      lastStreakDay: today,
      streakFreezes: freezes,
    },
    outcome,
    freezesUsed,
    freezeEarned,
    milestone:
      STREAK_MILESTONES.find((milestone) => milestone === current) ?? null,
  };
}

/** The streak to display: 0 once it can no longer be saved by freezes. */
export function visibleStreak(state: StreakState, today: string): number {
  if (!state.lastStreakDay) return 0;
  const missed = daysBetween(state.lastStreakDay, today) - 1;
  return missed > state.streakFreezes ? 0 : state.currentStreak;
}

export function nextMilestone(current: number): number | null {
  return STREAK_MILESTONES.find((milestone) => milestone > current) ?? null;
}

/** True when today still needs an action to keep the streak going. */
export function needsActionToday(state: StreakState, today: string): boolean {
  return state.lastStreakDay !== today && visibleStreak(state, today) > 0;
}
