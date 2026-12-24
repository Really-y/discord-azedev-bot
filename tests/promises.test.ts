import { PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/services/database.js";
import { askAboutWaitingQuestions, topicsWithoutHelper } from "../src/services/helpers.js";
import { giveInsightsConsent } from "../src/services/insights.js";
import { processMessage } from "../src/services/messageActivity.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { findWaitingNewcomers } from "../src/services/newcomers.js";
import { ensureUser } from "../src/services/points.js";
import { getAchievementStats } from "../src/services/progress.js";
import { whatIsPossible } from "../src/services/questFit.js";
import { addWaiting, findOverlooked, findWaiting } from "../src/services/waitingMessages.js";
import { dayKey } from "../src/utils/time.js";
import { fakeChannel, fakeGuild, fakeId, fakeMember, fakeMessage, fakeUser } from "./helpers/discord.js";

/**
 * What members were promised, checked at every place that reads or writes about
 * them: nothing is recorded for those who opted out, and the bot neither shows
 * nor calls them or members who left.
 */
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const OPTED_OUT = { trackingOptOut: true };
const LEFT = { leftAt: new Date("2026-07-08T07:00:00Z") };

const add = (data: object = {}) =>
  db.user.create({ data: { discordId: fakeId(), username: "ad", lastActive: new Date(), ...data } });

beforeEach(async () => {
  // Noon in Baku: nobody is called at night.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.waitingMessage.deleteMany();
  await db.coffeePair.deleteMany();
  await db.hourlyActivity.deleteMany();
  await db.user.deleteMany();
});
afterEach(() => vi.useRealTimers());

describe("members who opted out", () => {
  it("leave no waiting message, post or name behind", async () => {
    const { discordId } = await add({ ...OPTED_OUT, username: "" });
    await addWaiting(discordId, { channelId: "1", messageId: "2" });
    await noteMemberPost(discordId, "3", "answer");
    await ensureUser(discordId, "real-name");
    const channel = fakeChannel();
    const author = { ...fakeUser(), id: discordId };
    await processMessage(fakeMessage({ author, channel, content: "Bu gün yeni bir layihəyə başladım" }) as never);
    expect(await db.dailyActivity.count({ where: { user: { discordId } } })).toBe(0);
    expect(await db.hourlyActivity.count()).toBe(0);
    expect(await db.waitingMessage.count()).toBe(0);
    expect(await db.memberPost.count({ where: { user: { discordId } } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { discordId } })).username).toBe("");
  });
});

describe.each([["opted out", OPTED_OUT], ["left", LEFT]])("a member who %s", (_, gone) => {
  /** The same facts about someone who is here, to see that they count. */
  const both = [[{}, true], [gone, false]] as const;

  it("is not shown as waiting, and nobody is called for them", async () => {
    for (const [data, isShown] of both) {
      await db.waitingMessage.deleteMany();
      await db.user.deleteMany();
      const channel = fakeChannel();
      const guild: any = fakeGuild();
      guild.channels.cache.set(channel.id, channel);
      const reader = await add({ helpTopics: "data" });
      const member = Object.assign(fakeMember(), { id: reader.discordId, guild });
      channel.guild = { members: { cache: new Map([[reader.discordId, { id: reader.discordId }]]) } };
      const author = await add(data);
      await db.waitingMessage.create({
        data: { messageId: fakeId(), channelId: channel.id, userId: author.id, topics: "data", createdAt: ago(26) },
      });
      expect(await findWaiting(member as never)).toHaveLength(isShown ? 1 : 0);
      guild.roles = { ...guild.roles, everyone: { id: guild.id } };
      channel.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
      expect(await findOverlooked(guild)).toHaveLength(isShown ? 1 : 0);
      await askAboutWaitingQuestions({ channels: { fetch: async () => channel } } as never);
      expect(channel.sent).toHaveLength(isShown ? 1 : 0);
    }
  });

  it("does not count as a newcomer to greet, nor as someone who helps", async () => {
    for (const [data, counts] of both) {
      await db.user.deleteMany();
      const { id } = await add({ ...data, helpTopics: "design", joinedAt: ago(30), firstMessageAt: ago(2) });
      await db.newcomerWatch.create({ data: { userId: id, channelId: "1", messageId: "2", createdAt: ago(2) } });
      expect(await findWaitingNewcomers(ago(24), ago(1), null, 3)).toHaveLength(counts ? 1 : 0);
      expect((await whatIsPossible("someone else", dayKey())).hasNewcomers).toBe(counts);
      expect(await topicsWithoutHelper(["design"])).toEqual(counts ? [] : ["design"]);
    }
  });
});

it("keeps the time at which a member first agreed to the analysis", async () => {
  const since = ago(100);
  const { discordId } = await add({ insightsConsentAt: since });
  await giveInsightsConsent(discordId, "ad");
  expect((await db.user.findUniqueOrThrow({ where: { discordId } })).insightsConsentAt).toEqual(since);
});

it("counts only coffee meetings that both confirmed", async () => {
  const [a, b] = [await add(), await add()];
  const pair = { user1Id: a.id, user2Id: b.id };
  await db.coffeePair.create({ data: { ...pair, week: "2026-W01", completedAt: new Date() } });
  await db.coffeePair.create({ data: { ...pair, week: "2026-W02" } });
  expect((await getAchievementStats(a.id)).coffeeChats).toBe(1);
});
