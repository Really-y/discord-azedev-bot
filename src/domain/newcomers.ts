import { NEWCOMER_DAYS } from "../utils/constants.js";
import { addDays, dayKey, localMoment } from "../utils/time.js";

export interface Arrival {
  joinedAt: Date | null;
  firstMessageAt: Date | null;
}

/**
 * When a member first appeared: rejoining does not make them new again. Null
 * while the join date is unknown.
 */
export function memberSince({
  joinedAt,
  firstMessageAt,
}: Arrival): Date | null {
  return joinedAt && firstMessageAt && firstMessageAt < joinedAt
    ? firstMessageAt
    : joinedAt;
}

/** Who joined since then is a newcomer on this day, from morning to night. */
export function newcomersSince(day: string): Date {
  return localMoment(addDays(day, -NEWCOMER_DAYS), "00:00");
}

export function isNewcomer(member: Arrival, today = dayKey()): boolean {
  const since = memberSince(member);
  return since !== null && since >= newcomersSince(today);
}
