import { ChannelType, Collection, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onboardingComponents } from "../src/components/onboarding.js";
import { runNewcomerAlerts } from "../src/cron/newcomerAlerts.js";
import { guildMemberAddEvent, guildMemberUpdateEvent } from "../src/events/guildMemberAdd.js";
import { guildMemberRemoveEvent } from "../src/events/guildMemberRemove.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { db } from "../src/services/database.js";
import { findMemberPost } from "../src/services/memberPosts.js";
import { processMessage } from "../src/services/messageActivity.js";
import { addWaiting } from "../src/services/waitingMessages.js";
import {
  findWaitingNewcomers,
  noteFirstMessage,
  noteReplyTo,
  recordJoin,
  recordLeave,
} from "../src/services/newcomers.js";
import * as gamification from "../src/services/gamification.js";
import { whatIsPossible } from "../src/services/questFit.js";
import { dayKey } from "../src/utils/time.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeMember, fakeMessage, fakeUser } from "./helpers/discord.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const WELCOME = fakeId();
const GREETERS = fakeId();
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
const leave = (id: string) => guildMemberRemoveEvent.execute({ id } as never);
const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });
const watchOf = (discordId: string) => db.newcomerWatch.findFirst({ where: { user: { discordId } } });

beforeEach(async () => {
  // Noon in Baku.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.newcomerWatch.deleteMany();
  await setSetting(SETTING_KEYS.welcomeChannelId, WELCOME);
  await setSetting(SETTING_KEYS.greeterRoleId, GREETERS);
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

const welcome = fakeChannel(WELCOME);

function join(member = fakeMember()) {
  const guild = { ...fakeGuild([member]), channels: { fetch: vi.fn(async () => welcome) } };
  return guildMemberAddEvent.execute({ ...member, guild } as never);
}

const firstMessage = (discordId: string, joinedAt: Date | null = new Date(), extra = {}) =>
  noteFirstMessage({ discordId, username: "n", joinedAt, channelId: "c1", messageId: fakeId(), ...extra });

describe("joining and leaving", () => {
  // Each test starts later than the previous one: the raid limit looks back.
  let hours = 0;
  beforeEach(() => {
    welcome.sent.length = 0;
    hours += 72;
    advance(hours * 60 * MINUTE);
  });

  it("welcomes a member once, mentioning only them", async () => {
    const member = fakeMember();
    await join(member);
    expect(welcome.sent).toHaveLength(1);
    expect(welcome.sent[0].content).toContain(`<@${member.id}>`);
    expect(welcome.sent[0].allowedMentions).toEqual({ users: [member.id] });

    await leave(member.id);
    expect((await user(member.id)).leftAt).not.toBeNull();
    advance(DAY);
    await join({ ...member, joinedAt: new Date() });
    expect(await user(member.id)).toMatchObject({ leftAt: null, joinedAt: new Date() });
    expect(welcome.sent).toHaveLength(1);
  });

  it("ignores bots and members who opted out", async () => {
    const bot = fakeMember(fakeUser(undefined, "robot", true));
    await join(bot);
    expect(await db.user.count({ where: { discordId: bot.id } })).toBe(0);

    const hidden = fakeMember();
    await db.user.create({ data: { discordId: hidden.id, username: "", trackingOptOut: true } });
    await join(hidden);
    await leave(hidden.id);
    expect(await user(hidden.id)).toMatchObject({ username: "", joinedAt: null, leftAt: null });
    expect(welcome.sent).toHaveLength(0);
  });

  it("stops welcoming during a raid but still records everyone", async () => {
    const members = Array.from({ length: 12 }, () => fakeMember());
    await Promise.all(members.map((member) => join(member)));
    expect(welcome.sent).toHaveLength(5);
    expect(await db.user.count({ where: { discordId: { in: members.map((m) => m.id) } } })).toBe(12);
    advance(MINUTE);
    await join();
    expect(welcome.sent).toHaveLength(6);
  });

  it("stays silent without a welcome channel", async () => {
    await setSetting(SETTING_KEYS.welcomeChannelId, "");
    await join();
    expect(welcome.sent).toHaveLength(0);
  });
});

describe("first message", () => {
  it("is watched once even when several arrive together", async () => {
    const id = fakeId();
    await Promise.all([1, 2, 3].map(() => firstMessage(id)));
    expect(await db.newcomerWatch.count({ where: { user: { discordId: id } } })).toBe(1);
    expect((await user(id)).firstMessageAt).not.toBeNull();
  });

  it("is only recorded for people who joined long ago", async () => {
    const id = fakeId();
    await firstMessage(id, new Date(Date.now() - 15 * DAY));
    expect((await user(id)).firstMessageAt).not.toBeNull();
    expect(await watchOf(id)).toBeNull();
    expect(await noteReplyTo(id)).toBe(false);
  });

  it("belongs to a newcomer until the end of the fourteenth day, also for the quest about them", async () => {
    await db.user.deleteMany();
    const id = fakeId();
    // 05:00 in Baku, on a day that ends at 20:00 UTC.
    await firstMessage(id, new Date("2026-07-08T01:00:00Z"));
    for (const [now, isNew] of [["2026-07-21T20:30:00Z", true], ["2026-07-22T19:59:00Z", true], ["2026-07-22T20:01:00Z", false]] as const) {
      vi.setSystemTime(new Date(now));
      expect((await whatIsPossible("someone else", dayKey())).hasNewcomers).toBe(isNew);
      expect(await noteReplyTo(id)).toBe(isNew);
    }
  });

  it("gives a returning member their role back only after they accept the rules", async () => {
    const id = fakeId();
    await db.user.create({ data: { discordId: id, username: "n", firstMessageAt: new Date(0), xp: 5000, level: 8 } });
    await setSetting(SETTING_KEYS.activMemberRoleId, "77");
    const member = Object.assign(fakeMember(fakeUser(id)), { pending: true });
    const restore = vi.spyOn(gamification, "restoreRole").mockResolvedValue(undefined);
    const update = (before: boolean, after: boolean) =>
      guildMemberUpdateEvent.execute({ pending: before } as never, { ...member, pending: after } as never);
    await update(true, true);
    await update(false, false);
    expect(restore).not.toHaveBeenCalled();
    await update(true, false);
    expect(restore).toHaveBeenCalledTimes(1);
    restore.mockRestore();
    await setSetting(SETTING_KEYS.activMemberRoleId, "");
  });

  it("does not make someone who rejoins new again", async () => {
    const id = fakeId();
    await firstMessage(id, new Date(Date.now() - 300 * DAY));
    await db.user.update({ where: { discordId: id }, data: { firstMessageAt: new Date(Date.now() - 300 * DAY) } });
    await recordLeave(id);
    await recordJoin({ discordId: id, username: "n", joinedAt: new Date() });
    await firstMessage(id);
    expect(await watchOf(id)).toBeNull();
    expect(await noteReplyTo(id)).toBe(false);
  });
});

describe("replies to newcomers", () => {
  it("marks the watch answered once and credits the replier through messages", async () => {
    const newcomer = fakeUser();
    await processMessage(fakeMessage({ author: newcomer, joinedAt: new Date() }) as never);
    const helper = fakeUser();
    await processMessage(fakeMessage({ author: helper, repliedUser: newcomer, content: "Xoş gəldin!" }) as never);
    const { repliedAt } = (await watchOf(newcomer.id))!;
    expect(repliedAt).toEqual(new Date());
    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: helper.id } } });
    expect(day.newcomerReplies).toBe(1);

    advance(MINUTE);
    expect(await noteReplyTo(newcomer.id)).toBe(true);
    expect((await watchOf(newcomer.id))!.repliedAt).toEqual(repliedAt);
  });

  it("does not hold on to an old answer when someone joins or rejoins", async () => {
    const member = fakeMember(undefined, new Date(Date.now() - 100 * DAY));
    expect(await noteReplyTo(member.id)).toBe(false);
    await firstMessage(member.id, member.joinedAt);
    expect(await noteReplyTo(member.id)).toBe(false);
    await join({ ...member, joinedAt: new Date() });
    expect(await noteReplyTo(member.id)).toBe(true);
    advance(15 * DAY);
    expect(await noteReplyTo(member.id)).toBe(false);
  });
});

