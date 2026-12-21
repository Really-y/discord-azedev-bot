import { TIMEZONE } from "./constants";

/**
 * Returns the calendar date (as seen in `timeZone`) of `date`,
 * represented as a Date at 00:00 UTC of that calendar day.
 *
 * This gives a stable "day key" regardless of the server's own timezone,
 * so 01:00 in Baku is always counted as the Baku day, not yesterday in UTC.
 */
export function localDayKey(date: Date = new Date(), timeZone: string = TIMEZONE): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string): number =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

/** Human-friendly date for embeds, e.g. "21.12.2026". */
export function formatDayKey(dayKey: Date): string {
  const d = String(dayKey.getUTCDate()).padStart(2, "0");
  const m = String(dayKey.getUTCMonth() + 1).padStart(2, "0");
  return `${d}.${m}.${dayKey.getUTCFullYear()}`;
}

export function daysAgo(days: number, from: Date = new Date()): Date {
  return new Date(from.getTime() - days * 86_400_000);
}

/** Discord relative timestamp markup, e.g. "in 3 hours". */
export function discordRelative(date: Date): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:R>`;
}
