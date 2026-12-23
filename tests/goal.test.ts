import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goalCommand } from "../src/commands/goal.js";
import { runCommunityGoal } from "../src/cron/communityGoal.js";
import {
  canStartGoal,
  goalTarget,
  nextGoalMetric,
} from "../src/domain/communityGoal.js";
import { db } from "../src/services/database.js";
import { track } from "../src/services/progress.js";
import { setSetting, SETTING_KEYS } from "../src/services/settings.js";
import { fakeChannel, fakeGuild, fakeInteraction } from "./helpers/discord.js";

function setup() {
  const channel = fakeChannel("community");
  const edit = vi.fn(async () => ({}));
  channel.guild = fakeGuild();
  channel.messages.fetch = vi.fn(async () => ({ edit }));
  const client = { channels: { fetch: async () => channel } } as never;
  return { channel, edit, tick: () => runCommunityGoal(client) };
}

/** Local time in Baku (UTC+4). */
const at = (day: string, time: string) => vi.setSystemTime(new Date(`${day}T${time}:00+04:00`));
const answer = (id: string, dailyAnswers = 1) =>
  track({ discordId: id, username: id, metrics: { dailyAnswers } });
const goalRewards = (discordId: string) =>
  db.transaction.count({ where: { user: { discordId }, description: { startsWith: "Community goal" } } });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-07-06", "09:30"); // Monday
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await db.communityGoal.deleteMany();
  await setSetting(SETTING_KEYS.communityChannelId, "community");
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

/** Last week's goal was "replies", so this week's is "dailyAnswers" (10). */
const previousGoal = () =>
  db.communityGoal.create({
    data: { week: "2026-W27", metric: "replies", target: 10, startDay: "2026-06-29", endDay: "2026-07-05" },
  });

describe("goal rules", () => {
  it("rotates, skipping newcomers when there are none", () => {
    expect(nextGoalMetric(null, true)).toBe("replies");
    expect(nextGoalMetric("dailyAnswers", true)).toBe("newcomerReplies");
    expect(nextGoalMetric("dailyAnswers", false)).toBe("replies");
    expect(nextGoalMetric("newcomerReplies", true)).toBe("replies");
  });

  it("sets targets a little below a normal week", () => {
    expect(goalTarget("replies", [])).toBe(20);
    expect(goalTarget("replies", [100, 100, 100, 5000])).toBe(90);
    expect(goalTarget("replies", [400, 500])).toBe(400);
    expect(goalTarget("replies", [8])).toBe(7);
    expect(goalTarget("newcomerReplies", [1])).toBe(3);
  });

  it("starts between Monday morning and Thursday", () => {
    expect(canStartGoal("2026-07-06", 9)).toBe(false);
    expect(canStartGoal("2026-07-06", 10)).toBe(true);
    expect(canStartGoal("2026-07-09", 0)).toBe(true);
    expect(canStartGoal("2026-07-10", 0)).toBe(false);
  });
});

describe("weekly run", () => {
  it("is off without a channel", async () => {
    await setSetting(SETTING_KEYS.communityChannelId, "");
    at("2026-07-06", "10:30");
    const { channel, tick } = setup();
    await tick();
    expect(channel.sent).toHaveLength(0);
    expect(await db.communityGoal.count()).toBe(0);
  });

  it("posts once, edits only on change, and pays everyone once", async () => {
    await previousGoal();
    const { channel, edit, tick } = setup();
    await tick();
    expect(channel.sent).toHaveLength(0);

    at("2026-07-06", "10:30");
    await Promise.all([tick(), tick()]);
    await tick();
    expect(channel.sent).toHaveLength(1);
    expect(edit).not.toHaveBeenCalled();
    expect(await db.communityGoal.findUnique({ where: { week: "2026-W28" } })).toMatchObject({
      metric: "dailyAnswers", target: 10, channelId: "community", completedAt: null,
    });

    await answer("a", 9);
    await tick();
    expect(edit).toHaveBeenCalledTimes(1);
    await answer("b", 1);
    await tick();
    await tick();
    expect(channel.sent).toHaveLength(2);
    expect(channel.sent[1].allowedMentions).toEqual({ parse: [] });
    expect([await goalRewards("a"), await goalRewards("b")]).toEqual([1, 1]);

    // Joining after the goal was reached still earns the same reward.
    await answer("late");
    await tick();
    expect(await goalRewards("late")).toBe(1);
    expect(await goalRewards("a")).toBe(1);
    expect(channel.sent).toHaveLength(2);
  });

  it("resumes paying after a restart in the middle", async () => {
    await previousGoal();
    at("2026-07-07", "10:30");
    const { tick } = setup();
    await tick();
    await answer("a", 10);
    await db.communityGoal.update({ where: { week: "2026-W28" }, data: { completedAt: new Date() } });
    await tick();
    expect(await goalRewards("a")).toBe(1);
  });

  it("counts what happened late on Sunday, and lets a missed goal end quietly", async () => {
    await previousGoal();
    const { channel, tick } = setup();
    at("2026-07-08", "12:30");
    await tick();
    at("2026-07-12", "23:50");
    await answer("a", 10);
    at("2026-07-13", "00:30");
    await tick();
    expect(await goalRewards("a")).toBe(1);
    expect(channel.sent).toHaveLength(2);

    at("2026-07-13", "10:30");
    await tick();
    expect(channel.sent).toHaveLength(3);
    at("2026-07-20", "00:30");
    await tick();
    expect(channel.sent).toHaveLength(3);
  });

  it("does not open a goal late in the week, and retries a failed post", async () => {
    const { channel, tick } = setup();
    at("2026-07-10", "12:30");
    await tick();
    expect(await db.communityGoal.count()).toBe(0);

    at("2026-07-13", "10:30");
    const send = channel.send;
    channel.send = vi.fn(async () => Promise.reject(new Error("no access")));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await tick();
    channel.send = send;
    await tick();
    expect(channel.sent).toHaveLength(1);
  });

  it("does not count members who opted out or left", async () => {
    await previousGoal();
    at("2026-07-06", "10:30");
    const { channel, tick } = setup();
    await answer("a", 7);
    await answer("gone", 10);
    await db.user.update({ where: { discordId: "gone" }, data: { leftAt: new Date() } });
    await tick();
    expect(channel.sent[0].embeds[0].description).toContain("**7/10**");
  });
});

describe("/goal", () => {
  it("shows the goal and the member's own part in both languages", async () => {
    await previousGoal();
    at("2026-07-06", "10:30");
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      await db.communityGoal.deleteMany({ where: { week: "2026-W28" } });
      const before = fakeInteraction({ userId: "a" });
      await goalCommand.execute(before as never);
      expect(before.last().ephemeral).toBe(true);

      await setup().tick();
      await answer("a", 2);
      const after = fakeInteraction({ userId: "a" });
      await goalCommand.execute(after as never);
      expect(after.last().embeds[0].fields?.[0].value).toContain(lang === "az" ? "**2**" : "**4**");
      expect(after.text()).not.toMatch(/\{\w+\}/);
    }
  });
});