describe("introduction", () => {
  const fields = { doing: "Backend [x](https://evil.example)", learning: "Rust", fun: "" };
  const submit = async (member: ReturnType<typeof fakeMember>, channel = fakeChannel(), written: Record<string, string> = fields) => {
    const interaction = fakeInteraction({
      userId: member.id, username: member.user.username, customId: "welcome:submit", fields: written, member, channel,
    });
    await onboardingComponents.execute(interaction as never, ["submit"]);
    return { interaction, channel };
  };

  it("opens a modal and explains the server in both languages", async () => {
    const about = async () => {
      const interaction = fakeInteraction({ customId: "welcome:about" });
      await onboardingComponents.execute(interaction as never, ["about"]);
      return interaction;
    };
    // Features without a channel are not advertised.
    expect((await about()).last().embeds[0].fields).toHaveLength(2);
    expect((await about()).last().components).toEqual([]);
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "11");
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "22");
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const intro = fakeInteraction({ customId: "welcome:intro" });
      await onboardingComponents.execute(intro as never, ["intro"]);
      expect(intro.modals).toHaveLength(1);
      const shown = await about();
      expect(shown.last().ephemeral).toBe(true);
      expect(shown.last().embeds[0].fields).toHaveLength(4);
      expect(JSON.stringify(shown.last().components)).toContain("coffee:join");
      expect(shown.text()).not.toMatch(/\{\w+\}/);
    }
  });

  it("is posted once without pings and counts as the first message", async () => {
    const member = fakeMember();
    const channel = fakeChannel();
    await Promise.all([submit(member, channel), submit(member, channel)]);
    const { interaction } = await submit(member, channel);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].allowedMentions).toEqual({ parse: [] });
    expect(channel.sent[0].embeds[0].fields).toHaveLength(2);
    expect(channel.sent[0].embeds[0].fields![0].value).toContain("[x]\u200b");
    expect(interaction.text()).toContain("yalnız bir dəfə");
    const button = fakeInteraction({ userId: member.id, customId: "welcome:intro" });
    await onboardingComponents.execute(button as never, ["intro"]);
    expect(button.modals).toHaveLength(0);
    expect(button.last().ephemeral).toBe(true);

    const day = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: member.id } } });
    expect(day.messages).toBe(1);
    const watch = (await watchOf(member.id))!;
    expect(watch.channelId).toBe(channel.id);
    expect(await findMemberPost(watch.messageId)).toMatchObject({ discordId: member.id, kind: "intro" });
    expect(await db.waitingMessage.count({ where: { messageId: watch.messageId } })).toBe(1);
  });

  it("gives the newcomer something to do: a question on their topic, or today's", async () => {
    await db.waitingMessage.deleteMany();
    await db.dailyQuestion.deleteMany();
    const all = new PermissionsBitField(PermissionsBitField.All);
    const guild: any = { id: "1", channels: { cache: new Map() } };
    const place = { type: ChannelType.GuildText, isThread: () => false, permissionsFor: () => all };
    guild.channels.cache.set("55", place);
    const introduce = async () => {
      const member = Object.assign(fakeMember(), { guild });
      return (await submit(member)).interaction.last();
    };
    expect((await introduce()).components ?? []).toEqual([]);
    const question = await db.dailyQuestion.create({
      data: { question: "Hansı editor?", date: new Date("2026-07-08T00:00:00Z"), messageId: "5", channelId: "6", createdBy: "ai" },
    });
    const today = await introduce();
    expect(today.embeds[0].description).toContain("Hansı editor?");
    expect(JSON.stringify(today.components)).toContain(`daily:answer:${question.id}`);

    await firstMessage("asker");
    await addWaiting("asker", { channelId: "55", messageId: "76", topics: ["design"] });
    await addWaiting("asker", { channelId: "55", messageId: "77", topics: ["backend"] });
    advance(2 * 60 * MINUTE);
    const related = await introduce();
    expect(related.embeds[0].description).toContain("/1/55/77");
    expect(related.embeds[0].description).not.toMatch(/\{\w+\}|Hansı editor/);
    await db.dailyQuestion.deleteMany();
    await db.waitingMessage.deleteMany();
  });

  it("moves the watch from an earlier message without losing the reply", async () => {
    const member = fakeMember();
    await firstMessage(member.id);
    await noteReplyTo(member.id);
    const before = (await watchOf(member.id))!;
    advance(MINUTE);
    await submit(member);
    const after = (await watchOf(member.id))!;
    expect(after.messageId).not.toBe(before.messageId);
    expect(after).toMatchObject({ repliedAt: before.repliedAt, createdAt: before.createdAt });
  });

  it("can be tried again when the channel rejected it", async () => {
    const member = fakeMember();
    const broken = fakeChannel();
    broken.send = async () => { throw new Error("Missing Permissions"); };
    expect((await submit(member, broken)).interaction.last().embeds[0].description).toContain("\nRust");
    expect(await watchOf(member.id)).toBeNull();
    expect((await submit(member)).channel.sent).toHaveLength(1);
  });

  it("is not used up by empty fields, and not offered during a timeout", async () => {
    const member = fakeMember();
    const { interaction, channel } = await submit(member, undefined, { doing: "   ", learning: "Rust", fun: "" });
    expect(interaction.text()).toContain("Birinci sual boş qalıb");
    expect(interaction.text()).toContain("Rust");
    expect(channel.sent).toEqual([]);
    const press = async () => {
      const button = fakeInteraction({ member, userId: member.id, customId: "welcome:intro" });
      await onboardingComponents.execute(button as never, ["intro"]);
      return button.modals.length;
    };
    expect(await press()).toBe(1);
    Object.assign(member, { communicationDisabledUntilTimestamp: Date.now() + 60_000 });
    expect(await press()).toBe(0);
  });

  it("is not available to members who opted out", async () => {
    const member = fakeMember();
    await db.user.create({ data: { discordId: member.id, username: "", trackingOptOut: true } });
    const { channel } = await submit(member);
    expect(channel.sent).toHaveLength(0);
    expect(await user(member.id)).toMatchObject({ username: "" });
  });
});

