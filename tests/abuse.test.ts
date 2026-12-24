import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { thanksCommand } from "../src/commands/thanks.js";
import { dailyComponents } from "../src/components/daily.js";
import { resultEmbed } from "../src/components/pulse.js";
import { runNewcomerAlerts } from "../src/cron/newcomerAlerts.js";
import { talkingMembers } from "../src/cron/voiceActivity.js";
import { summarisePulse } from "../src/domain/pulse.js";
import { messageDeleteEvent } from "../src/events/messageDelete.js";
import { postDailyQuestion } from "../src/services/dailyQuestion.js";
import { db } from "../src/services/database.js";
import { giveThanks } from "../src/services/kudos.js";
import { processMessage } from "../src/services/messageActivity.js";
import { clearSettingsCache, setSetting, SETTING_KEYS } from "../src/services/settings.js";
import { fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeMember, fakeMessage, fakeUser } from "./helpers/discord.js";

vi.mock("../src/services/ai.js", () => ({ generateDailyQuestion: async () => null, generateText: async () => null }));

const MINUTE = 60_000;
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.setting.deleteMany();
  clearSettingsCache();
});
afterEach(() => vi.useRealTimers());

it("does not call the greeters again when an announced message is deleted", async () => {
  const channel = fakeChannel();
  channel.messages.fetch = async () => null;
  channel.guild = { roles: { cache: new Map([["g", { members: { size: 3 } }]]) } };
  await setSetting(SETTING_KEYS.greeterRoleId, "g");
  const author = fakeUser();
  for (let i = 0; i < 3; i++) {
    const message = fakeMessage({ author, channel, content: `Salam hamıya, mən yeniyəm ${i}`, joinedAt: new Date() });
    await processMessage(message as never);
    advance(25 * MINUTE);
    await runNewcomerAlerts({ channels: { fetch: async () => channel } } as never);
    await messageDeleteEvent.execute(message as never);
  }
  expect(channel.sent).toHaveLength(1);
});

it("pays for three thanks a day, also when ten arrive at once", async () => {
  const receiver = { id: fakeId(), username: "r", bot: false, isMember: true };
  await Promise.all(Array.from({ length: 10 }, () => giveThanks({ giver: { id: fakeId(), username: "alt" }, receiver })));
  const user = await db.user.findUniqueOrThrow({ where: { discordId: receiver.id }, include: { activity: true, transactions: true } });
  expect(user.activity[0].thanksReceived).toBe(10);
  expect(user.transactions.filter(({ description }) => description.startsWith("Thanks"))).toHaveLength(3);
});

it("explains a refused thanks once a minute", async () => {
  const author = fakeUser();
  const message = () => fakeMessage({ author, content: "!thanks", guild: fakeGuild() });
  const messages = [message(), message(), message()];
  for (const each of messages.slice(0, 2)) await thanksCommand.execute(each as never, []);
  advance(MINUTE);
  await thanksCommand.execute(messages[2] as never, []);
  expect(messages.map(({ replies }) => replies.length)).toEqual([1, 0, 1]);
});

it("checks where an answer goes, not where the form was opened", async () => {
  const channel = fakeChannel();
  await setSetting(SETTING_KEYS.dailyQuestionChannelId, channel.id);
  const client = { channels: { fetch: async () => channel } };
  await postDailyQuestion(client as never);
  const question = await db.dailyQuestion.findFirstOrThrow({ where: { channelId: channel.id } });
  const posts = channel.sent.length;
  const guild = fakeGuild();
  guild.channels.cache.set(channel.id, channel);
  const answer = async (permissions: bigint) => {
    channel.permissionsFor = () => new PermissionsBitField(permissions);
    const form = fakeInteraction({ guild, customId: `daily:submit:${question.id}`, fields: { answer: "Bu gün testlər yazdım" } });
    Object.assign(form, { client });
    await dailyComponents.execute(form as never, ["submit", question.id]);
    return channel.sent.length - posts;
  };
  expect(await answer(PermissionFlagsBits.ViewChannel)).toBe(0);
  expect(await answer(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessagesInThreads)).toBe(1);
});

it("does not count a voice channel where nobody can speak", () => {
  let afkChannelId = "";
  const talking = (...members: ReturnType<typeof fakeMember>[]) => {
    const guild = Object.assign(fakeGuild(), { afkChannelId });
    guild.channels.cache.set("v", { id: "v", isVoiceBased: () => true, members: new Map(members.map((m) => [m.id, m])) });
    return talkingMembers(guild as never).length;
  };
  const person = (voice = {}, bot = false) =>
    ({ ...fakeMember({ ...fakeUser(), bot } as never), voice: { deaf: false, mute: false, ...voice } }) as never;
  const muted = { mute: true };
  expect([talking(person(muted), person(muted)), talking(person(muted), person()), talking(person())]).toEqual([0, 2, 0]);
  // Someone who cannot hear the others is not in the conversation, nor is a music bot.
  expect(talking(person(), person({ deaf: true }))).toBe(0);
  expect(talking(person(), person({}, true))).toBe(0);
  afkChannelId = "v";
  expect(talking(person(), person())).toBe(0);
});

it("shows how votes are spread only when there are enough", () => {
  const text = (votes: number) => {
    const pulse = { id: "p", dimension: "energy", channelId: null, messageId: null, result: null, previous: null } as const;
    return resultEmbed("az", pulse, summarisePulse(Array(votes).fill(4))!, false).data.description;
  };
  expect(text(9)).not.toContain("%");
  expect(text(10)).toContain("100%");
});
