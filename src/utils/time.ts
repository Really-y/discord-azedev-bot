import { TIMEZONE } from "./constants.js";

const DAY_MS = 86_400_000;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIMEZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

/** "YYYY-MM-DD HH:MM", the way Swedish writes it. */
const momentFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIMEZONE,
  dateStyle: "short",
  timeStyle: "short",
});

/** Calendar day in the community timezone, as "YYYY-MM-DD". */
export function dayKey(date: Date = new Date()): string {
  return dayFormatter.format(date);
}

/** Hour of day (0-23) in the community timezone. */
export function localHour(date: Date = new Date()): number {
  return parseInt(hourFormatter.format(date), 10);
}

/** The moment when clocks in the community timezone show this day and "HH:MM". */
export function localMoment(day: string, time: string): Date {
  const wanted = Date.parse(`${day}T${time}Z`);
  const offset = (at: number) =>
    Date.parse(`${momentFormatter.format(at).replace(" ", "T")}Z`) - at;
  // The second round only matters next to a clock change, in zones that have one.
  return new Date(wanted - offset(wanted - offset(wanted)));
}

/** UTC midnight of a day key. Used for DateTime columns that mean "a day". */
export function dayKeyToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function addDays(day: string, amount: number): string {
  return new Date(dayKeyToDate(day).getTime() + amount * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (dayKeyToDate(to).getTime() - dayKeyToDate(from).getTime()) / DAY_MS,
  );
}

/** Day of week of a day key, Monday = 0 … Sunday = 6. */
export function weekdayIndex(day: string): number {
  return (dayKeyToDate(day).getUTCDay() + 6) % 7;
}

/** Monday of the week that contains `day`. */
export function weekStart(day: string): string {
  return addDays(day, -weekdayIndex(day));
}

/** Goes up by one every Monday, for whatever takes turns by week. */
export function weekNumber(day: string): number {
  return daysBetween("1970-01-05", weekStart(day)) / 7;
}

/** ISO week id such as "2026-W28". */
export function isoWeek(day: string): string {
  const thursday = addDays(weekStart(day), 3);
  const year = thursday.slice(0, 4);
  const week = 1 + Math.floor(daysBetween(`${year}-01-01`, thursday) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** An hour of the day as shown to people: 9 is "09:00", and so is 33. */
export function clock(hour: number): string {
  return `${String(hour % 24).padStart(2, "0")}:00`;
}