describe("greeter alerts", () => {
  const channels = new Map<string, ReturnType<typeof fakeChannel>>();
  const client = { channels: { fetch: async (id: string) => channels.get(id) ?? null } } as never;
  let channel: ReturnType<typeof fakeChannel>;

  beforeEach(() => {
    channel = fakeChannel();
    channel.messages.fetch = vi.fn(async () => new Collection());
    // Without a guild the number of greeters is not checked.
    delete channel.guild;
    channels.set(channel.id, channel);
  });

  it("asks only the greeters, once, after 20 minutes", async () => {
    const id = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id });
    advance(19 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(0);
    advance(2 * MINUTE);
    await Promise.all([runNewcomerAlerts(client), runNewcomerAlerts(client)]);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].content).toContain(`<@&${GREETERS}>`);
    expect(channel.sent[0].content).not.toContain(id);
    expect(channel.sent[0].allowedMentions).toEqual({ roles: [GREETERS], repliedUser: false });
  });

  it("says when the first message is a question", async () => {
    const id = fakeId();
    const { messageId } = await firstMessage(id, new Date(), { channelId: channel.id }).then(async () => (await watchOf(id))!);
    await addWaiting(id, { channelId: channel.id, messageId, topics: ["career"] });
    advance(21 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent[0].content).toContain("ilk mesajında sual verib");
    // An introduction names topics as well, but asks nothing.
    const other = fakeId();
    await firstMessage(other, new Date(), { channelId: channel.id });
    const intro = (await watchOf(other))!.messageId;
    await addWaiting(other, { channelId: channel.id, messageId: intro, topics: ["career"] });
    await noteMemberPost(other, intro, "intro");
    advance(21 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent[1].content).toContain("ilk mesajını yazıb");
  });

  it("keeps the question when the greeting was missed while the bot was offline", async () => {
    const id = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id });
    const { messageId } = (await watchOf(id))!;
    await addWaiting(id, { channelId: channel.id, messageId, isQuestion: true });
    const greeting = {
      author: { id: "greeter", bot: false }, content: "Salam, xoş gəldin!", channelId: channel.id, attachments: { size: 0 },
      reference: { messageId }, mentions: { users: new Map() }, createdTimestamp: Date.now(),
    };
    channel.messages.fetch = vi.fn(async () => new Collection([["1", greeting]]));
    advance(21 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(0);
    expect((await watchOf(id))!.repliedAt).not.toBeNull();
    expect(await db.waitingMessage.count({ where: { messageId } })).toBe(1);
    // A real answer does close it.
    await db.newcomerWatch.updateMany({ data: { repliedAt: null } });
    greeting.content = "Paketi yenidən quraşdır, düzələcək";
    await runNewcomerAlerts(client);
    expect(await db.waitingMessage.count({ where: { messageId } })).toBe(0);
  });

  it("does nothing without a greeter role, after a reply, or after leaving", async () => {
    const [quiet, answered, left] = [fakeId(), fakeId(), fakeId()];
    for (const id of [quiet, answered, left]) await firstMessage(id, new Date(), { channelId: channel.id });
    await noteReplyTo(answered);
    await leave(left);
    advance(30 * MINUTE);
    await setSetting(SETTING_KEYS.greeterRoleId, "");
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(0);
    expect((await watchOf(quiet))!.alertedAt).toBeNull();
    await setSetting(SETTING_KEYS.greeterRoleId, GREETERS);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
    expect((await watchOf(quiet))!.alertedAt).not.toBeNull();
  });

  it("reminds the greeters once, the next day, and only of what is still waiting", async () => {
    const [quiet, answered] = [fakeId(), fakeId()];
    for (const id of [quiet, answered]) await firstMessage(id, new Date(), { channelId: channel.id });
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(2);
    await noteReplyTo(answered);
    advance(19 * 60 * MINUTE + 50 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(2);
    vi.setSystemTime(new Date("2026-07-09T06:00:00Z"));
    for (let i = 0; i < 2; i++) await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(3);
    expect(channel.sent[2]).toMatchObject({
      content: expect.stringContaining("salam deməyə vaxtı olan var"),
      allowedMentions: { roles: [GREETERS], repliedUser: false },
    });
    advance(24 * 60 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(3);
  });

  it("does not remind the greeters when members who know the topic were asked", async () => {
    const id = fakeId();
    const messageId = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id, messageId });
    await addWaiting(id, { channelId: channel.id, messageId, topics: ["data"] });
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    // The call stays known when a greeting without "reply" takes the message off the list.
    await noteMemberPost(id, fakeId(), "question");
    await db.waitingMessage.deleteMany({ where: { messageId } });
    advance(24 * 60 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
  });

  it("reminds the greeters when only someone else, or an earlier question, was asked about", async () => {
    const [id, other] = [fakeId(), fakeId()];
    await db.user.create({ data: { discordId: id, username: "" } });
    await noteMemberPost(id, fakeId(), "question");
    advance(60 * MINUTE);
    await firstMessage(id, new Date(), { channelId: channel.id, messageId: fakeId() });
    await firstMessage(other, new Date(), { channelId: channel.id, messageId: fakeId() });
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    await noteMemberPost(other, fakeId(), "question");
    const before = channel.sent.length;
    advance(24 * 60 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(before + 1);
  });

  it("takes a greeter's plain welcome for an answer, but nobody else's talk", async () => {
    const id = fakeId();
    const messageId = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id, messageId });
    await addWaiting(id, { channelId: channel.id, messageId });
    advance(70 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
    const say = async (isGreeter: boolean) => {
      const message = fakeMessage({ channel, content: "Xoş gəldin! Nə üzərində işləyirsən?" });
      if (isGreeter) message.member.roles.cache.add(GREETERS);
      await processMessage(message as never);
    };
    await say(false);
    expect((await watchOf(id))!.repliedAt).toBeNull();
    await say(true);
    expect((await watchOf(id))!.repliedAt).not.toBeNull();
    expect(await db.waitingMessage.count({ where: { messageId } })).toBe(0);
    vi.setSystemTime(new Date("2026-07-09T06:00:00Z"));
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
  });

  it("is not called off by a mention elsewhere, nor by a greeting for someone else", async () => {
    const [first, second] = [fakeUser(), fakeUser()];
    for (const { id } of [first, second]) {
      const messageId = fakeId();
      await firstMessage(id, new Date(), { channelId: channel.id, messageId });
      await addWaiting(id, { channelId: channel.id, messageId });
    }
    await processMessage(fakeMessage({ content: "Ona kimsə salam yazıb?", mentions: [first] }) as never);
    expect((await watchOf(first.id))!.repliedAt).toBeNull();
    advance(35 * MINUTE);
    await runNewcomerAlerts(client);
    const greeting = fakeMessage({ channel, content: "Xoş gəldin! Nə qurursan?", mentions: [first] });
    greeting.member.roles.cache.add(GREETERS);
    await processMessage(greeting as never);
    expect((await watchOf(first.id))!.repliedAt).not.toBeNull();
    expect((await watchOf(second.id))!.repliedAt).toBeNull();
  });

  it("is called off by a greeting in the thread, or one that names a member who can help", async () => {
    const [inThread, inChannel] = [fakeUser(), fakeUser()];
    const messageId = fakeId();
    await firstMessage(inThread.id, new Date(), { channelId: channel.id, messageId });
    await processMessage(fakeMessage({ channel: { ...fakeChannel(), id: messageId }, content: "Xoş gəldin!", mentions: [inThread] }) as never);
    expect((await watchOf(inThread.id))!.repliedAt).not.toBeNull();

    const waiting = { channelId: channel.id, messageId: fakeId() };
    await firstMessage(inChannel.id, new Date(), waiting);
    await addWaiting(inChannel.id, waiting);
    advance(35 * MINUTE);
    await runNewcomerAlerts(client);
    const guide = fakeUser();
    await db.user.create({ data: { discordId: guide.id, username: "", joinedAt: new Date("2024-01-01") } });
    const greeting = fakeMessage({ channel, content: "Xoş gəldin! Kanalları sənə o göstərər", mentions: [guide] });
    greeting.member.roles.cache.add(GREETERS);
    await processMessage(greeting as never);
    expect((await watchOf(inChannel.id))!.repliedAt).not.toBeNull();
  });

  it("is over once the newcomer gets any reply, also for the helpers", async () => {
    const newcomer = fakeUser();
    const messageId = fakeId();
    await firstMessage(newcomer.id, new Date(), { channelId: channel.id, messageId });
    await addWaiting(newcomer.id, { channelId: channel.id, messageId });
    advance(45 * MINUTE);
    await processMessage(fakeMessage({ channel, repliedUser: newcomer, content: "Xoş gəldin aramıza" }) as never);
    expect(await db.waitingMessage.count({ where: { messageId } })).toBe(0);
  });

  it("waits for the morning and gives up after a day", async () => {
    vi.setSystemTime(new Date("2026-07-08T18:50:00Z")); // 22:50 in Baku
    const id = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id });
    advance(25 * MINUTE);
    await runNewcomerAlerts(client);
    vi.setSystemTime(new Date("2026-07-09T04:59:00Z"));
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(0);
    vi.setSystemTime(new Date("2026-07-09T05:00:00Z"));
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);

    const late = fakeId();
    await firstMessage(late, new Date(), { channelId: channel.id });
    await noteReplyTo(id);
    advance(25 * 60 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
  });

  it("does not take a pinned message for a greeting", async () => {
    const id = fakeId();
    const messageId = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id, messageId });
    const pin = { author: { id: "moderator", bot: false }, system: true, reference: { messageId }, mentions: { users: new Map() }, createdTimestamp: Date.now() };
    channel.messages.fetch = vi.fn(async () => new Collection([["1", pin]]));
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
    expect((await watchOf(id))!.repliedAt).toBeNull();
  });

  it("notices an answer that did not use the reply function", async () => {
    const id = fakeId();
    await firstMessage(id, new Date(), { channelId: channel.id });
    const createdAt = new Date();
    const at = { reference: null, createdTimestamp: createdAt.getTime() };
    channel.messages.fetch = vi.fn(async () => new Collection([
      ["1", { author: { id, bot: false }, mentions: { users: new Map([[id, {}]]) }, ...at }],
      ["3", { author: { id: "y", bot: false }, mentions: { users: new Map([[id, {}]]) }, ...at, createdTimestamp: at.createdTimestamp + 5 }],
      ["2", { author: { id: "x", bot: false }, mentions: { users: new Map([[id, {}]]) }, ...at }],
    ]));
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(0);
    expect((await watchOf(id))!.repliedAt).toEqual(createdAt);
  });

  it("tries again when Discord was unreachable", async () => {
    await firstMessage(fakeId(), new Date(), { channelId: channel.id });
    advance(30 * MINUTE);
    const { send } = channel;
    channel.send = async () => { throw new Error("getaddrinfo ENOTFOUND discord.com"); };
    await runNewcomerAlerts(client);
    channel.send = send;
    await runNewcomerAlerts(client);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
  });

  it("does not retry a failed alert and caps alerts per run", async () => {
    const broken = fakeChannel();
    broken.messages.fetch = vi.fn(async () => { throw new Error("Missing Access"); });
    delete broken.guild;
    broken.send = vi.fn(async () => { throw Object.assign(new Error("Unknown message"), { status: 400 }); });
    channels.set(broken.id, broken);
    await firstMessage(fakeId(), new Date(), { channelId: broken.id });
    await firstMessage(fakeId(), new Date(), { channelId: "deleted" });
    advance(MINUTE);
    for (let i = 0; i < 5; i++) await firstMessage(fakeId(), new Date(), { channelId: channel.id });
    advance(30 * MINUTE);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(1);
    await runNewcomerAlerts(client);
    await runNewcomerAlerts(client);
    expect(channel.sent).toHaveLength(5);
    expect(broken.send).toHaveBeenCalledTimes(1);
    expect(await findWaitingNewcomers(new Date(0), new Date(), null, 10)).toEqual([]);
  });
});
