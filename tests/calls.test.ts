import { Collection } from "discord.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runNewcomerAlerts } from "../src/cron/newcomerAlerts.js";
import { messageDeleteEvent } from "../src/events/messageDelete.js";
import { db } from "../src/services/database.js";
import { askAboutWaitingQuestions } from "../src/services/helpers.js";
import { cleanUp } from "../src/services/housekeeping.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { processMessage } from "../src/services/messageActivity.js";
import { noteIntro } from "../src/services/newcomers.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { addWaiting } from "../src/services/waitingMessages.js";
import { BOT_USER, fakeChannel, fakeId, fakeMessage, fakeUser } from "./helpers/discord.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const GREETERS = fakeId();
const HELLO = "Salam hamıya, mən yeniyəm";
const QUESTION = "Postgres-də indeksi necə seçirsiniz?";
const CLOSED = "çağırış\n-# ✅ Cavab yazılıb.";

let channel: ReturnType<typeof fakeChannel>;
let edits: string[];
let members: Map<string, unknown>;
let client: never;

const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.waitingMessage.deleteMany();
  await db.newcomerWatch.deleteMany();
  await db.memberPost.deleteMany();
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await setSetting(SETTING_KEYS.greeterRoleId, GREETERS);
  edits = [];
  members = new Map();
  channel = fakeChannel();
  Object.assign(channel, {
    guild: { members: { cache: members }, roles: { cache: new Map([[GREETERS, { members: { size: 2 } }]]) } },
  });
  channel.messages.fetch = vi.fn(async (what: unknown) =>
    typeof what === "object"
      ? new Collection()
      : { content: "çağırış", edit: async ({ content }: { content: string }) => void edits.push(content) }) as never;
  client = { channels: { fetch: async () => channel }, user: BOT_USER } as never;
});

afterEach(async () => {
  await setSetting(SETTING_KEYS.greeterRoleId, "");
  vi.useRealTimers();
});

async function say(author: ReturnType<typeof fakeUser>, content: string, extra: { member?: object; [key: string]: unknown } = {}) {
  const message = fakeMessage({ author, channel, content, ...extra });
  Object.assign(message, { client }, extra.member && { member: extra.member });
  await processMessage(message as never);
  return message;
}

async function addHelper(helpTopics: string) {
  const user = fakeUser();
  members.set(user.id, { id: user.id });
  await db.user.create({ data: { discordId: user.id, username: "", helpTopics, lastActive: new Date() } });
  return user;
}

async function callHelpers() {
  const helper = await addHelper("data");
  const question = await say(fakeUser(), QUESTION);
  advance(61 * MINUTE);
  await askAboutWaitingQuestions(client);
  expect(channel.sent).toHaveLength(1);
  advance(MINUTE);
  return { helper, question };
}

const openCalls = () => db.memberPost.count({ where: { NOT: { callFor: null } } });

it("does not call a question answered because others chat", async () => {
  await callHelpers();
  await say(fakeUser(), "😂");
  expect(await db.waitingMessage.count()).toBe(1);
  await say(fakeUser(), "Dünənki oyun əla idi");
  expect(edits).toEqual([]);
  expect(await openCalls()).toBe(1);

});

it("calls a question answered when the helper writes without reply", async () => {
  const { helper } = await callHelpers();
  await say(helper, "EXPLAIN ilə yoxlamaq lazımdır");
  expect(edits).toEqual([CLOSED]);
});

it("closes the alert when the newcomer is greeted after the channel moved on", async () => {
  const newcomer = fakeUser();
  const first = await say(newcomer, HELLO, { joinedAt: new Date() });
  advance(2 * MINUTE);
  await say(fakeUser(), "Dünənki oyun əla idi");
  advance(20 * MINUTE);
  await runNewcomerAlerts(client);
  await say(fakeUser(), "Bu gün də oynayırlar");
  expect(edits).toEqual([]);
  await say(fakeUser(), "Xoş gəldin, nə ilə məşğulsan?", { repliedUser: newcomer, referenceId: first.id });
  expect(edits).toEqual([CLOSED]);
});

