/**
 * What a member says they enjoy most, from the self-report quiz. It is a
 * preference for how to take part, not a personality or health assessment.
 */
export const MOTIVATION_TYPES = [
  "helper",
  "connector",
  "achiever",
  "explorer",
] as const;

export type MotivationType = (typeof MOTIVATION_TYPES)[number];

export function isMotivationType(value: unknown): value is MotivationType {
  return MOTIVATION_TYPES.includes(value as MotivationType);
}
