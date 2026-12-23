import { describe, expect, it } from "vitest";
import { buildHealth } from "../src/domain/health.js";
import { db } from "../src/services/database.js";
import { syncMembership } from "../src/services/newcomers.js";
import { addDays } from "../src/utils/time.js";

describe("startup membership sync", () => {
  it("marks departures and returns, and leaves everyone else alone", async () => {
    const joinedAt = new Date("2026-01-01T00:00:00Z");
    await db.user.createMany({
      data: [
        { discordId: "stays", username: "a", xp: 50 },
        { discordId: "left", username: "b" },
        { discordId: "returned", username: "c", leftAt: new Date() },
        { discordId: "erased", username: "", trackingOptOut: true },
      ],
    });
    await syncMembership(new Map(["stays", "returned", "stranger"].map((id) => [id, { joinedAt }])));
    const rows = Object.fromEntries((await db.user.findMany()).map((u) => [u.discordId, u]));
    expect(rows.stays).toMatchObject({ joinedAt, leftAt: null, xp: 50 });
    expect(rows.left.leftAt).toBeInstanceOf(Date);
    expect(rows.returned.leftAt).toBeNull();
    expect(rows.erased).toMatchObject({ joinedAt: null, leftAt: null });
    expect(rows.stranger).toBeUndefined();
  });
});

describe("newcomer retention", () => {
  it("counts newcomers who left as lost, not as missing data", () => {
    const today = "2026-07-08";
    const joinedDay = addDays(today, -30);
    const members = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      joinedDay,
      lastActiveDay: joinedDay,
      hasWritten: true,
      hasLeft: i >= 5,
    }));
    const report = buildHealth({
      today,
      dataStart: addDays(today, -40),
      members,
      activity: members.slice(0, 5).map(({ id }) => ({
        userId: id, day: addDays(joinedDay, 10), messages: 1, thanksGiven: 0, dailyAnswers: 0,
      })),
      firstReplies: [],
      hours: [],
      pulseAverage: "few",
    });
    expect(report.retention).toBe(0.5);
  });
});
