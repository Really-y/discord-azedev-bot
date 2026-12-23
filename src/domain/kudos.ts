import { createHmac } from "node:crypto";

export const THANKS_PER_DAY = 5;
/** Thanks that pay the receiver each day. */
export const REWARDED_THANKS_PER_DAY = 3;
export const THANKS_REASON_MAX = 200;

export const THANKS_CATEGORIES = [
  "helped",
  "taught",
  "inspired",
  "teamwork",
] as const;

export type ThanksCategory = (typeof THANKS_CATEGORIES)[number];

export type ThanksRefusal =
  | "self"
  | "bot"
  | "not_member"
  | "same_person"
  | "daily_limit";

export function isThanksCategory(value: unknown): value is ThanksCategory {
  return THANKS_CATEGORIES.includes(value as ThanksCategory);
}

/** Why this pair can never exchange thanks, whatever the day. */
export function checkRecipient(
  giverId: string,
  receiver: { id: string; bot: boolean; isMember: boolean },
): ThanksRefusal | null {
  if (receiver.id === giverId) return "self";
  if (receiver.bot) return "bot";
  if (!receiver.isMember) return "not_member";
  return null;
}

export function checkLimits(input: {
  givenToday: number;
  alreadyThanked: boolean;
}): ThanksRefusal | null {
  if (input.alreadyThanked) return "same_person";
  if (input.givenToday >= THANKS_PER_DAY) return "daily_limit";
  return null;
}

/**
 * Identifies "this giver thanked this receiver on this day" without naming the
 * giver. Keyed, because Discord IDs are few enough to try them all against a
 * plain hash.
 */
export function thanksFingerprint(
  secret: string,
  day: string,
  giverId: string,
  receiverId: string,
): string {
  return createHmac("sha256", secret)
    .update(`${day}:${giverId}:${receiverId}`)
    .digest("hex")
    .slice(0, 16);
}
