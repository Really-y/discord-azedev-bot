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

async function say(author: ReturnType<typeof fakeUser>, content: string, extra: object = {}) {
  const message = fakeMessage({ author, channel, content, ...extra });
  Object.assign(message, { client });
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
