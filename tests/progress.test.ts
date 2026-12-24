import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageCreateEvent } from "../src/events/messageCreate.js";
import { db } from "../src/services/database.js";
import { getTodayQuests, rerollQuest, track } from "../src/services/progress.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { processMessage, processReaction } from "../src/services/messageActivity.js";
import { deductPoints } from "../src/services/points.js";
import { DAILY_PASSIVE_XP_CAP, XP_VALUES } from "../src/utils/constants.js";
import { BOT_USER, fakeChannel, fakeId, fakeMessage, fakeUser } from "./helpers/discord.js";

let counter = 0;
const newId = () => `p${++counter}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
const DAY = 86_400_000;

describe("track", () => {
  it("records counters, XP, points and the ledger consistently", async () => {
    const id = newId();
    await track({ discordId: id, username: "a", metrics: { thanksGiven: 1 }, xp: 7, points: { amount: 4, reason: "test" } });
    const row = await user(id);
    const day = await db.dailyActivity.findFirstOrThrow({ where: { userId: row.id } });
    const ledger = await db.transaction.aggregate({ where: { userId: row.id }, _sum: { amount: true } });
    expect(day.day).toBe("2026-07-08");
    expect(day.thanksGiven).toBe(1);
    expect(row.azcPoints).toBe(ledger._sum.amount);
    expect(day.pointsEarned).toBe(row.azcPoints);
    expect(day.xpEarned).toBe(row.xp);
    expect(row.currentStreak).toBe(1);
  });

  it("does not lose updates when many events arrive at once", async () => {
    const id = newId();
    await Promise.all(
      Array.from({ length: 25 }, () => track({ discordId: id, username: "a", metrics: { replies: 1 }, xp: 1 })),
    );
    const row = await user(id);
    const day = await db.dailyActivity.findFirstOrThrow({ where: { userId: row.id } });
    expect(day.replies).toBe(25);
    expect(day.xpEarned).toBe(row.xp);
    expect(await db.userQuest.count({ where: { userId: row.id } })).toBe(3);
  });

  it("handles a busy server: many members at the same moment", async () => {
    const ids = Array.from({ length: 40 }, newId);
    await Promise.all(
      ids.flatMap((id) => [1, 2, 3].map(() => track({ discordId: id, username: id, metrics: { replies: 1 }, xp: 1 }))),
    );
    const rows = await db.dailyActivity.findMany({ where: { user: { discordId: { in: ids } } } });
    expect(rows).toHaveLength(40);
    expect(rows.every((row) => row.replies === 3)).toBe(true);
  });

  it("caps passive XP per day but not earned XP", async () => {
    const id = newId();
    await track({ discordId: id, username: "a", passiveXp: DAILY_PASSIVE_XP_CAP - 2 });
    await track({ discordId: id, username: "a", passiveXp: 50 });
    await track({ discordId: id, username: "a", passiveXp: 50, xp: 9 });
    expect((await user(id)).xp).toBe(DAILY_PASSIVE_XP_CAP + 9);
  });

  it("announces a level once and grants its achievement in the same call", async () => {
    const id = newId();
    const events = await track({ discordId: id, username: "a", xp: 1600 });
    expect(events).toContainEqual({ type: "level_up", level: 5 });
    expect(events.map((e) => (e.type === "achievement" ? e.key : ""))).toContain("level_5");
    expect(await track({ discordId: id, username: "a", xp: 1 })).toEqual([]);
  });

  it("builds a streak across weeks and pays milestones once", async () => {
    const id = newId();
    let paid = 0;
    for (let week = 0; week < 4; week++) {
      for (let i = 0; i < 2; i++) {
        const events = await track({ discordId: id, username: "a", metrics: { messages: 1 } });
        for (const e of events) if (e.type === "streak") paid += e.points;
      }
      advance(7 * DAY);
    }
    expect(await user(id)).toMatchObject({ currentStreak: 4, longestStreak: 4 });
    expect(paid).toBe(10 + 30);
  });

  it("does not start a streak for being thanked", async () => {
    const id = newId();
    await track({ discordId: id, username: "a", metrics: { thanksReceived: 1 } });
    expect(await user(id)).toMatchObject({ currentStreak: 0, lastActive: null });
  });

  it("records nothing for members who opted out", async () => {
    const id = newId();
    await db.user.create({ data: { discordId: id, username: "", trackingOptOut: true } });
    expect(await track({ discordId: id, username: "real-name", metrics: { messages: 1 }, xp: 50 })).toEqual([]);
    expect(await user(id)).toMatchObject({ xp: 0, username: "", currentStreak: 0 });
    expect(await db.dailyActivity.count({ where: { user: { discordId: id } } })).toBe(0);
  });
});

describe("daily quests", () => {
  it("pays each quest and the full-set bonus exactly once", async () => {
    const id = newId();
    const { quests } = await getTodayQuests(id, "a");
    expect(quests.map((q) => q.slot)).toEqual([0, 1, 2]);
    const metrics = Object.fromEntries(quests.map((q) => [q.quest.metric, 20]));
    const events = await track({ discordId: id, username: "a", metrics });
    expect(events.filter((e) => e.type === "quest")).toHaveLength(3);
    expect(events.filter((e) => e.type === "all_quests")).toHaveLength(1);
    const again = await track({ discordId: id, username: "a", metrics });
    expect(again.filter((e) => e.type === "quest" || e.type === "all_quests")).toEqual([]);
  });

  it("allows one reroll a day and never into a finished quest", async () => {
    const id = newId();
    const before = await getTodayQuests(id, "a");
    expect(before.canReroll).toBe(true);
    expect(await rerollQuest(id, 1)).toBe("ok");
    const after = await getTodayQuests(id, "a");
    expect(after.quests[1].quest.key).not.toBe(before.quests[1].quest.key);
    expect(after.canReroll).toBe(false);
    expect(await rerollQuest(id, 2)).toBe("already_used");
  });

  it("keeps a finished quest: swapping it would be a second reward", async () => {
    const id = newId();
    const { quests } = await getTodayQuests(id, "a");
    await db.userQuest.updateMany({ where: { user: { discordId: id }, slot: 1 }, data: { completedAt: new Date() } });
    expect(await rerollQuest(id, 1)).toBe("completed");
    expect((await getTodayQuests(id, "a")).quests[1].quest.key).toBe(quests[1].quest.key);
    expect(await rerollQuest(newId(), 1)).toBe("missing");
  });
});

describe("messages", () => {
  it("ignores noise, repeats and rapid line splitting", async () => {
    const author = fakeUser(newId(), "chatty");
    const say = (content: string) => processMessage(fakeMessage({ author, content }) as never);
    await say("k");
    expect(await db.user.findUnique({ where: { discordId: author.id } })).toBeNull();
    await say("Salam dostlar");
    await say("necəsiniz bu gün");
    advance(60_000);
    await say("necəsiniz bu gün");
    advance(60_000);
    await say("Yaxşı, sağ olun");
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: author.id } } });
    expect(day.messages).toBe(2);
  });

  it("counts replies to people, but not to oneself or bots", async () => {
    const author = fakeUser(newId(), "replier");
    const friend = fakeUser(newId(), "friend");
    const bot = fakeUser(newId(), "bot", true);
    for (const [i, repliedUser] of [friend, friend, author, bot].entries()) {
      await processMessage(fakeMessage({ author, content: `Maraqlı fikirdir ${i}`, repliedUser }) as never);
      advance(60_000);
    }
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: author.id } } });
    expect(day).toMatchObject({ messages: 4, replies: 2, peopleReached: 1 });
  });

  it("leaves commands of other bots alone, but not a message that starts with \"!\"", async () => {
    const written = async (content: string) => {
      const author = fakeUser(newId(), "writer");
      await messageCreateEvent.execute(fakeMessage({ author, content }) as never);
      return db.dailyActivity.count({ where: { user: { discordId: author.id } } });
    };
    expect(await written("!play bir az musiqi olsun")).toBe(0);
    expect(await written("!8ball sabah hava yaxşı olacaq")).toBe(0);
    expect(await written("!!! Salam, React ilə kömək lazımdır")).toBe(1);
    expect(await written("Salam, React ilə kömək lazımdır")).toBe(1);
  });

  it("counts the same person and channel once a day, and again the next day", async () => {
    const author = fakeUser(newId(), "regular");
    const friend = fakeUser(newId(), "friend");
    const channel = fakeChannel();
    for (let i = 0; i < 4; i++) {
      if (i === 2) advance(86_400_000);
      await processMessage(fakeMessage({ author, channel, content: `Yaxşı nümunədir ${i}`, repliedUser: friend }) as never);
      advance(60_000);
    }
    const days = await db.dailyActivity.findMany({ where: { user: { discordId: author.id } } });
    expect(days.map(({ replies, peopleReached, channelsUsed }) => [replies, peopleReached, channelsUsed])).toEqual([[2, 1, 1], [2, 1, 1]]);
  });

  it("credits replies to an answer the bot posted for someone", async () => {
    const author = fakeUser(fakeId(), "replier");
    const friend = fakeUser(fakeId(), "friend");
    for (const user of [author, friend]) {
      await db.user.upsert({ where: { discordId: user.id }, update: {}, create: { discordId: user.id, username: "" } });
      await noteMemberPost(user.id, `post-${user.id}`, "answer");
    }
    for (const referenceId of [`post-${friend.id}`, "announcement", `post-${author.id}`]) {
      advance(60_000);
      const content = `Maraqlı cavabdır ${newId()}`;
      await processMessage(fakeMessage({ author, content, repliedUser: BOT_USER, referenceId }) as never);
    }
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: author.id } } });
    expect(day).toMatchObject({ messages: 3, replies: 1, peopleReached: 1 });
  });

  it("counts one reaction per message and none on own messages", async () => {
    const discordId = newId();
    const react = (messageId: string, authorId: string) =>
      processReaction({ discordId, username: "r", messageId, authorId });
    await react("m1", "x");
    await react("m1", "x");
    await react("m2", "x");
    await react("m3", discordId);
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId } } });
    expect(day.reactionsGiven).toBe(2);

    await db.user.update({ where: { discordId }, data: { trackingOptOut: true } });
    await react("m4", "x");
    expect((await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId } } })).reactionsGiven).toBe(2);
  });

  it("gives XP for writing at most once a minute", async () => {
    const author = fakeUser();
    const xpAfter = async (content: string) => {
      await processMessage(fakeMessage({ author, content }) as never);
      // Without the XP of a quest that a message may complete.
      return (await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: author.id } } })).messageXp;
    };
    const first = await xpAfter("Bu gün testləri düzəltdim");
    expect(first).toBe(XP_VALUES.message);
    vi.setSystemTime(Date.now() + 30_000);
    expect(await xpAfter("Sonra sənədləri də yazdım")).toBe(first);
    vi.setSystemTime(Date.now() + 31_000);
    expect(await xpAfter("İndi isə deploy edirəm")).toBe(2 * first);
  });
});

describe("points", () => {
  it("never overspends under concurrency", async () => {
    const id = newId();
    await track({ discordId: id, username: "a", points: { amount: 100, reason: "seed" } });
    const results = await Promise.all(Array.from({ length: 5 }, () => deductPoints(id, 40, "buy")));
    expect(results.filter(Boolean)).toHaveLength(2);
    expect((await user(id)).azcPoints).toBe(20);
  });
});
