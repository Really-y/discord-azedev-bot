import { MIN_GROUP_SIZE } from "./health.js";
import { addDays, daysBetween, weekStart } from "../utils/time.js";

/**
 * One question a week, in this order. The first three are the needs from
 * Self-Determination Theory; the rest cover what usually stops people from
 * writing in a technical community.
 */
export const PULSE_DIMENSIONS = [
  "belonging",
  "competence",
  "autonomy",
  "energy",
  "safety",
  "usefulness",
] as const;
export type PulseDimension = (typeof PULSE_DIMENSIONS)[number];

export const PULSE_SCORES = [1, 2, 3, 4, 5] as const;

/**
 * Tuesday 12:00 to Thursday 12:00, community time. Monday already has the new
 * goal and the health report.
 */
const PULSE_HOUR = 12;
const CLOSE_AFTER_DAYS = 3;
/** After downtime a pulse may still open until a day before it closes. */
const LATE_OPEN_HOURS = { from: 9, to: 21 };

/**
 * How far single answers usually lie from the average on a five-point scale.
 * An average of eight answers moves by about 0.35 without anything changing.
 */
const TYPICAL_SPREAD = 1;

export function isPulseDimension(value: unknown): value is PulseDimension {
  return PULSE_DIMENSIONS.includes(value as PulseDimension);
}

export function nextDimension(last: string | null): PulseDimension {
  const index = PULSE_DIMENSIONS.indexOf(last as PulseDimension);
  return PULSE_DIMENSIONS[(index + 1) % PULSE_DIMENSIONS.length];
}

export function canOpenPulse(day: string, hour: number): boolean {
  const weekday = daysBetween(weekStart(day), day);
  return (
    (weekday === 1 && hour >= PULSE_HOUR && hour < LATE_OPEN_HOURS.to) ||
    (weekday === 2 && hour >= LATE_OPEN_HOURS.from && hour < PULSE_HOUR)
  );
}

/** Whether a pulse opened on `openedDay` has passed its Thursday 12:00. */
export function isPulseOver(
  openedDay: string,
  day: string,
  hour: number,
): boolean {
  const closeDay = addDays(weekStart(openedDay), CLOSE_AFTER_DAYS);
  return day > closeDay || (day === closeDay && hour >= PULSE_HOUR);
}

/**
 * The exact average and how the votes are spread are only published from here
 * on: with fewer votes, whoever knows most of them could work out the rest.
 */
export const MIN_VOTES_FOR_SPLIT = 2 * MIN_GROUP_SIZE;

export type PulseLevel = "low" | "medium" | "high";

export function pulseLevel(average: number): PulseLevel {
  return average <= 2.5 ? "low" : average >= 3.5 ? "high" : "medium";
}

export interface PulseResult {
  votes: number;
  average: number;
  /** Votes for each score, lowest score first. */
  distribution: number[];
}

/** Null when so few people voted that a result could expose someone. */
export function summarisePulse(scores: readonly number[]): PulseResult | null {
  if (scores.length < MIN_GROUP_SIZE) return null;
  return {
    votes: scores.length,
    average: scores.reduce((total, score) => total + score, 0) / scores.length,
    distribution: PULSE_SCORES.map(
      (value) => scores.filter((score) => score === value).length,
    ),
  };
}

/** Two standard errors: smaller differences between two polls are chance. */
export function pulseNoise(votes: number, votesBefore: number): number {
  return 2 * TYPICAL_SPREAD * Math.sqrt(1 / votes + 1 / votesBefore);
}

export function comparePulse(
  now: Pick<PulseResult, "average" | "votes">,
  before: Pick<PulseResult, "average" | "votes">,
): "up" | "down" | "same" {
  const change = now.average - before.average;
  if (Math.abs(change) < pulseNoise(now.votes, before.votes)) return "same";
  return change > 0 ? "up" : "down";
}
