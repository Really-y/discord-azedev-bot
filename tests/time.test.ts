import { describe, expect, it } from "vitest";
import { addDays, dayKey, daysBetween, isoWeek, localHour, weekStart } from "../src/utils/time.js";

describe("time", () => {
  it("uses Baku days, not UTC days", () => {
    const lateUtc = new Date("2026-07-08T21:30:00Z");
    expect(dayKey(lateUtc)).toBe("2026-07-09");
    expect(localHour(lateUtc)).toBe(1);
  });

  it("counts days across a month and a leap day", () => {
    expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-01-02", "2026-01-01")).toBe(-1);
  });

  it("matches ISO weeks at year boundaries", () => {
    expect(isoWeek("2026-07-08")).toBe("2026-W28");
    expect(isoWeek("2027-01-01")).toBe("2026-W53");
    expect(isoWeek("2024-12-30")).toBe("2025-W01");
    expect(isoWeek("2026-01-01")).toBe("2026-W01");
    expect(weekStart("2026-07-08")).toBe("2026-07-06");
  });
});
