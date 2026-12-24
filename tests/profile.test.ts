import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { achievementsCommand } from "../src/commands/achievements.js";
import { helpCommand } from "../src/commands/help.js";
import { profileCommand } from "../src/commands/profile.js";
import { questsCommand } from "../src/commands/quests.js";
import { questsComponents } from "../src/components/quests.js";
import { nearestGoal, progressBar } from "../src/domain/bars.js";
import { db } from "../src/services/database.js";
import { getTodayQuests, track } from "../src/services/progress.js";
import { setSetting, SETTING_KEYS } from "../src/services/settings.js";
import type { SlashCommand } from "../src/types/index.js";
import { fakeInteraction, fakeUser } from "./helpers/discord.js";

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

const run = async (
  command: SlashCommand,
  userId: string,
  options: Record<string, unknown> = {},
  admin = false,
) => {
  const interaction = fakeInteraction({ userId, options, admin });
  await command.execute(interaction as never);
  expect(interaction.text()).not.toMatch(/\{\w+\}/);
  return interaction.last();
};
const act = (id: string, xp = 0, messages = 1) =>
  track({ discordId: id, username: id, metrics: { messages }, xp });
const fields = (reply: { embeds: { fields?: { name: string; value: string }[] }[] }) =>
  (reply.embeds[0].fields ?? []).map(({ name, value }) => `${name}: ${value}`).join("\n");

describe("progress display", () => {
  it("draws honest bars", () => {
    expect(progressBar(0, 10)).toBe("░".repeat(10));
    expect(progressBar(1, 1000)).toBe("█" + "░".repeat(9));
    expect(progressBar(999, 1000)).toBe("█".repeat(9) + "░");
    expect(progressBar(12, 10, 5)).toBe("█████");
  });

  it("picks the unfinished goal closest to completion", () => {
    expect(nearestGoal([{ current: 5, target: 5 }, { current: 1, target: 4 }, { current: 3, target: 4 }])).toEqual({ current: 3, target: 4 });
    expect(nearestGoal([])).toBeNull();
  });

  it("does not count the level everyone starts with as progress", async () => {
    const { closestAchievements } = await import("../src/domain/achievements.js");
    const { emptyCounts } = await import("../src/domain/metrics.js");
    const stats = { totals: emptyCounts(), longestStreak: 0, level: 1, coffeeChats: 0 };
    expect(closestAchievements(stats, 0, new Set(), 1)[0].achievement.target).toBe(1);
    // A streak that has ended is no progress towards the next one.
    const streaks = closestAchievements({ ...stats, longestStreak: 3 }, 1, new Set(), 99).filter(({ achievement }) => achievement.key.endsWith("_streak"));
    expect(streaks.map(({ current }) => current)).toEqual([1, 1]);
  });
});

describe("/profile", () => {
  it("welcomes a member without data", async () => {
    const reply = await run(profileCommand, "new");
    expect(reply.ephemeral).toBe(true);
    expect(reply.embeds[0].title).toContain("Profilin burada başlayır");
  });

  it("shows progress inside the level and one nearest goal, to the owner only", async () => {
    await act("me", 250); // level 2 starts at 100 XP and ends at 400
    const own = fields(await run(profileCommand, "me"));
    expect(own).toContain("Səviyyə 2");
    expect(own).toContain("150/300 XP");
    expect(own).toContain("Ən yaxın hədəfin");
    const seen = await run(profileCommand, "other", { user: fakeUser("me", "me") });
    expect(fields(seen)).toContain("150/300 XP");
    expect(fields(seen)).not.toContain("Ən yaxın hədəfin");
    expect(JSON.stringify(seen)).not.toContain("<t:");
  });

  it("sets a reachable goal for someone who has only read so far, and has nothing to share", async () => {
    await db.user.create({ data: { discordId: "quiet", username: "quiet" } });
    const reply = await run(profileCommand, "quiet");
    const nearest = reply.embeds[0].fields!.find(({ name }) => name.includes("Ən yaxın"))!;
    expect(nearest.value).toContain("0/1");
    expect(JSON.stringify(reply)).not.toContain("profile:share");
    await act("quiet", 60);
    expect(JSON.stringify(await run(profileCommand, "quiet"))).toContain("profile:share");
  });

  it("makes opted out, left and unknown members look the same to others", async () => {
    await act("left");
    await db.user.update({ where: { discordId: "left" }, data: { leftAt: new Date() } });
    await db.user.create({ data: { discordId: "private", username: "", trackingOptOut: true } });
    const bodies = [];
    for (const id of ["left", "private", "unknown"]) {
      const reply = await run(profileCommand, "me", { user: fakeUser(id, id) });
      bodies.push(reply.embeds[0].description?.replace(id, "X"));
    }
    expect(new Set(bodies).size).toBe(1);
    expect((await run(profileCommand, "private")).embeds[0].description).toContain("/mydata resume");
  });
});

