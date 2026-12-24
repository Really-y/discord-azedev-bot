import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickReminderTopic } from "../src/domain/reengagement.js";
import { db } from "../src/services/database.js";
import { track } from "../src/services/progress.js";
import { sendReminders } from "../src/services/reengagement.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { dayKey, dayKeyToDate } from "../src/utils/time.js";
import { fakeId, serialise } from "./helpers/discord.js";
import type { SentPayload } from "./helpers/discord.js";

const DAY = 86_400_000;
const advance = (days: number) => vi.setSystemTime(Date.now() + days * DAY);
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });
const noWait = vi.fn(async () => undefined);

let sent: { to: string; payload: SentPayload }[] = [];
let sendError: Error | null = null;
const client = {
  channels: { fetch: async (id: string) => (id === "gone" ? null : { guildId: "77" }) },
  users: {
    fetch: async (to: string) => ({
      send: async (payload: unknown) => {
        if (sendError) throw sendError;
        sent.push({ to, payload: serialise("send", payload) });
      },
    }),
  },
} as never;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T14:00:00Z") });
  await setSetting(SETTING_KEYS.language, "az");
  await db.user.deleteMany({ where: { activity: { none: {} } } });
  await db.dailyQuestion.deleteMany();
  await db.communityGoal.deleteMany();
  sent = [];
  sendError = null;
  noWait.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

const postQuestion = (channelId: string | null = "5") =>
  db.dailyQuestion.create({
    data: { question: "Bu gün nə öyrəndin?", date: dayKeyToDate(dayKey()), createdBy: "AI", channelId, messageId: "6" },
  });

async function member(data: Partial<Parameters<typeof db.user.create>[0]["data"]> = {}) {
  const discordId = fakeId();
  await db.user.create({ data: { discordId, username: "m", dmOptIn: true, lastActive: daysAgo(8), ...data } as never });
  return discordId;
}

describe("reminder topic", () => {
  const post = { guildId: "1", channelId: "2", messageId: "3" };
  it("prefers the question, then the goal, then nothing", () => {
    expect(pickReminderTopic({ question: { ...post, text: "Sual?" }, read: null, goal: post }, true)).toEqual({
      kind: "question", question: "Sual?", url: "https://discord.com/channels/1/2/3",
    });
    expect(pickReminderTopic({ question: null, read: null, goal: post }, false)?.kind).toBe("goal");
    expect(pickReminderTopic({ question: null, read: null, goal: null }, true)).toBeNull();
  });
  it("shortens an oversized question", () => {
    const topic = pickReminderTopic({ question: { ...post, text: "a".repeat(5000) }, read: null, goal: null }, false);
    expect(topic?.kind === "question" && topic.question.length).toBe(1000);
  });
});

describe("sendReminders", () => {
  it("writes only to members who asked for it and are 7 to 30 days away", async () => {
    await postQuestion();
    const due = await member();
    await member({ dmOptIn: false });
    await member({ trackingOptOut: true });
    await member({ leftAt: new Date() });
    await member({ lastActive: daysAgo(6) });
    await member({ lastActive: daysAgo(31) });
    await member({ lastActive: null });
    await member({ reminderCount: 2, lastReminderAt: daysAgo(10) });
    await member({ reminderCount: 1, lastReminderAt: daysAgo(5) });
    expect(await sendReminders(client, noWait)).toBe(1);
    expect(sent.map((dm) => dm.to)).toEqual([due]);
    const json = JSON.stringify(sent[0].payload);
    expect(json).toContain("Bu gün nə öyrəndin?");
    expect(json).toContain("https://discord.com/channels/77/5/6");
    expect(json).toContain("prefs:dmoff");
  });

  it("sends at most two per absence, a week apart, and starts over after a return", async () => {
    const id = await member();
    const days: number[] = [];
    const run = async (from: number, to: number) => {
      for (let day = from; day < to; day++) {
        if (!(await db.dailyQuestion.findFirst({ where: { date: dayKeyToDate(dayKey()) } }))) await postQuestion();
        if ((await sendReminders(client, noWait)) > 0) days.push(day);
        advance(1);
      }
    };
    await run(0, 25);
    expect(days).toEqual([0, 7]);
    await track({ discordId: id, username: "m", metrics: { messages: 1 } });
    await run(25, 40);
    expect(days).toEqual([0, 7, 32, 39]);
  });

  it("offers something to read to whoever did not come back for a question", async () => {
    const answered = await db.dailyQuestion.create({
      data: { question: "Ən faydalı alətin?", date: dayKeyToDate(dayKey(daysAgo(3))), createdBy: "AI", channelId: "5", messageId: "60" },
    });
    for (let i = 0; i < 4; i++) {
      const { id } = await db.user.create({ data: { discordId: fakeId(), username: "" } });
      await db.dailyParticipation.create({ data: { questionId: answered.id, userId: id, response: "" } });
    }
    await postQuestion();
    const first = await member();
    const second = await member({ reminderCount: 1, lastReminderAt: daysAgo(8), lastActive: daysAgo(16) });
    expect(await sendReminders(client, noWait)).toBe(2);
    const to = (id: string) => JSON.stringify(sent.find((dm) => dm.to === id)!.payload);
    expect(to(first)).toContain("Bu gün nə öyrəndin?");
    expect(to(second)).toContain("Ən faydalı alətin?");
    expect(to(second)).toContain("Cavab sayı: 4");
    expect(to(second)).toContain("/77/5/60");
    expect(to(second)).not.toMatch(/\{\w+\}/);
    await db.dailyParticipation.deleteMany({ where: { questionId: answered.id } });
  });

  it("does not write twice when two runs overlap", async () => {
    await postQuestion();
    await member();
    await Promise.all([sendReminders(client, noWait), sendReminders(client, noWait)]);
    expect(sent).toHaveLength(1);
  });

  it("falls back to the running goal and sends nothing when nothing is new", async () => {
    const id = await member();
    expect(await sendReminders(client, noWait)).toBe(0);
    expect(await user(id)).toMatchObject({ reminderCount: 0, lastReminderAt: null });

    await postQuestion("gone");
    await db.communityGoal.create({
      data: { week: "2026-W28", metric: "replies", target: 40, startDay: "2026-07-06", endDay: "2026-07-12", channelId: "8", messageId: "9" },
    });
    await setSetting(SETTING_KEYS.language, "en");
    expect(await sendReminders(client, noWait)).toBe(1);
    expect(JSON.stringify(sent[0].payload)).toContain("https://discord.com/channels/77/8/9");
    expect(JSON.stringify(sent[0].payload)).not.toMatch(/\{\w+\}/);
  });

  it("turns reminders off only when direct messages are closed", async () => {
    await postQuestion();
    const id = await member();
    sendError = Object.assign(new Error("Service unavailable"), { code: 0 });
    expect(await sendReminders(client, noWait)).toBe(0);
    // It did not arrive, so it does not use up one of the two.
    expect(await user(id)).toMatchObject({ dmOptIn: true, reminderCount: 0, lastReminderAt: null });
    advance(8);
    await postQuestion();
    sendError = Object.assign(new Error("Cannot send messages to this user"), { code: 50007 });
    await sendReminders(client, noWait);
    expect((await user(id)).dmOptIn).toBe(false);
  });

  it("pauses between messages", async () => {
    await postQuestion();
    await member();
    await member();
    await sendReminders(client, noWait);
    expect(noWait).toHaveBeenCalledTimes(2);
  });
});
