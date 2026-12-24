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
  await setSetting(SETTING_KEYS.dailyQuestionChannelId, "daily");
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(async () => {
  vi.useRealTimers();
  await setSetting(SETTING_KEYS.dailyQuestionChannelId, "");
});

/** Last week's goal was "replies", so this week's is "dailyAnswers" (10). */
const previousGoal = () =>
  db.communityGoal.create({
    data: { week: "2026-W27", metric: "replies", target: 10, startDay: "2026-06-29", endDay: "2026-07-05" },
  });

describe("goal rules", () => {
  it("rotates, skipping newcomers when there are none", () => {
    const all = { newcomers: true, dailyQuestion: true };
    expect(nextGoalMetric(null, all)).toBe("replies");
    expect(nextGoalMetric("dailyAnswers", all)).toBe("newcomerReplies");
    expect(nextGoalMetric("dailyAnswers", { ...all, newcomers: false })).toBe("replies");
    expect(nextGoalMetric("newcomerReplies", all)).toBe("replies");
    expect(nextGoalMetric("replies", { ...all, dailyQuestion: false })).toBe("newcomerReplies");
    expect(nextGoalMetric("replies", { newcomers: false, dailyQuestion: false })).toBe("replies");
  });

  it("sets targets a little below a normal week", () => {
    expect(goalTarget("replies", [])).toBe(15);
    // From Thursday, on top of what was written since Monday.
    expect(goalTarget("replies", [], { daysLeft: 4, done: 0 })).toBe(9);
    expect(goalTarget("replies", [], { daysLeft: 4, done: 10 })).toBe(19);
    expect(goalTarget("replies", [100], { daysLeft: 4, done: 60 })).toBe(112);
    expect(goalTarget("dailyAnswers", [], { daysLeft: 1, done: 0 })).toBe(5);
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

  it("asks to greet newcomers only while there are some, not those who came back", async () => {
    const metricWith = async (joined: string, firstMessageAt: Date | null) => {
      await db.communityGoal.deleteMany();
      await db.user.deleteMany();
      await db.communityGoal.create({
        data: { week: "2026-W27", metric: "dailyAnswers", target: 10, startDay: "2026-06-29", endDay: "2026-07-05" },
      });
      for (let i = 0; i < 12; i++) {
        await db.user.create({ data: { discordId: `n${i}`, username: "", joinedAt: new Date(`${joined}T10:00:00Z`), firstMessageAt } });
      }
      at("2026-07-06", "10:30");
      await setup().tick();
      return (await db.communityGoal.findUniqueOrThrow({ where: { week: "2026-W28" } })).metric;
    };
    expect(await metricWith("2026-07-04", null)).toBe("newcomerReplies");
    expect(await metricWith("2026-07-04", new Date("2026-07-05T10:00:00Z"))).toBe("newcomerReplies");
    // Back on the server, but known from before.
    expect(await metricWith("2026-07-04", new Date("2025-07-05T10:00:00Z"))).toBe("replies");
    expect(await metricWith("2026-01-04", null)).toBe("replies");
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

  it("settles last week on Tuesday when the bot was offline on Monday", async () => {
    await previousGoal();
    const { channel, tick } = setup();
    at("2026-07-08", "12:30");
    await tick();
    at("2026-07-12", "20:00");
    await answer("a", 10);
    at("2026-07-14", "10:30");
    await tick();
    expect(await goalRewards("a")).toBe(1);
    expect(channel.sent).toHaveLength(3);
    expect(channel.sent[1].embeds[0].description).toContain("Keçən həftənin hədəfinə çatmışıq");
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

  it("moves with the community channel, and disappears when that is off", async () => {
    at("2026-07-06", "10:30");
    const before = setup();
    await before.tick();
    const remove = vi.fn(async () => undefined);
    before.channel.messages.fetch = vi.fn(async () => ({ delete: remove }));

    await setSetting(SETTING_KEYS.communityChannelId, "general");
    const after = fakeChannel("general");
    after.guild = fakeGuild();
    const channels = new Map([["community", before.channel], ["general", after]]);
    const client = { channels: { fetch: async (id: string) => channels.get(id) } } as never;
    await runCommunityGoal(client);
    await runCommunityGoal(client);
    expect(after.sent).toHaveLength(1);
    expect(remove).toHaveBeenCalledTimes(1);

    await setSetting(SETTING_KEYS.communityChannelId, "off");
    const goal = fakeInteraction({ userId: "a" });
    await goalCommand.execute(goal as never);
    expect(goal.text()).not.toContain("AzC");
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
