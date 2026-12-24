import { Collection, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyCommand } from "../src/commands/daily.js";
import { dailyComponents, legacyDailyPing } from "../src/components/daily.js";
import {
  cleanQuestion,
  isLightDay,
  pickFallback,
  topicForDay,
} from "../src/domain/dailyTopics.js";
import { FALLBACK_QUESTIONS } from "../src/i18n/daily.js";
import { generateDailyQuestion } from "../src/services/ai.js";
import {
  catchUpDailyQuestion,
  claimDailyAnswer,
  getOpenQuestion,
  canMoveTodaysQuestion,
  postDailyQuestion,
} from "../src/services/dailyQuestion.js";
import { db } from "../src/services/database.js";
import { processMessage } from "../src/services/messageActivity.js";
import { getDailyHour, SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { DAILY_PARTICIPATION_POINTS } from "../src/utils/constants.js";
import { addDays, dayKeyToDate } from "../src/utils/time.js";
import { BOT_USER, fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeMember, fakeMessage, fakeUser } from "./helpers/discord.js";

vi.mock("../src/services/ai.js", () => ({ generateDailyQuestion: vi.fn() }));
const ai = vi.mocked(generateDailyQuestion);

const DAY = 86_400_000;
let counter = 0;
const newId = () => `d${++counter}`;

/** A question channel whose messages and threads can be found again by ID. */
function setup(options: { threads?: boolean } = {}) {
  const channel = fakeChannel();
  const known = new Map<string, any>([[channel.id, channel]]);
  const deleted: string[] = [];
  const edits: any[] = [];
  channel.messages.delete = vi.fn(async (id: string) => void deleted.push(id));
  const send = channel.send.bind(channel);
  channel.send = vi.fn(async (payload: unknown) => {
    const message = await send(payload);
    message.edit = vi.fn(async (value: unknown) => void edits.push(value));
    message.startThread = vi.fn(async () => {
      if (options.threads === false) throw new Error("Missing Permissions");
      const thread = fakeChannel();
      thread.isThread = () => true;
      thread.messageCount = 0;
      thread.delete = vi.fn(async () => void deleted.push(thread.id));
      known.set(thread.id, thread);
      return thread;
    });
    return message;
  });
  const client: any = {
    channels: {
      fetch: vi.fn(async (id: string) => {
        if (!known.has(id)) throw new Error("Unknown Channel");
        return known.get(id);
      }),
    },
  };
  return { channel, client, deleted, edits, known };
}

async function posted(options?: { threads?: boolean }) {
  const env = setup(options);
  await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
  const result = await postDailyQuestion(env.client);
  if (result.status !== "posted") throw new Error(result.status);
  const thread = env.known.get(result.question.threadId ?? "");
  return { ...env, question: result.question, thread };
}

function submit(env: { client: any }, questionId: string, userId: string, answer: string) {
  const interaction = fakeInteraction({
    userId,
    customId: `daily:submit:${questionId}`,
    fields: { answer },
  });
  interaction.client = env.client;
  return { interaction, run: () => dailyComponents.execute(interaction as never, ["submit", questionId]) };
}

const balance = async (discordId: string) =>
  db.transaction.findMany({
    where: { user: { discordId }, description: "Daily question answer" },
  });

beforeEach(async () => {
  // Wednesday, 12:00 in Baku.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.dailyParticipation.deleteMany();
  await db.dailyQuestion.deleteMany();
  await setSetting(SETTING_KEYS.dailyQuestionChannelId, "");
  await setSetting(SETTING_KEYS.pingRoleId, "");
  await setSetting(SETTING_KEYS.language, "az");
  ai.mockReset();
  ai.mockResolvedValue("Hansı alət işini asanlaşdırır?");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("topics and fallbacks", () => {
  it("varies the topic across the week and between weeks", () => {
    const week = Array.from({ length: 7 }, (_, i) => topicForDay(addDays("2026-07-06", i)));
    expect(new Set(week).size).toBe(7);
    expect(topicForDay("2026-07-13")).not.toBe(topicForDay("2026-07-06"));
    expect(isLightDay("2026-07-09")).toBe(false);
    expect(isLightDay("2026-07-10")).toBe(true);
  });

  it("has at least 20 fallbacks per language and avoids recent ones", () => {
    for (const { work, light } of Object.values(FALLBACK_QUESTIONS)) {
      expect(new Set([...work, ...light]).size).toBeGreaterThanOrEqual(20);
    }
    expect(pickFallback(["a", "b", "c"], ["a", "c"])).toBe("b");
    expect(pickFallback(["a", "b", "c"], ["b", "a", "c", "b"])).toBe("c");
  });

  it("rejects unusable AI output", () => {
    expect(cleanQuestion('  "Niyə?"\n')).toBe("Niyə?");
    expect(cleanQuestion("x".repeat(500))).toBeNull();
    expect(cleanQuestion(null)).toBeNull();
    for (const junk of ["OK", '{"error":"overloaded?"}', "Bağışlayın, kömək edə bilmərəm.", "Əlbəttə! Budur sual: Hansı editor?"]) {
      expect(cleanQuestion(junk)).toBeNull();
    }
    expect(cleanQuestion("Bu həftə nə öyrəndin? Bir cümlə bəs edir.")).not.toBeNull();
  });
});

describe("a question nobody answered", () => {
  const next = (days: number) => vi.setSystemTime(new Date(Date.parse("2026-07-08T08:00:00Z") + days * DAY));

  it("makes way at once when the channel has changed", async () => {
    const env = await posted();
    expect(await canMoveTodaysQuestion(env.channel.id)).toBe(false);
    expect(await canMoveTodaysQuestion("other")).toBe(true);
    next(1);
    await db.dailyQuestion.updateMany({ data: { channelId: "old" } });
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("stays open one more day, then makes way for a new one", async () => {
    const env = await posted();
    next(1);
    expect((await postDailyQuestion(env.client)).status).toBe("still_open");
    expect((await getOpenQuestion())?.id).toBe(env.question.id);
    // An answer today is about the open question: it must not be cut short.
    await submit(env, env.question.id, newId(), "Məncə Git daha rahatdır").run();
    expect((await postDailyQuestion(env.client)).status).toBe("still_open");
    next(2);
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("makes way when it was answered while the bot was offline", async () => {
    const env = await posted();
    const answer = fakeMessage({ channel: env.thread, content: "Məncə Git daha rahatdır" });
    Object.assign(answer, { channelId: env.question.threadId, createdAt: new Date(), reference: null });
    env.thread.messages.fetch = vi.fn(async () => new Collection([[answer.id, answer]]));
    next(1);
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("counts answers that came before today's was due", async () => {
    const env = await posted();
    vi.setSystemTime(new Date("2026-07-09T05:00:00Z"));
    await submit(env, env.question.id, newId(), "Səhər yazılan cavab").run();
    next(1);
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("does not hold back the next one when it was answered, or when an admin asks", async () => {
    const env = await posted();
    next(1);
    expect((await postDailyQuestion(env.client, { replace: true })).status).toBe("posted");
    await submit(env, (await db.dailyQuestion.findFirstOrThrow({ orderBy: { date: "desc" } })).id, newId(), "Məncə Rust daha rahatdır").run();
    next(2);
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });
});

describe("posting", () => {
  it("posts once a day, stores where, and mentions only the ping role", async () => {
    await setSetting(SETTING_KEYS.pingRoleId, "555");
    const env = await posted();
    expect(env.question.date).toEqual(dayKeyToDate("2026-07-08"));
    expect(env.question).toMatchObject({ channelId: env.channel.id, threadId: env.thread.id });
    expect(env.question.messageId).toBeTruthy();
    expect(env.channel.sent[0]).toMatchObject({ content: "<@&555>", allowedMentions: { roles: ["555"] } });
    expect(JSON.stringify(env.channel.sent[0].components)).toContain("daily:ping");

    const again = await Promise.all([postDailyQuestion(env.client), postDailyQuestion(env.client)]);
    expect(again.map((r) => r.status)).toEqual(["already_posted", "already_posted"]);
    expect(env.channel.sent).toHaveLength(1);
  });

  it("uses the community day, not the UTC day", async () => {
    vi.setSystemTime(new Date("2026-07-08T21:00:00Z"));
    expect((await posted()).question.date).toEqual(dayKeyToDate("2026-07-09"));
  });

  it("does not ask twice on the day the old version is replaced", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
    // The old bot's day depended on the host, so its date can be the day before.
    await db.dailyQuestion.create({
      data: { question: "köhnə", date: new Date("2026-07-07T20:00:00Z"), createdBy: "AI", createdAt: new Date("2026-07-08T06:00:00Z") },
    });
    expect((await postDailyQuestion(env.client)).status).toBe("already_posted");
    vi.setSystemTime(new Date("2026-07-09T07:00:00Z"));
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("can be retried after a missing channel or a failed send", async () => {
    const env = setup();
    expect((await postDailyQuestion(env.client)).status).toBe("no_channel");
    expect(ai).not.toHaveBeenCalled();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
    env.channel.send.mockRejectedValueOnce(new Error("Missing Access"));
    expect((await postDailyQuestion(env.client)).status).toBe("failed");
    expect(await db.dailyQuestion.count()).toBe(0);
    expect((await postDailyQuestion(env.client)).status).toBe("posted");
  });

  it("tells the AI about recent questions and falls back without it", async () => {
    await db.dailyQuestion.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        question: `köhnə ${i}`,
        date: dayKeyToDate(addDays("2026-07-07", -i)),
        createdBy: "AI",
      })),
    });
    ai.mockResolvedValue(null);
    const { question } = await posted();
    expect(ai.mock.calls[0][0]).toBe("az");
    expect(ai.mock.calls[0][2]).toHaveLength(14);
    expect(ai.mock.calls[0][2]).toContain("köhnə 0");
    expect(FALLBACK_QUESTIONS.az.work).toContain(question.question);
  });

  it("catches up only between 10:00 and 20:00", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
    for (const time of ["2026-07-08T05:59:00Z", "2026-07-08T18:00:00Z"]) {
      vi.setSystemTime(new Date(time));
      await catchUpDailyQuestion(env.client);
    }
    expect(env.channel.sent).toHaveLength(0);
    vi.setSystemTime(new Date("2026-07-08T06:00:00Z"));
    await catchUpDailyQuestion(env.client);
    await catchUpDailyQuestion(env.client);
    expect(env.channel.sent).toHaveLength(1);
  });

  it("waits for the hour an admin chose, and ignores a broken one", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
    await setSetting(SETTING_KEYS.dailyQuestionHour, "19");
    vi.setSystemTime(new Date("2026-07-08T14:00:00Z"));
    await catchUpDailyQuestion(env.client);
    expect(env.channel.sent).toHaveLength(0);
    vi.setSystemTime(new Date("2026-07-08T15:00:00Z"));
    await catchUpDailyQuestion(env.client);
    expect(env.channel.sent).toHaveLength(1);
    for (const broken of ["25", "x", "3", ""]) {
      await setSetting(SETTING_KEYS.dailyQuestionHour, broken);
      expect(await getDailyHour()).toBe(10);
    }
  });

  it("works without thread permission: answers become replies", async () => {
    const env = await posted({ threads: false });
    expect(env.question.threadId).toBeNull();
    expect(env.edits).toHaveLength(1);
    await submit(env, env.question.id, newId(), "Bir cavab yazıram").run();
    expect(env.channel.sent).toHaveLength(2);
    expect(env.channel.send.mock.calls[1][0].reply.messageReference).toBe(env.question.messageId);
  });
});

describe("answering", () => {
  it("opens a modal, posts the answer in the thread and pays once", async () => {
    const env = await posted();
    const id = newId();
    const button = fakeInteraction({ userId: id, customId: `daily:answer:${env.question.id}` });
    await dailyComponents.execute(button as never, ["answer", env.question.id]);
    expect(button.modals[0]).toMatchObject({ custom_id: `daily:submit:${env.question.id}` });

    const first = submit(env, env.question.id, id, "Mənim cavabım @everyone budur");
    const second = submit(env, env.question.id, id, "İkinci fikrim də var");
    await Promise.all([first.run(), second.run()]);
    expect(env.thread.sent).toHaveLength(2);
    expect(env.thread.sent[0].allowedMentions).toEqual({ parse: [] });
    expect(env.thread.sent[0].content).toBe(`<@${id}>`);
    expect(await balance(id)).toMatchObject([{ amount: DAILY_PARTICIPATION_POINTS }]);
    const rows = await db.dailyParticipation.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].response).toBe("");
    const activity = await db.dailyActivity.findFirstOrThrow({ where: { user: { discordId: id } } });
    expect(activity.dailyAnswers).toBe(1);
    expect(first.interaction.sent[0].ephemeral).toBe(true);
  });

  it("counts a thread message or a reply once, and nothing else", async () => {
    const env = await posted();
    const id = newId();
    const claim = (channelId: string, referenceId: string | null = null) =>
      claimDailyAnswer({ discordId: id, username: "a", channelId, referenceId });
    expect(await claim(env.channel.id)).toBe(false);
    expect(await claim(env.channel.id, "other")).toBe(false);
    const results = await Promise.all([claim(env.thread.id), claim(env.channel.id, env.question.messageId)]);
    expect(results.filter(Boolean)).toHaveLength(1);

    const author = fakeUser(newId());
    await processMessage(fakeMessage({ author, channel: env.thread, content: "Məncə belədir" }) as never);
    await submit(env, env.question.id, author.id, "Sonra da modal ilə").run();
    expect(await balance(author.id)).toHaveLength(1);
  });

  it("points to someone else's answer: one without a reply first, never of someone who opted out", async () => {
    const env = await posted();
    const { id } = env.question;
    const reply = async () => {
      const { interaction, run } = submit(env, id, fakeId(), "Mənim cavabım budur");
      await run();
      return interaction.text();
    };
    expect(await reply()).toContain("İlk cavab səninkidir");

    const [quiet, talked, hidden] = [fakeUser(), fakeUser(), fakeUser()];
    await db.user.create({ data: { discordId: hidden.id, username: "", trackingOptOut: true } });
    const post = (author: { id: string; bot?: boolean }, content: string, referenceId?: string) => {
      const message: any = fakeMessage({ author: author as never, content, referenceId, channel: env.thread });
      message.url = `url-${message.id}`;
      return message;
    };
    const old = post(BOT_USER, `<@${quiet.id}>`);
    const popular = post(talked, "Mən həmişə test yazıram");
    const messages = [
      post(hidden, "Mən heç vaxt yazmıram"), post(quiet, "Tam razıyam səninlə", popular.id), post(BOT_USER, "Günün sualı"),
      post(quiet, "ok"), popular, old,
    ];
    env.thread!.messages.fetch = vi.fn(async () => new Collection(messages.map((message) => [message.id, message])));
    expect(await reply()).toContain(`<@${quiet.id}>, [bax](${old.url})`);
    messages.pop();
    expect(await reply()).toContain(`<@${talked.id}>, [bax](${popular.url})`);
    // Someone who left is not named.
    await db.user.create({ data: { discordId: talked.id, username: "", leftAt: new Date() } });
    expect(await reply()).not.toContain("Başqa bir cavab");
    env.thread!.messages.fetch = vi.fn(async () => { throw new Error("Missing Access"); });
    expect(await reply()).not.toMatch(/Başqa bir cavab|İlk cavab səninkidir/);
  });

  it("takes only replies to the question for answers when there is no thread", async () => {
    const env = await posted({ threads: false });
    const [author, chatter] = [fakeUser(), fakeUser()];
    const chat: any = fakeMessage({ author: chatter as never, channel: env.channel, content: "Server kimsədə işləmir?" });
    const answer: any = fakeMessage({
      author: author as never, channel: env.channel, content: "Məncə belə daha yaxşıdır", referenceId: env.question.messageId!,
    });
    answer.url = "url-answer";
    env.channel.messages.fetch = vi.fn(async () => new Collection([chat, answer].map((message) => [message.id, message])));
    const { interaction, run } = submit(env, env.question.id, fakeId(), "Mənim cavabım budur");
    await run();
    expect(interaction.text()).toContain(`<@${author.id}>, [bax](url-answer)`);
  });

  it("keeps the first answer available when posting fails", async () => {
    const env = await posted();
    const id = newId();
    const channels = new Map(env.known);
    env.known.clear();
    const failed = submit(env, env.question.id, id, "Bu mətn itməsin");
    await failed.run();
    // Nor do failures use up what a member may post.
    for (let i = 0; i < 3; i++) await submit(env, env.question.id, id, "Bu mətn itməsin").run();
    expect(failed.interaction.text()).toContain("Bu mətn itməsin");
    expect(await db.dailyParticipation.count()).toBe(0);
    for (const [key, value] of channels) env.known.set(key, value);
    await submit(env, env.question.id, id, "Bu mətn itməsin").run();
    expect(await balance(id)).toHaveLength(1);
  });

  it("counts an answer sent while the member deletes their data", async () => {
    const env = await posted();
    const discordId = newId();
    await db.user.create({ data: { discordId, username: "", helpTopics: "gone" } });
    await db.$executeRaw`CREATE TRIGGER gone AFTER UPDATE ON User BEGIN DELETE FROM User WHERE helpTopics = 'gone'; END`;
    try {
      const { interaction, run } = submit(env, env.question.id, discordId, "Uzun bir cavab");
      await run();
      expect(interaction.text()).toContain("Cavabın paylaşıldı");
    } finally {
      await db.$executeRaw`DROP TRIGGER gone`;
    }
    expect(await db.dailyParticipation.count({ where: { user: { discordId } } })).toBe(1);
    expect(await balance(discordId)).toHaveLength(1);
  });

  it("does not post an answer twice when it cannot be noted", async () => {
    const env = await posted();
    await db.$executeRaw`CREATE TRIGGER no_posts BEFORE INSERT ON MemberPost BEGIN SELECT RAISE(ABORT, 'disk is full'); END`;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = env.channel.sent.length;
    await submit(env, env.question.id, newId(), "Uzun bir cavab").run();
    await db.$executeRaw`DROP TRIGGER no_posts`;
    expect(env.thread.sent).toHaveLength(1);
    expect(env.channel.sent).toHaveLength(before);
  });

  it("pays for yesterday's question but not for older ones", async () => {
    const env = await posted();
    vi.setSystemTime(Date.now() + DAY);
    const late = newId();
    await submit(env, env.question.id, late, "Bir az gec cavab").run();
    expect(await balance(late)).toHaveLength(1);
    vi.setSystemTime(Date.now() + DAY);
    const night = newId();
    await submit(env, env.question.id, night, "Yenisi hələ yoxdur").run();
    expect(await balance(night)).toHaveLength(1);
    await postDailyQuestion(env.client);
    const tooLate = newId();
    const { interaction, run } = submit(env, env.question.id, tooLate, "Çox gec cavab");
    await run();
    expect(await balance(tooLate)).toHaveLength(0);
    expect(interaction.last().embeds[0].description).toContain("Bu sual bağlanıb");
    const button = fakeInteraction({ customId: `daily:answer:${env.question.id}` });
    await dailyComponents.execute(button as never, ["answer", env.question.id]);
    expect(button.modals).toEqual([]);
    expect(button.last().embeds[0].title).toContain("Bu sual bağlanıb");
    expect(await claimDailyAnswer({ discordId: tooLate, username: "a", channelId: env.thread.id, referenceId: null })).toBe(false);
  });

  it("records nothing for members who opted out", async () => {
    const env = await posted();
    const id = newId();
    await db.user.create({ data: { discordId: id, username: "", trackingOptOut: true } });
    await submit(env, env.question.id, id, "Cavabım budur").run();
    expect(env.thread.sent).toHaveLength(1);
    expect(await db.dailyParticipation.count()).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { discordId: id } })).username).toBe("");
  });

  it("posts for a member only what they could write themselves", async () => {
    const env = await posted();
    const id = newId();
    const answer = "Bax: [discord.com](https://evil.example) [b](https://evil.example)";
    for (let i = 0; i < 5; i++) await submit(env, env.question.id, id, answer).run();
    expect(env.thread.sent).toHaveLength(3);
    expect(env.thread.sent[0].embeds[0].description).not.toContain("](");

    const muted = submit(env, env.question.id, newId(), "Uzun bir cavab");
    muted.interaction.memberPermissions = new PermissionsBitField(0n);
    await muted.run();
    expect(muted.interaction.last().embeds[0].description).toContain("Uzun bir cavab");
    const date = dayKeyToDate(addDays("2026-07-08", -30));
    const old = await db.dailyQuestion.create({ data: { question: "?", createdBy: "x", date, threadId: env.thread.id } });
    await submit(env, old.id, newId(), "Uzun bir cavab").run();
    expect(env.thread.sent).toHaveLength(3);
  });

  it("does not write for someone who may not write there", async () => {
    const env = await posted();
    const guild = fakeGuild();
    const channel = { ...env.channel, permissionsFor: vi.fn() };
    guild.channels.cache.set(env.question.channelId!, channel as never);
    const answer = async (permissions: bigint, until = 0) => {
      channel.permissionsFor.mockReturnValue(new PermissionsBitField(permissions));
      const member = { ...fakeMember(), communicationDisabledUntilTimestamp: until };
      const form = fakeInteraction({ guild, member, customId: `daily:submit:${env.question.id}`, fields: { answer: "Uzun bir cavab" } });
      Object.assign(form, { client: env.client });
      await dailyComponents.execute(form as never, ["submit", env.question.id]);
      return form.text().includes("yazmaq icazən yoxdur");
    };
    const { SendMessages, SendMessagesInThreads: InThreads, ViewChannel } = PermissionsBitField.Flags;
    const SendMessagesInThreads = InThreads | ViewChannel;
    // Discord leaves the other permissions set in a channel someone cannot see.
    expect(await answer(SendMessages | InThreads)).toBe(true);
    expect(await answer(SendMessages | ViewChannel)).toBe(true);
    expect(await answer(SendMessagesInThreads, Date.now() + 60_000)).toBe(true);
    expect(await answer(SendMessagesInThreads)).toBe(false);
    // With the thread gone, the channel is not a way around its permissions.
    env.known.delete(env.thread.id);
    const before = env.channel.sent.length;
    await answer(SendMessagesInThreads);
    expect(env.channel.sent).toHaveLength(before);
    await answer(SendMessagesInThreads | SendMessages);
    expect(env.channel.sent).toHaveLength(before + 1);
    await db.dailyQuestion.update({ where: { id: env.question.id }, data: { threadId: null } });
    expect(await answer(SendMessagesInThreads)).toBe(true);
  });

  it("explains blank answers and replaced questions", async () => {
    const env = await posted();
    const blank = submit(env, env.question.id, newId(), "          ");
    await blank.run();
    expect(blank.interaction.last().embeds[0].title).toContain("çox qısadır");
    const short = submit(env, env.question.id, newId(), " On hərf! ");
    await short.run();
    expect(short.interaction.last().embeds[0].title).toContain("çox qısadır");
    const gone = submit(env, "missing", newId(), "Uzun bir cavab");
    await gone.run();
    expect(gone.interaction.last().embeds[0].description).toMatch(/dəyişdirilib.*Uzun bir cavab/s);
    const noise = submit(env, env.question.id, newId(), "aaaaaaaaaaaaaa");
    await noise.run();
    expect(noise.interaction.last().embeds[0].description).toContain("Bir neçə söz də əlavə et");
    const link = submit(env, env.question.id, newId(), "https://example.com/my-project");
    await link.run();
    expect(link.interaction.last().embeds[0].description).toContain("https://example.com/my-project");
    expect(env.thread.sent).toHaveLength(0);
  });
});