it("closes the alert when the introduction that followed is answered", async () => {
  const newcomer = fakeUser();
  await say(newcomer, HELLO, { joinedAt: new Date() });
  advance(21 * MINUTE);
  await runNewcomerAlerts(client);
  const intro = fakeId();
  await noteIntro({ discordId: newcomer.id, username: "n", joinedAt: new Date(), channelId: "intros", messageId: intro });
  await noteMemberPost(newcomer.id, intro, "intro");
  await say(fakeUser(), "Xoş gəldin", { repliedUser: BOT_USER, referenceId: intro });
  expect(edits).toEqual([CLOSED]);
});

it("does not speak of a question when a newcomer only introduced themselves", async () => {
  const helper = await addHelper("backend");
  const { id } = fakeUser();
  await db.user.create({ data: { discordId: id, username: "", joinedAt: new Date(), firstMessageAt: new Date() } });
  await noteMemberPost(id, "intro", "intro");
  await addWaiting(id, { channelId: channel.id, messageId: "intro", topics: ["backend"] });
  advance(61 * MINUTE);
  await askAboutWaitingQuestions(client);
  const call = await db.memberPost.findFirstOrThrow({ where: { callFor: "intro" } });
  const reply = await say(helper, "Salam, xoş gəldin", { repliedUser: BOT_USER, referenceId: call.messageId });
  expect(reply.replies).toHaveLength(1);
  expect(reply.replies[0].content).toContain("təqdimat");
  expect(reply.replies[0].content).not.toContain("sual");
});

it("forgets which message a call is about after a week, or when it is deleted", async () => {
  await callHelpers();
  advance(6 * DAY);
  await cleanUp();
  expect(await openCalls()).toBe(1);
  advance(2 * DAY);
  await cleanUp();
  expect(await db.memberPost.findMany({ select: { callFor: true, channelId: true } })).toEqual([{ callFor: null, channelId: null }]);

  await db.memberPost.deleteMany();
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  channel.sent.length = 0;
  const { question } = await callHelpers();
  await messageDeleteEvent.execute({ id: question.id, client } as never);
  expect(await openCalls()).toBe(0);
});

const CHATTER = "Dünənki oyun əla idi";
const DOCKER = "Docker şəklini necə kiçildirsiniz?";
const missed = async (id: string) => (await db.user.findUniqueOrThrow({ where: { discordId: id } })).helpMissed;
const callAbout = async (messageId: string) => (await db.memberPost.findFirstOrThrow({ where: { callFor: messageId } })).messageId;
const listed = () => db.waitingMessage.count({ where: { talkedAt: null } });

it("still notices the answer after others have chatted", async () => {
  const { helper, question } = await callHelpers();
  await say(fakeUser(), CHATTER);
  expect([await listed(), await openCalls(), await missed(helper.id)]).toEqual([0, 1, 1]);
  await say(helper, "EXPLAIN ilə yoxlamaq lazımdır");
  expect(edits).toEqual([CLOSED]);
  expect(await missed(helper.id)).toBe(0);
  expect(await db.waitingMessage.findUnique({ where: { messageId: question.id } })).toBeNull();
});

it("does not call a question answered when its call is only greeted", async () => {
  const { helper, question } = await callHelpers();
  const { messageId } = await db.memberPost.findFirstOrThrow({ where: { callFor: question.id } });
  await say(helper, "Salam, xoş gəldin! Hansı şəhərdənsən?", { repliedUser: BOT_USER, referenceId: messageId });
  expect(edits).toEqual([]);
  expect([await listed(), await openCalls()]).toEqual([1, 1]);
  await say(helper, "EXPLAIN ilə yoxla", { repliedUser: BOT_USER, referenceId: messageId });
  expect(edits).toEqual([CLOSED]);
});

