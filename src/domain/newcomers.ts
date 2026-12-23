import { NEWCOMER_DAYS } from "../utils/constants.js";

const DAY_MS = 86_400_000;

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

export function isNewcomer(member: Arrival, now: number = Date.now()): boolean {
  const since = memberSince(member);
  return since !== null && now - since.getTime() <= NEWCOMER_DAYS * DAY_MS;
}