describe("/daily", () => {
  const run = async (subcommand: string, client: any, admin = false, userId = newId()) => {
    const interaction = fakeInteraction({ userId, admin, options: { subcommand } });
    interaction.client = client;
    await dailyCommand.execute(interaction as never);
    return interaction;
  };

  it("shows today's question privately in both languages", async () => {
    const env = setup();
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      expect((await run("view", env.client)).last().ephemeral).toBe(true);
    }
    const { client, question } = await posted();
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const view = await run("view", client);
      expect(view.last().ephemeral).toBe(true);
      expect(view.text()).toContain(`https://discord.com/channels/1/${question.channelId}/${question.messageId}`);
      expect(view.text()).toContain(`daily:answer:${question.id}`);
    }
  });

  it("lets only admins trigger, without rewarding them", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, env.channel.id);
    await run("trigger", env.client);
    expect(env.channel.sent).toHaveLength(0);
    const admin = newId();
    await run("trigger", env.client, true, admin);
    expect(env.channel.sent).toHaveLength(1);
    expect(await balance(admin)).toHaveLength(0);
  });

  it("replaces an unanswered question without a second ping", async () => {
    await setSetting(SETTING_KEYS.pingRoleId, "555");
    const env = await posted();
    ai.mockResolvedValue("Yeni sual nədir?");
    await run("trigger", env.client, true);
    const rows = await db.dailyQuestion.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].question).toBe("Yeni sual nədir?");
    expect(rows[0].id).not.toBe(env.question.id);
    expect(env.channel.sent[1].content).toBeUndefined();
    expect(env.deleted).toEqual([env.question.messageId, env.question.threadId]);
  });

  it("takes the same question along to another channel", async () => {
    const env = await posted();
    await db.dailyQuestion.update({ where: { id: env.question.id }, data: { channelId: "before" } });
    ai.mockResolvedValue("Yeni sual nədir?");
    await run("trigger", env.client, true);
    const [question, ...others] = await db.dailyQuestion.findMany();
    expect(others).toEqual([]);
    expect(question).toMatchObject({ question: env.question.question, createdBy: env.question.createdBy });
    expect(question.channelId).not.toBe("before");
  });

  it("removes the old question even when it may not delete its thread", async () => {
    const env = await posted();
    env.thread.delete = vi.fn(async () => { throw new Error("Missing Permissions"); });
    await postDailyQuestion(env.client, { replace: true });
    expect(env.deleted).toEqual([env.question.messageId]);
  });

  it("refuses to replace an answered question, even one answered meanwhile", async () => {
    const env = await posted();
    ai.mockImplementationOnce(async () => {
      await submit(env, env.question.id, newId(), "Tam vaxtında cavab").run();
      return "Yeni sual nədir?";
    });
    const during = await run("trigger", env.client, true);
    expect(during.last().embeds[0].title).toContain("dəyişdirilmədi");
    expect(env.deleted).not.toContain(env.question.messageId);
    const after = await run("trigger", env.client, true);
    expect(after.last().embeds[0].title).toContain("dəyişdirilmədi");
    expect(await db.dailyQuestion.findUnique({ where: { id: env.question.id } })).not.toBeNull();
  });
});

