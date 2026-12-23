import {
  addDays,
  clock,
  dayKey,
  daysBetween,
  localMoment,
} from "../utils/time.js";

/** Far enough for people to plan, close enough to help this week. */
const DAYS_AHEAD = 3;
export const MAX_DAYS_AHEAD = 60;
/** Used while there are too few messages to know the liveliest hour. */
const EVENING_HOUR = 20;

export const SESSION_MINUTES = 60;

export interface SessionTime {
  /** "DD.MM.YYYY" */
  date: string;
  /** "HH:MM" */
  time: string;
}

export type TimeProblem = "date" | "time" | "past" | "far";

export function suggestTime(
  today: string,
  bestHour: number | null,
): SessionTime {
  const day = addDays(today, DAYS_AHEAD);
  return {
    date: day.split("-").reverse().join("."),
    time: clock(bestHour ?? EVENING_HOUR),
  };
}

/** The day key of "DD.MM.YYYY", null for anything else, 30.02 included. */
function parseDay(text: string): string | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  const key = new Date(Date.UTC(year, month - 1, day))
    .toISOString()
    .slice(0, 10);
  const typed = [year, month, day].map((part) => String(part).padStart(2, "0"));
  return key === typed.join("-") ? key : null;
}

/** When the session starts, or what is wrong with the entered time. */
export function parseStart(
  { date, time }: SessionTime,
  now: Date,
): Date | TimeProblem {
  const day = parseDay(date);
  if (!day) return "date";
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  if (!match) return "time";
  const start = localMoment(day, `${match[1].padStart(2, "0")}:${match[2]}`);
  if (start <= now) return "past";
  return daysBetween(dayKey(now), day) > MAX_DAYS_AHEAD ? "far" : start;
}
