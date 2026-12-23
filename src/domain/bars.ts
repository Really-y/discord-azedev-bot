export interface Progress {
  current: number;
  target: number;
}

export function progressRatio({ current, target }: Progress): number {
  if (target <= 0) return 1;
  return Math.min(1, Math.max(0, current / target));
}

/** Any progress shows at least one block, and only a met target looks full. */
export function progressBar(
  current: number,
  target: number,
  width = 10,
): string {
  const ratio = progressRatio({ current, target });
  let filled = Math.round(ratio * width);
  if (ratio > 0) filled = Math.max(1, filled);
  if (ratio < 1) filled = Math.min(width - 1, filled);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

/** The unfinished goal closest to completion: effort rises near the finish. */
export function nearestGoal<T extends Progress>(goals: readonly T[]): T | null {
  return goals
    .filter((goal) => goal.current < goal.target)
    .reduce<T | null>(
      (best, goal) =>
        best && progressRatio(best) >= progressRatio(goal) ? best : goal,
      null,
    );
}