describe("/achievements", () => {
  it("lists earned ones, and the closest only to the owner", async () => {
    await act("me");
    const own = await run(achievementsCommand, "me");
    expect(own.embeds[0].description).toContain("**1/20**");
    expect(own.embeds[0].fields?.[0].value.match(/░/g)).not.toBeNull();
    const seen = await run(achievementsCommand, "other", { user: fakeUser("me", "me") });
    expect(seen.embeds[0].fields ?? []).toEqual([]);
  });

  it("fits Discord's limits with everything earned", async () => {
    await act("me");
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { discordId: "me" } });
    const { ACHIEVEMENTS } = await import("../src/domain/achievements.js");
    await db.userAchievement.deleteMany({ where: { userId } });
    await db.userAchievement.createMany({ data: ACHIEVEMENTS.map(({ key }) => ({ userId, key })) });
    expect(fields(await run(achievementsCommand, "me"))).toContain("Bütün nailiyyətləri");
    await run(profileCommand, "me");
  });
});

describe("/quests", () => {
  const press = async (userId: string, customId: string) => {
    const interaction = fakeInteraction({ userId, customId });
    await questsComponents.execute(interaction as never, customId.split(":").slice(1));
    return interaction.last();
  };
  const ids = (reply: { components: unknown[] }) =>
    reply.components.flatMap((row) =>
      (row as { components: { custom_id: string }[] }).components.map((b) => b.custom_id),
    );
  const keys = async (id: string) => (await getTodayQuests(id, id)).quests.map((q) => q.quest.key);

  it("offers one swap, in private", async () => {
    const reply = await run(questsCommand, "q1");
    expect(reply.ephemeral).toBe(true);
    expect(ids(reply)).toHaveLength(3);
    const before = await keys("q1");
    const swapped = await press("q1", ids(reply)[1]);
    expect(swapped.method).toBe("update");
    expect(ids(swapped)).toEqual([]);
    const after = await keys("q1");
    expect(after[1]).not.toBe(before[1]);
    const again = await press("q1", ids(reply)[2]);
    expect(again.embeds[0].description).toContain("artıq dəyişmisən");
    expect(await keys("q1")).toEqual(after);
  });

  it("does not let yesterday's button touch today's quests", async () => {
    const old = ids(await run(questsCommand, "q2"))[0];
    vi.setSystemTime(new Date("2026-07-09T08:00:00Z"));
    const today = await keys("q2");
    const reply = await press("q2", old);
    expect(reply.embeds[0].description).toContain("Bunlar bugünküdür");
    expect(await keys("q2")).toEqual(today);
    expect(ids(reply)[0]).toContain("2026-07-09");
  });

  it("shows completion, the streak, and nothing for opted out members", async () => {
    await setSetting(SETTING_KEYS.language, "en");
    const { quests } = await getTodayQuests("q3", "q3");
    await track({
      discordId: "q3",
      username: "q3",
      metrics: Object.fromEntries(quests.map((q) => [q.quest.metric, 20])),
    });
    const done = await run(questsCommand, "q3");
    expect(ids(done)).toEqual([]);
    expect(done.embeds[0].description).toContain("All of today's quests are done");
    expect(done.embeds[0].description).toContain("This week already counts");

    await db.user.create({ data: { discordId: "q4", username: "", trackingOptOut: true } });
    await run(questsCommand, "q4");
    expect(await db.userQuest.count({ where: { user: { discordId: "q4" } } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { discordId: "q4" } })).username).toBe("");
  });
});

describe("/help", () => {
  it("shows the admin section to admins only, in both languages", async () => {
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const reply = await run(helpCommand, "someone");
      expect(reply.ephemeral).toBe(true);
      expect(fields(reply)).not.toContain("/ayar");
      expect(fields(await run(helpCommand, "boss", {}, true))).toContain("/ayar");
    }
  });
});