it("takes what a helper writes for the answer only within half an hour of the call", async () => {
  await callHelpers().then(async ({ helper }) => {
    advance(31 * MINUTE);
    await say(helper, CHATTER);
  });
  expect(edits).toEqual([]);
  expect([await listed(), await openCalls()]).toEqual([1, 1]);
});

it("still notices that the author found it, or an answer in a thread, after others have chatted", async () => {
  const { question } = await callHelpers();
  await say(fakeUser(), CHATTER);
  await say(question.author, "Həll oldu, sağ olun");
  expect(edits).toEqual([CLOSED]);

  const again = await say(fakeUser(), DOCKER);
  advance(61 * MINUTE);
  await noteMemberPost(again.author.id, "call", "question", { messageId: again.id, channelId: channel.id });
  await say(fakeUser(), "Çox mərhələli build işlət", { channel: { ...channel, id: again.id } });
  expect(edits).toEqual([CLOSED, CLOSED]);
});

it("does not take a helper's emoji for the answer, nor a greeter's for the greeting", async () => {
  const { helper } = await callHelpers();
  await say(helper, "😂");
  expect(edits).toEqual([]);

  const greeter = { roles: { cache: new Map([[GREETERS, {}]]) } };
  const newcomer = fakeUser();
  await say(newcomer, HELLO, { joinedAt: new Date() });
  advance(21 * MINUTE);
  await runNewcomerAlerts(client);
  await say(fakeUser(), "😂", { member: greeter });
  expect(edits).toEqual([]);
  await say(fakeUser(), "Xoş gəldin!", { member: greeter });
  expect(edits).toEqual([CLOSED]);
});

it("closes the alert when the newcomer is greeted by name after others have chatted", async () => {
  const newcomer = fakeUser();
  await say(newcomer, HELLO, { joinedAt: new Date() });
  await say(fakeUser(), CHATTER);
  advance(21 * MINUTE);
  await runNewcomerAlerts(client);
  await say(fakeUser(), "Xoş gəldin!", { mentions: [newcomer] });
  expect(edits).toEqual([CLOSED]);
});

it("closes only the call whose question was answered", async () => {
  const { helper, question } = await callHelpers();
  const first = await callAbout(question.id);
  advance(DAY);
  const second = await say(question.author, DOCKER);
  await noteMemberPost(question.author.id, "second", "question", { messageId: second.id, channelId: channel.id });
  await say(helper, "İndeksi sorğuya görə seç", { repliedUser: BOT_USER, referenceId: first });
  expect(edits).toEqual([CLOSED]);
  expect(await callAbout(second.id)).toBe("second");
  expect(await listed()).toBe(1);
});

it("does not take a greeting for an answer to the newcomer's question", async () => {
  await addHelper("data");
  const newcomer = fakeUser();
  const question = await say(newcomer, QUESTION, { joinedAt: new Date() });
  advance(61 * MINUTE);
  await askAboutWaitingQuestions(client);
  const elsewhere = fakeChannel();
  const hello = await say(newcomer, "Hamıya salam", { channel: elsewhere });
  await say(fakeUser(), "Xoş gəldin!", { channel: elsewhere, repliedUser: newcomer, referenceId: hello.id });
  expect(edits).toEqual([]);
  // The introduction does not take the place of the question either.
  await noteIntro({ discordId: newcomer.id, username: "n", joinedAt: new Date(), channelId: "intros", messageId: "intro" });
  expect(await callAbout(question.id)).toBeTruthy();
});

it("tells an answer by name from a later question to the same member", async () => {
  const { question } = await callHelpers();
  advance(3 * 60 * MINUTE);
  await say(fakeUser(), "sabahkı görüşə gəlirsən?", { mentions: [question.author] });
  expect(edits).toEqual([]);
  await say(fakeUser(), "EXPLAIN ilə yoxlamaq lazımdır", { mentions: [question.author] });
  expect(edits).toEqual([CLOSED]);
});
