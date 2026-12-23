import { PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questsCommand } from "../src/commands/quests.js";
import { deleteMemberData } from "../src/services/memberData.js";
import { processMessage } from "../src/services/messageActivity.js";
import { forgetMessages, forgetOldQuestions } from "../src/services/openQuestions.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { dayKey, dayKeyToDate } from "../src/utils/time.js";
import {
  BOT_USER, fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeMember, fakeMessage, fakeUser,
} from "./helpers/discord.js";

const HOUR = 3_600_000;
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
type MessageInput = Parameters<typeof fakeMessage>[0];

async function write(input: MessageInput) {
  advance(10_000);
  const message = fakeMessage(input);
  await processMessage(message as never);
  return message;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.newcomerWatch.deleteMany();
  await db.openQuestion.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

describe("replies to what the bot posted for a member", () => {
  it("reach a newcomer once, even as short as a wave from someone who opted out", async () => {
    const newcomer = fakeUser();
    const { id: referenceId } = await write({ author: newcomer, joinedAt: new Date() });
    const helper = fakeUser();
    await db.user.create({ data: { discordId: helper.id, username: "", trackingOptOut: true } });
    const wave = await write({ author: helper, content: "👋", repliedUser: BOT_USER, referenceId });
    expect(wave.replies).toHaveLength(1);
    expect(wave.replies[0]).toMatchObject({
      content: `<@${newcomer.id}>, <@${helper.id}> təqdimatına cavab yazdı.`,
      allowedMentions: { users: [newcomer.id], repliedUser: false },
    });
    expect((await write({ repliedUser: BOT_USER, referenceId })).replies).toEqual([]);
    expect(await db.dailyActivity.count({ where: { user: { discordId: helper.id } } })).toBe(0);
  });

  it("reach the author of a daily answer once per question", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    await db.dailyQuestion.create({
      data: {
        question: "?", createdBy: "AI", date: dayKeyToDate(dayKey()), threadId: channel.id,
        participations: { create: { response: "", user: { create: { discordId: author.id, username: "a" } } } },
      },
    });
    const reply = () => write({ channel, repliedUser: BOT_USER, referenceContent: `<@${author.id}>` });
    expect((await reply()).replies[0].content).toContain(`<@${author.id}>`);
    expect((await reply()).replies).toEqual([]);
    // Members answering themselves need no notice.
    expect((await write({ author, channel, repliedUser: BOT_USER, referenceContent: `<@${author.id}>` })).replies).toEqual([]);
  });

  it("reach someone who has not written yet, through their welcome message", async () => {
    const newcomer = fakeUser();
    const welcome = {
      repliedUser: BOT_USER,
      referenceContent: `👋 <@${newcomer.id}>, xoş gəldin!`,
      referenceComponents: [{ components: [{ custom_id: "welcome:intro" }] }],
    };
    expect((await write(welcome)).replies[0].content).toContain("sənə yazdı");
    expect((await write(welcome)).replies).toEqual([]);
    const gone = fakeUser();
    await db.user.create({ data: { discordId: gone.id, username: "", trackingOptOut: true } });
    expect((await write({ ...welcome, referenceContent: `👋 <@${gone.id}>` })).replies).toEqual([]);
  });

  it("are left alone when Discord notifies the member itself", async () => {
    expect((await write({ repliedUser: fakeUser() })).replies).toEqual([]);
  });

  it("still count when the notice cannot be sent", async () => {
    const newcomer = fakeUser();
    const { id: referenceId } = await write({ author: newcomer, joinedAt: new Date() });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const helper = fakeUser();
    const message = fakeMessage({ author: helper, repliedUser: BOT_USER, referenceId, content: "Xoş gəldin!" });
    message.reply = async () => { throw new Error("Missing Permissions"); };
    await processMessage(message as never);
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: helper.id } } });
    expect(day.newcomerReplies).toBe(1);
  });
});

describe("messages waiting for an answer", () => {
  const QUESTION = "Prisma ilə SQLite kim işlədib?";
  const open = () => db.openQuestion.count();

  it("are kept until someone answers, writes nearby, or opens a thread", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    const asked = await write({ author, channel, content: QUESTION });
    expect(await db.openQuestion.findFirst()).toMatchObject({ messageId: asked.id, channelId: channel.id });
    await write({ author, channel, content: "Çox lazımdır" });
    await write({ channel, content: "Bəs Postgres necə, kim işlədib?" });
    expect(await open()).toBe(2);
    await write({ channel, content: "Mən işlətmişəm" });
    expect(await open()).toBe(0);

    const second = await write({ author, channel, content: QUESTION + "!" });
    advance(2 * HOUR);
    await write({ channel, content: "Tamam başqa mövzu" });
    expect(await open()).toBe(1);
    await write({ channel: fakeChannel(second.id), content: "Bax belə" });
    expect(await open()).toBe(0);
  });

  it("are not taken from replies, mentions or threads", async () => {
    await write({ content: QUESTION, repliedUser: fakeUser() });
    await write({ content: QUESTION, mentions: [fakeUser()] });
    const thread = fakeChannel();
    thread.isThread = () => true;
    await write({ content: QUESTION, channel: thread });
    expect(await open()).toBe(0);
  });

  it("are forgotten when deleted, when old, and with their author", async () => {
    const asked = await write({ content: QUESTION });
    await forgetMessages([asked.id]);
    expect(await open()).toBe(0);
    const author = fakeUser();
    await write({ author, content: QUESTION });
    await deleteMemberData(author.id);
    expect(await open()).toBe(0);
    const old = await write({ content: QUESTION });
    await db.openQuestion.update({ where: { messageId: old.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * HOUR) } });
    await forgetOldQuestions();
    expect(await open()).toBe(0);
  });

  it("appear in /quests for others who can see the channel, newcomers first", async () => {
    const hidden = fakeChannel();
    hidden.permissionsFor = () => new PermissionsBitField(0n);
    const channel = fakeChannel();
    const guild: any = fakeGuild();
    guild.channels.cache = new Map([[channel.id, channel], [hidden.id, hidden]]);
    const show = async (user = fakeUser()) => {
      const member: any = { ...fakeMember(user), guild };
      const interaction = fakeInteraction({ userId: user.id, member, guild });
      await questsCommand.execute(interaction as never);
      return interaction.last().embeds[0].description ?? "";
    };
    const author = fakeUser();
    const secret = await write({ channel: hidden, content: QUESTION });
    const asked = await write({ author, channel, content: QUESTION });
    expect(await show()).not.toContain("Cavab gözləyənlər");
    advance(HOUR);
    const shown = await show();
    expect(shown).toContain(`<#${channel.id}> · [mesaja bax](https://discord.com/channels/${guild.id}/${channel.id}/${asked.id}) · <t:`);
    expect(shown).not.toContain(secret.id);
    expect(await show(author)).not.toContain(asked.id);

    const hello = await write({ channel: fakeChannel(channel.id), joinedAt: new Date(), content: "Salam hamıya, tanış olaq?" });
    advance(HOUR);
    const lines = (await show()).split("\n").filter((line) => line.includes("discord.com"));
    expect(lines[0]).toContain(hello.id);
    expect(lines).toHaveLength(2);
    expect(new Set(lines).size).toBe(2);
  });
});