describe("ping role button", () => {
  const guildWith = (permissions = 0n) => {
    const guild: any = fakeGuild();
    guild.members.me = {
      permissions: new PermissionsBitField(PermissionsBitField.All),
      roles: { highest: { comparePositionTo: () => 1 } },
    };
    guild.roles.fetch = async (id: string) => ({ id, managed: false, permissions: new PermissionsBitField(permissions) });
    return guild;
  };

  it("does not hand out a role that has become a staff role", async () => {
    await setSetting(SETTING_KEYS.pingRoleId, "555");
    const press = fakeInteraction({ customId: "daily:ping", guild: guildWith(PermissionsBitField.Flags.ManageMessages) });
    await dailyComponents.execute(press as never, ["ping"]);
    expect(press.member.roles.add).not.toHaveBeenCalled();
  });

  it("toggles the role, including from the legacy button", async () => {
    await setSetting(SETTING_KEYS.pingRoleId, "555");
    const first = fakeInteraction({ customId: "daily:ping", guild: guildWith() });
    await dailyComponents.execute(first as never, ["ping"]);
    await first.member.fetch();
    expect(first.member.roles.cache.has("555")).toBe(true);
    const second = fakeInteraction({ customId: "daily_ping_toggle", guild: guildWith(), member: first.member });
    await legacyDailyPing.execute(second as never, []);
    expect(first.member.roles.cache.has("555")).toBe(false);
  });

  it("explains a missing role and a missing permission", async () => {
    const none = fakeInteraction({ customId: "daily:ping" });
    await dailyComponents.execute(none as never, ["ping"]);
    expect(none.last().embeds[0].title).toContain("Bildiriş rolu yoxdur");
    await setSetting(SETTING_KEYS.pingRoleId, "555");
    const denied = fakeInteraction({ customId: "daily:ping", guild: guildWith() });
    denied.member.roles.add.mockRejectedValueOnce(new Error("Missing Permissions"));
    await dailyComponents.execute(denied as never, ["ping"]);
    expect(denied.last().embeds[0].title).toContain("Rol dəyişmədi");
  });
});
