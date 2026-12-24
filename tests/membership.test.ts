import { afterEach, describe, expect, it, vi } from "vitest";
import { loadMembers } from "../src/events/ready.js";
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

describe("the member list at startup", () => {
  afterEach(() => vi.useRealTimers());

  it("is asked for again when Discord refuses it, without holding up the start", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    await db.user.create({ data: { discordId: "gone-while-off", username: "" } });
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error("Request with opcode 8 was rate limited"))
      .mockResolvedValue(new Map());
    await loadMembers({ members: { fetch } } as never);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(35_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.waitFor(async () => {
      const user = await db.user.findUnique({ where: { discordId: "gone-while-off" } });
      expect(user?.leftAt).toBeInstanceOf(Date);
    });
  });

  it("is given up after a few tries", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const fetch = vi.fn().mockRejectedValue(new Error("down"));
    await loadMembers({ members: { fetch } } as never);
    for (let i = 0; i < 8; i++) await vi.advanceTimersByTimeAsync(35_000);
    expect(fetch).toHaveBeenCalledTimes(5);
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
      pulse: null,
    });
    expect(report.retention).toBe(0.5);
  });
});
