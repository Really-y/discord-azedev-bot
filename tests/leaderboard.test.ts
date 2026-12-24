import { Collection, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leaderboardCommand } from "../src/commands/leaderboard.js";
import { leaderboardComponents } from "../src/components/leaderboard.js";
import { recapEmbed, runWeeklyRecap, stillOpen } from "../src/cron/weeklyRecap.js";
import {
  podium,
  rankScores,
  standingOf,
} from "../src/domain/leaderboard.js";
import { db } from "../src/services/database.js";
import { forgetBoards, getBoard, REFUND_PREFIX } from "../src/services/leaderboard.js";
import { deleteMemberData } from "../src/services/memberData.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { awardPoints, deductPoints } from "../src/services/points.js";
import { getWeekRecap } from "../src/services/recap.js";
import { setSetting, SETTING_KEYS } from "../src/services/settings.js";
import { fakeChannel, fakeGuild, fakeInteraction } from "./helpers/discord.js";

beforeEach(async () => {
  // Wednesday
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

interface Seed {
  day?: string;
  activity?: Record<string, number>;
  user?: Record<string, unknown>;
}
async function member(discordId: string, { day = "2026-07-07", activity, user }: Seed = {}) {
  const row = await db.user.upsert({
    where: { discordId },
    update: {},
    create: { discordId, username: discordId, ...user },
  });
  if (activity) {
    await db.dailyActivity.create({ data: { userId: row.id, day, ...activity } });
  }
  return row;
}

const command = (userId: string, options = {}) => fakeInteraction({ userId, options });
const run = async (interaction: ReturnType<typeof fakeInteraction>) => {
  await leaderboardCommand.execute(interaction as never);
  return interaction.last();
};
const press = async (userId: string, customId: string) => {
  const interaction = fakeInteraction({ userId, customId });
  await leaderboardComponents.execute(interaction as never, customId.split(":").slice(1));
  return interaction.last();
};
const buttons = (payload: { components: unknown[] }) =>
  payload.components.flatMap(
    (row) => (row as { components: { custom_id: string; disabled: boolean }[] }).components,
  );

describe("ranking", () => {
  it("shares ranks on ties and drops zeros", () => {
    const board = rankScores([
      { discordId: "c", score: 1 },
      { discordId: "b", score: 5 },
      { discordId: "a", score: 5 },
      { discordId: "z", score: 0 },
    ]);
    expect(board.map(({ discordId, rank }) => [discordId, rank])).toEqual([["a", 1], ["b", 1], ["c", 3]]);
    expect(standingOf(board, "c")).toEqual({ rank: 3, score: 1, gap: 4 });
    expect(standingOf(board, "b")?.gap).toBeNull();
    expect(standingOf(board, "z")).toBeNull();
  });

  it("names everyone with the same score or none of them", () => {
    const scores = (...list: number[]) => list.map((score, i) => ({ discordId: `m${i}`, score }));
    expect(podium(scores(5, 4, 3, 3, 1)).map(({ rank }) => rank)).toEqual([1, 2, 3, 3]);
    expect(podium(scores(5, 4, ...Array(9).fill(1)))).toHaveLength(2);
    expect(podium(scores(...Array(9).fill(1)))).toEqual([]);
    expect(podium(scores(2, 0))).toHaveLength(1);
  });
});

describe("boards", () => {
  it("starts the weekly board fresh and hides opted out and left members", async () => {
    await member("sunday", { day: "2026-07-05", activity: { pointsEarned: 99 } });
    await member("monday", { day: "2026-07-06", activity: { pointsEarned: 5 } });
    await member("left", { activity: { pointsEarned: 50 }, user: { leftAt: new Date() } });
    await member("private", { activity: { pointsEarned: 50 }, user: { trackingOptOut: true } });
    expect(await getBoard("week", "points")).toEqual([{ discordId: "monday", score: 5, rank: 1 }]);
  });

  it("scores helpers and current streaks", async () => {
    await member("h", { activity: { thanksReceived: 3, newcomerReplies: 2 } });
    await member("s", { user: { currentStreak: 9, lastStreakWeek: "2026-06-29" } });
    await member("gone", { user: { currentStreak: 40, lastStreakWeek: "2026-06-01" } });
    expect((await getBoard("week", "helpers"))[0]).toMatchObject({ discordId: "h", score: 7 });
    expect(await getBoard("all", "streak")).toEqual([{ discordId: "s", score: 9, rank: 1 }]);
  });

  it("does not lower the all-time place for spending, nor raise it for refunds", async () => {
    await member("buyer");
    await awardPoints("buyer", 100, "Quest: x");
    await deductPoints("buyer", 60, "Shop: x");
    await awardPoints("buyer", 60, `${REFUND_PREFIX}x`);
    expect((await getBoard("all", "points"))[0].score).toBe(100);
  });
});

describe("the all-time board", () => {
  it("is read once a minute for everyone, and at once after data was deleted", async () => {
    forgetBoards();
    const read = () => getBoard("all", "points");
    const top = async () => (await read()).map(({ discordId }) => discordId);
    await member("kept");
    await awardPoints("kept", 5, "Quest: x");
    const first = read();
    expect(read()).toBe(first);
    expect(await top()).toContain("kept");
    await deleteMemberData("kept");
    expect(await top()).not.toContain("kept");
    const second = read();
    vi.setSystemTime(Date.now() + 60_000);
    expect(read()).not.toBe(second);
  });
});

describe("/leaderboard", () => {
  it("shows the viewer's place and the gap, without pinging", async () => {
    await member("first", { activity: { pointsEarned: 12 } });
    await member("me", { activity: { pointsEarned: 5 } });
    const reply = await run(command("me"));
    expect(reply.embeds[0].description).toContain("<@me>, sənin yerin: **#2** (5 AzC). Bir pillə yuxarı qalxmağa 7 AzC qalıb.");
    expect(reply.allowedMentions).toEqual({ parse: [] });
    expect(reply.ephemeral).toBe(true);
    const [share, ...others] = buttons(reply);
    expect(others).toEqual([]);
    const shared = await press("me", share.custom_id);
    expect(shared).toMatchObject({ method: "followUp", ephemeral: false, allowedMentions: { parse: [] } });
    expect(shared.embeds).toEqual(reply.embeds);

    // Nobody speaks through the bot where they may not write.
    const muted = fakeInteraction({ userId: "me", customId: share.custom_id });
    muted.memberPermissions = new PermissionsBitField(0n);
    await leaderboardComponents.execute(muted as never, share.custom_id.split(":").slice(1));
    expect(muted.sent).toMatchObject([{ method: "reply", ephemeral: true }]);
    expect(muted.text()).toContain("yazmaq icazən yoxdur");
  });

  it("renders every board in both languages when empty", async () => {
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      for (const period of ["week", "all"]) {
        for (const category of ["points", "helpers", "streak"]) {
          const reply = await run(command("nobody", { period, category }));
          expect(reply.embeds[0].description).not.toMatch(/\{\w+\}/);
        }
      }
    }
  });

  it("pages and survives odd page numbers", async () => {
    for (let i = 1; i <= 12; i++) await member(`m${i}`, { activity: { pointsEarned: i } });
    const reply = await run(command("m1"));
    const [previous, next] = buttons(reply);
    expect(previous.disabled).toBe(true);
    expect(previous.custom_id).not.toBe(next.custom_id);
    // The viewer sees their place even when it is on another page.
    expect(reply.embeds[0].description).toContain("**#12**");

    const second = await press("m1", next.custom_id);
    expect(second.method).toBe("update");
    expect(second.embeds[0].description).toContain("<@m2>");
    expect(buttons(second)[1].disabled).toBe(true);

    expect((await press("m1", "lb:next:99:week:points")).embeds[0].description).toContain("<@m1>");
  });

  it("does not reveal in a shared board that the viewer opted out", async () => {
    await member("private", { user: { trackingOptOut: true } });
    const line = async (id: string) =>
      (await run(command(id))).embeds[0].description.replaceAll(id, "ID");
    expect(await line("private")).toBe(await line("stranger"));
  });
});

describe("weekly recap", () => {
  const channel = fakeChannel("lb-channel");
  const client = { channels: { fetch: async () => channel } } as never;
  const sunday = new Date("2026-07-12T16:00:00Z");

  it("celebrates the whole week and is posted once", async () => {
    await setSetting(SETTING_KEYS.leaderboardChannelId, "lb-channel");
    vi.setSystemTime(sunday);

    await member("a", { activity: { messages: 1, pointsEarned: 30, thanksGiven: 2 } });
    await member("b", { activity: { messages: 1, pointsEarned: 20 } });
    await runWeeklyRecap(client);
    expect(channel.sent).toHaveLength(0);

    await member("c", { activity: { messages: 1, pointsEarned: 10, thanksReceived: 2 } });
    await member("up", { day: "2026-07-01", activity: { xpEarned: 60 } });
    await member("up", { activity: { messages: 1, xpEarned: 200, dailyAnswers: 3 } });
    await member("new", {
      activity: { messages: 1 },
      user: { joinedAt: new Date("2026-07-06T00:00:00Z"), firstMessageAt: new Date("2026-07-06T09:00:00Z") },
    });
    // Watched for the first time this week, but joined long ago.
    await member("veteran", {
      user: { joinedAt: new Date("2025-01-01"), firstMessageAt: new Date("2026-07-06T09:00:00Z") },
    });
    // Only thanked: not something they did.
    await member("quiet", { activity: { thanksReceived: 1 } });

    expect(await getWeekRecap("1", "2026-07-12")).toMatchObject({
      active: 5, newcomers: 1, thanks: 2, answers: 3, goal: null, question: null,
    });
    await runWeeklyRecap(client);
    await runWeeklyRecap(client);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].allowedMentions).toEqual({ parse: [] });
    expect(channel.sent[0].content).toBeUndefined();
    const text = JSON.stringify(channel.sent[0].embeds);
    for (const part of ["🥇 <@c>", "gözləyən mesaja cavab 1", "**5 üzv**"]) expect(text).toContain(part);
    expect(text).not.toMatch(/\{\w+\}/);
    // Whoever turned announcements off is counted, but not named.
    await db.user.updateMany({ where: { discordId: { in: ["c", "up"] } }, data: { levelUpNotices: false } });
    const discreet = await getWeekRecap("1", "2026-07-12");
    expect(discreet.active).toBe(5);
    expect(JSON.stringify(recapEmbed(discreet, [], "az"))).not.toMatch(/<@(c|up)>/);
  });

  it("lists as unanswered only what nobody seems to have answered, and no introduction", async () => {
    vi.setSystemTime(sunday);
    for (const id of ["a", "b", "c", "d", "e"]) await member(id, { activity: { messages: 1 } });
    const userId = (await db.user.findUniqueOrThrow({ where: { discordId: "a" } })).id;
    const createdAt = new Date("2026-07-11T09:00:00Z");
    const said = (content: string, extra: object = {}) => ({
      author: { id: "b", bot: false }, content, attachments: { size: 0 }, reference: null,
      mentions: { users: new Map() }, createdTimestamp: 1, ...extra,
    });
    const after: Record<string, object[]> = {
      open: [], intro: [],
      answered: [said("Sonra bəs mənim sualım necə oldu?", { createdTimestamp: 5 }), said("Yaz, yoxsa çoxu bağlayıb gedir")],
      another: [said("Bəs Postgres necədir, kim işlədib?"), said("Mən işlətmişəm", { createdTimestamp: 2 })],
      elsewhere: [said("Razıyam səninlə", { reference: { messageId: "other" } })],
    };
    const channels = Object.entries(after).map(([id, messages]) => {
      const place = fakeChannel(id);
      place.messages.fetch = async () => new Collection(messages.map((message, i) => [String(i), message]));
      return [id, place] as const;
    });
    const guild: any = { ...fakeGuild(), channels: { cache: new Map(channels), fetch: async (id: string) => new Map(channels).get(id) } };
    for (const id of Object.keys(after)) {
      await db.waitingMessage.create({ data: { messageId: `m-${id}`, channelId: id, userId, createdAt } });
    }
    await noteMemberPost("a", "m-intro", "intro");
    // Many introductions do not push the questions out.
    for (let i = 0; i < 10; i++) {
      await db.waitingMessage.create({ data: { messageId: `intro${i}`, channelId: "intro", userId, createdAt: new Date(+createdAt + 1 + i) } });
      await noteMemberPost("a", `intro${i}`, "intro");
    }
    expect((await stillOpen(guild)).map(({ channelId }) => channelId).sort()).toEqual(["another", "elsewhere", "open"]);
    await db.waitingMessage.deleteMany();
  });

  it("links the question that most members answered, and hides a goal out of reach", async () => {
    for (const id of ["a", "b", "c", "d", "e"]) await member(id, { activity: { messages: 1 } });
    const rows = await db.user.findMany();
    for (const [day, answers] of [["2026-07-07", 4], ["2026-07-08", 3]] as const) {
      await db.dailyQuestion.create({
        data: {
          question: `Sual ${day}?`, createdBy: "AI", date: new Date(`${day}T00:00:00Z`), channelId: "7", messageId: day,
          participations: { create: rows.slice(0, answers).map(({ id }) => ({ userId: id, response: "" })) },
        },
      });
    }
    const goal = { week: "2026-W28", metric: "replies", target: 10, startDay: "2026-07-06", endDay: "2026-07-12" };
    await db.communityGoal.create({ data: goal });
    const recap = await getWeekRecap("1", "2026-07-12");
    expect(recap.question).toEqual({
      text: "Sual 2026-07-07?", url: "https://discord.com/channels/1/7/2026-07-07", answers: 4,
    });
    const shown = (total: number) =>
      JSON.stringify(recapEmbed({ ...recap, goal: { total, target: 10, reached: total >= 10 } }, [], "az"));
    expect(shown(6)).not.toContain("birgə hədəfi");
    // What did not happen is left out, not shown as a zero.
    const quiet = JSON.stringify(recapEmbed({ ...recap, thanks: 0, answers: 0, newcomers: 0 }, [], "az"));
    expect(quiet).not.toMatch(/Edilən təşəkkür|suallarına cavab:|İlk mesajını|false/);
    expect(shown(7)).toContain("7/10");
    expect(shown(7)).not.toContain("Hələ cavab gözləyir");
    expect(JSON.stringify(recapEmbed(recap, ["• link"], "az"))).toContain("• link\\nBirini bilirsənsə");
    await db.dailyParticipation.deleteMany();
    await db.dailyQuestion.deleteMany();
    await db.communityGoal.deleteMany();
  });
});
