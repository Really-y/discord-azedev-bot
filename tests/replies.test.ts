import { ChannelType, MessageReferenceType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questsCommand } from "../src/commands/quests.js";
import { onlyGreets } from "../src/domain/messageQuality.js";
import { deleteMemberData } from "../src/services/memberData.js";
import { processMessage } from "../src/services/messageActivity.js";
import { messageDeleteEvent } from "../src/events/messageDelete.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { addWaiting, findOverlooked, findWaiting, forgetOldWaiting } from "../src/services/waitingMessages.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { dayKey, dayKeyToDate } from "../src/utils/time.js";
import {
  BOT_USER, fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeMember, fakeMessage, fakeUser,
} from "./helpers/discord.js";

const HOUR = 3_600_000;
/** Something the bot posted for this member. */
async function postFor(user: { id: string }, kind: "intro" | "answer") {
  const messageId = fakeId();
  await db.user.upsert({ where: { discordId: user.id }, update: {}, create: { discordId: user.id, username: "" } });
  await noteMemberPost(user.id, messageId, kind);
  return messageId;
}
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
  await db.waitingMessage.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

describe("replies to what the bot posted for a member", () => {
  it("reach a newcomer once, even as short as a wave from someone who opted out", async () => {
    const newcomer = fakeUser();
    // Someone already answered their "Salam"; the introduction is separate.
    await write({ author: newcomer, joinedAt: new Date() });
    await write({ repliedUser: newcomer });
    const referenceId = await postFor(newcomer, "intro");
    const helper = fakeUser();
    await db.user.create({ data: { discordId: helper.id, username: "", trackingOptOut: true } });
    const wave = await write({ author: helper, content: "👋", repliedUser: BOT_USER, referenceId });
    expect(wave.replies).toHaveLength(1);
    expect(wave.replies[0]).toMatchObject({
      content: `<@${newcomer.id}>, <@${helper.id}> sənin təqdimatına cavab yazdı.`,
      allowedMentions: { users: [newcomer.id], repliedUser: false },
    });
    expect((await write({ repliedUser: BOT_USER, referenceId })).replies).toEqual([]);
    expect(await db.dailyActivity.count({ where: { user: { discordId: helper.id } } })).toBe(0);
  });

  it("reach the author of a daily answer once per question", async () => {
    const author = fakeUser();
    const referenceId = await postFor(author, "answer");
    const reply = (by = fakeUser()) => write({ author: by, repliedUser: BOT_USER, referenceId });
    // Members answering themselves need no notice.
    expect((await reply(author)).replies).toEqual([]);
    expect((await reply()).replies[0].content).toContain(`<@${author.id}>`);
    expect((await reply()).replies).toEqual([]);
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
    await db.user.create({ data: { discordId: gone.id, username: "", leftAt: new Date() } });
    expect((await write({ ...welcome, referenceContent: `👋 <@${gone.id}>` })).replies).toEqual([]);
  });

  it("are left alone when Discord notifies the member itself", async () => {
    expect((await write({ repliedUser: fakeUser() })).replies).toEqual([]);
  });

  it("can go back and forth, but not to someone who left", async () => {
    const [author, helper] = [fakeUser(), fakeUser()];
    await write({ author: helper });
    const first = await write({ author: helper, repliedUser: BOT_USER, referenceId: await postFor(author, "intro") });
    const notice = await db.memberPost.findFirstOrThrow({ where: { kind: "message", user: { discordId: helper.id } } });
    expect(first.replies).toHaveLength(1);
    const answer = await write({ author, repliedUser: BOT_USER, referenceId: notice.messageId });
    expect(answer.replies[0].content).toBe(`<@${helper.id}>, <@${author.id}> sənə yazdı.`);

    const referenceId = await postFor(author, "answer");
    await db.user.update({ where: { discordId: author.id }, data: { leftAt: new Date() } });
    expect((await write({ repliedUser: BOT_USER, referenceId })).replies).toEqual([]);
  });

  it("are not mistaken for forwards", async () => {
    const newcomer = fakeUser();
    const channel = fakeChannel();
    await write({ author: newcomer, channel, joinedAt: new Date() });
    const forwarded = fakeMessage({ repliedUser: BOT_USER, referenceId: await postFor(newcomer, "intro") });
    (forwarded as any).reference.type = MessageReferenceType.Forward;
    await processMessage(forwarded as never);
    expect(forwarded.replies).toEqual([]);
    expect((await db.newcomerWatch.findFirstOrThrow()).repliedAt).toBeNull();
  });

  it("still count when the notice cannot be sent", async () => {
    const newcomer = fakeUser();
    await write({ author: newcomer, joinedAt: new Date() });
    const referenceId = await postFor(newcomer, "intro");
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
  const open = () => db.waitingMessage.count({ where: { talkedAt: null } });

  it("are kept until someone answers, writes nearby, or opens a thread", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    const asked = await write({ author, channel, content: QUESTION });
    expect(await db.waitingMessage.findFirst()).toMatchObject({ messageId: asked.id, channelId: channel.id });
    await write({ author, channel, content: "Çox lazımdır" });
    await write({ channel, content: "Bəs Postgres necə, kim işlədib?" });
    expect(await open()).toBe(2);
    await write({ channel, content: "Mən işlətmişəm" });
    expect(await open()).toBe(0);

    // After the bot has called for help, the talk that follows counts again.
    await write({ author, channel, content: QUESTION + "!" });
    advance(20 * HOUR);
    await write({ channel, content: "Sabahınız xeyir" });
    expect(await open()).toBe(1);
    await db.waitingMessage.updateMany({ data: { askedAt: new Date() } });
    await write({ channel, content: "Mən, amma çoxdan" });
    expect(await open()).toBe(0);

    const second = await write({ author, channel, content: "Salam dostlar" });
    // Too soon after the greeting to earn anything, but still a question.
    vi.setSystemTime(Date.now() + 3_000);
    const quick = fakeMessage({ author, channel: fakeChannel(), content: "Redis nə vaxt lazım olur?😊" });
    await processMessage(quick as never);
    expect((await db.waitingMessage.findFirstOrThrow({ where: { talkedAt: null } })).messageId).toBe(quick.id);
    await write({ repliedUser: author, referenceId: quick.id, content: "Sorğular yavaşlayanda" });
    await db.waitingMessage.create({ data: { messageId: second.id, channelId: channel.id, user: { connect: { discordId: author.id } } } });
    await write({ channel: fakeChannel(second.id), content: "Bax belə" });
    expect(await open()).toBe(0);
  });

  it("keep a question that somebody only said hello to", async () => {
    const author = fakeUser();
    const channel = fakeChannel();
    const asked = await write({ author, channel, content: QUESTION, joinedAt: new Date() });
    await write({ channel, repliedUser: author, referenceId: asked.id, content: "Salam, xoş gördük! Hansı şəhərdənsən?" });
    expect(await open()).toBe(1);
    // The newcomer has been greeted all the same.
    expect((await db.newcomerWatch.findFirstOrThrow({ where: { user: { discordId: author.id } } })).repliedAt).not.toBeNull();
    await write({ channel, repliedUser: author, referenceId: asked.id, content: "Salam! Mən işlətmişəm, yaxşı işləyir" });
    expect(await open()).toBe(0);
  });

  it("tell a greeting from an answer", () => {
    for (const greeting of [
      "Salam, xoş gördük! Hansı şəhərdənsən?", "Salam, xos gelmisen! Hansi seherdensen?", "Xoş gəldin, Əli!", "👋 Salam!",
      "Əleyküm salam! Necəsən?", "Xoş gəldin, sualın olsa çəkinmə yaz", "Xoş gəldin! Hazırda nə üzərində işləyirsən?",
      "Salam <@123>, aramıza xoş gəldin!", "Merhaba, hoş geldin! Nerelisin?", "Привет, добро пожаловать! Откуда ты?",
      "Hi there, welcome to the server!", "Hello! Where are you from?", "Salam, necəsiniz hamınız?", "Hi everyone, how are you?",
      "Welcome! If you have any questions, feel free to ask", "Salam, xoş gəlmisən Aytən",
    ]) expect(onlyGreets(greeting), greeting).toBe(true);
    for (const answer of [
      "Salam! https://use-the-index-luke.com/", "Salam, 5432", "Hi! 127.0.0.1:3000", "Salam! EXPLAIN ANALYZE ilə yoxlamısan?",
      "Hey, have you tried npm ci?", "Salam, `explain` işlət", "Salam! Mən işlətmişəm, yaxşı işləyir", "Salam, praktiki",
      "Salam! Docker-i restart etmisən?", "Bəli", "", "Salam, <#5> kanalına yaz", "Xoş gəldin! EXPLAIN işlət",
      "Hi! How are you deploying it, with Docker?", "Hi! What are you working on when the error appears?",
      "Salam! Hansı şəhər serverini seçmisən?", "Привет! А откуда импортируешь функцию?", "Xoş gəldin! Postgres.", "Welcome! Yes",
      "Salam, xoş gəldin. Bəli", "Çox xoş görünür!", "Hoş görünüyor", "Hi! If you have a question about auth, read the NextAuth docs",
      "Salam! Sualın varsa, əvvəl sənədə bax, orada middleware bölməsi var",
    ]) expect(onlyGreets(answer), answer).toBe(false);
    for (const greeting of [
      "Salam Əli, xoş gəldin!", "Hi Ali, welcome!", "Hello Ali, welcome to the server!", "Xoş gəldin aramıza, Əli!", "Salam Əli!",
      "Xoş gəldin! İndi nə üzərində işləyirsən?", "XOŞ GƏLDİN!", "Xoş gəldin! Özün haralısan?", "Xoş gəldin! Hansı şəhərdə yaşayırsan?",
      "Xoş gəldin! Sualın olsa, çəkinmədən yaz.", "Welcome! What are you working on these days?",
    ]) expect(onlyGreets(greeting), greeting).toBe(true);
    for (const greeting of [
      "Aramıza xoş gəldin!", "əli xoş gəldin", "Xoş gəlmisən!", "Xoş gəlmisiniz", "Aysel, aramıza xoş gəldin 🎉", "Salam əleykum, xoş gəldin", "Salam qardaş, xoş gəldin", "xoş gəldin əli", "Xoşgəldin!", "Əli, xoş gəldin!",
      "Aleykum salam", "Salam bro", "Axşamınız xeyir", "Günortan xeyir", "Xoş gəldin serverə", "Xoş gəldin, Aysel xanım!", "Xoş gəldin! Uğurlar!",
      "Salam, nə var nə yox?", "Salam! Hardansan?", "Selam", "Selamlar", "Hoşgeldin", "Günaydın", "Всем привет", "Привет всем", "Здравствуй",
      "Добрый день", "Hey there", "Good morning", "Welcome! Nice to meet you", "Welcome to our server", "Sabahınız xeyir", "👋 Xoş gördük!",
    ]) expect(onlyGreets(greeting), greeting).toBe(true);
    for (const answer of [
      "Salam! Hazırda Postgres", "Salam, indi Postgres", "Hi! Currently Vercel", "Salam! Sən Postgres", "Salam Bəli", "Salam Yox", "Hi Yes",
      "Xoş gəldin, bəli", "Welcome, Yes", "Bəli, xoş gəldin! Postgres", "Bəli, xoş gəldin!", "Yox. Xoş gəldin", "Əlbəttə, xoş gəldin!", "Ok, xoş gəldin", "Absolutely, welcome!", "Prisma, bəli", "Postgres", "Xoş gəldin! Prisma yaxşıdır", "xoş gəldin, prisma işlət",
    ]) expect(onlyGreets(answer), answer).toBe(false);
    for (const answer of ["Salam, Postgres", "Salam! Prisma", "Hello, Yes", "Xoş gəldin! İndeks", "Salam Əli, Prisma işlət"]) {
      expect(onlyGreets(answer), answer).toBe(false);
    }
  });

  it("keep a newcomer's question however they are greeted", async () => {
    const greetings: ((author: ReturnType<typeof fakeUser>, first: string, asked: string) => object)[] = [
      // To the hello they started with, to the question, by name, and to nobody in particular.
      (author, first) => ({ repliedUser: author, referenceId: first }),
      (author, _, asked) => ({ repliedUser: author, referenceId: asked }),
      (author) => ({ mentions: [author] }),
      () => ({}),
    ];
    for (const content of [QUESTION, "Bu serverdə öyrənməyə haradan başlamaq olar?"]) {
      for (const greeting of greetings) {
        await db.waitingMessage.deleteMany();
        const [author, channel] = [fakeUser(), fakeChannel()];
        const first = await write({ author, channel, content: "Salam hamıya, mən Əliyəm", joinedAt: new Date() });
        advance(60_000);
        const asked = await write({ author, channel, content });
        advance(20 * 60_000);
        await write({ channel, content: "Salam, xoş gəldin!", ...greeting(author, first.id, asked.id) });
        expect(await db.waitingMessage.findMany({ where: { messageId: asked.id } }), String(greeting)).toMatchObject([{ talkedAt: null }]);
        // With a screenshot it is more than a greeting.
        const answer = fakeMessage({ channel, content: "Salam!", repliedUser: author, referenceId: asked.id });
        answer.attachments.set("1", {} as never);
        await processMessage(answer as never);
        expect(await db.waitingMessage.count({ where: { messageId: asked.id } })).toBe(0);
      }
    }
  });

  it("are not over because another newcomer says hello too", async () => {
    const channel = fakeChannel();
    const [first, second, regular] = [fakeUser(), fakeUser(), fakeUser()];
    const now = new Date();
    for (const [{ id }, joinedAt] of [[first, now], [second, now], [regular, new Date("2025-01-01")]] as const) {
      await db.user.create({ data: { discordId: id, username: "", joinedAt } });
    }
    await write({ author: first, channel, content: "Salam hamıya, mən Aysel, dizaynerəm" });
    expect(await open()).toBe(1);
    await write({ author: second, channel, content: "Salam" });
    expect(await db.waitingMessage.count({ where: { talkedAt: null, user: { discordId: first.id } } })).toBe(1);
    const isWaiting = () => db.waitingMessage.count({ where: { talkedAt: null, user: { discordId: first.id } } });
    await write({ author: second, channel, content: "Salam, mən Orxan, backend yazıram" });
    // Joined while the bot was offline.
    await write({ author: fakeUser(), channel, content: "Salam", joinedAt: now });
    expect(await isWaiting()).toBe(1);
    for (const content of ["Thanks for the warm welcome! I'm Orxan", "Xoş gəldin dediyiniz üçün sağ olun, mən Orxan", "Mən də xoş gəlmişəm"]) {
      await write({ author: second, channel, content });
    }
    expect(await isWaiting()).toBe(1);
    // A real welcome counts, also from someone who is new here.
    await write({ author: second, channel, content: "Xoş gəldin, Aysel!" });
    expect(await isWaiting()).toBe(0);
    await db.waitingMessage.updateMany({ data: { talkedAt: null } });
    await write({ author: regular, channel, content: "Salam" });
    expect(await isWaiting()).toBe(0);
  });

  it("are over with a hello to nobody in particular when nothing was asked", async () => {
    for (const content of ["Salam hamıya, mən Əliyəm", "Salam, necəsiniz hamınız?", null]) {
      const [author, channel] = [fakeUser(), fakeChannel()];
      if (content) await write({ author, channel, content, joinedAt: new Date() });
      else await addWaiting(author.id, { channelId: channel.id, messageId: await postFor(author, "intro"), topics: ["backend"] });
      expect(await open()).toBe(1);
      advance(2 * 60_000);
      await write({ channel, content: "Salam, xoş gəldin!" });
      expect(await open(), String(content)).toBe(0);
    }
  });

  it("need no more than a hello when they are introductions", async () => {
    const newcomer = fakeUser();
    const referenceId = await postFor(newcomer, "intro");
    await addWaiting(newcomer.id, { channelId: "1", messageId: referenceId, topics: ["frontend"] });
    await write({ repliedUser: BOT_USER, referenceId, content: "Salam, xoş gördük! Hansı şəhərdənsən?" });
    expect(await open()).toBe(0);
  });

  it("leave out what two people write to each other in a private thread", async () => {
    const author = fakeUser();
    const thread = Object.assign(fakeChannel(), { type: ChannelType.PrivateThread });
    await write({ author, channel: thread, content: "Salam! Bu axşam 20:00 sənə uyğundur?", joinedAt: new Date() });
    expect(await open()).toBe(0);
    expect(await db.newcomerWatch.count({ where: { user: { discordId: author.id } } })).toBe(0);
    // Their first message to everyone is still ahead.
    const hello = await write({ author, content: "Salam hamıya, mən də buradayam", joinedAt: new Date() });
    expect((await db.newcomerWatch.findFirstOrThrow({ where: { user: { discordId: author.id } } })).messageId).toBe(hello.id);
  });

  it("survive talk that has nothing to do with them", async () => {
    const channel = fakeChannel();
    const asker = fakeUser();
    const asked = await write({ author: asker, channel, content: QUESTION });
    // A reply to someone else answers someone else.
    await write({ channel, repliedUser: fakeUser(), content: "Razıyam" });
    expect(await open()).toBe(1);
    advance(2 * HOUR);
    await write({ channel, content: "Hava yaxşıdır" });
    expect(await open()).toBe(1);
    await write({ channel, repliedUser: asker, referenceId: asked.id, content: "Mən işlətmişəm" });
    expect(await open()).toBe(0);
  });

  it("are answered by naming the author, or by the author's thanks to someone", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    await write({ author, channel, content: QUESTION });
    advance(5 * HOUR);
    await write({ channel, content: "Bunu yoxla: WAL rejimi", mentions: [author] });
    expect(await open()).toBe(0);

    await write({ author, channel, content: QUESTION + "!" });
    advance(5 * HOUR);
    await write({ author, channel, repliedUser: fakeUser(), content: "Razıyam" });
    expect(await open()).toBe(1);
    await write({ author, channel, repliedUser: fakeUser(), content: "Sağ ol, yoxlayıram" });
    expect(await open()).toBe(0);
  });

  it("stay open when the author thanks someone days later", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    await write({ author, channel, content: QUESTION });
    advance(30 * HOUR);
    await write({ author, channel, repliedUser: fakeUser(), content: "Təbrikə görə çox sağ ol" });
    expect(await open()).toBe(1);
  });

  it("close only what a reply is about, and what else was said in the same talk", async () => {
    const channel = fakeChannel();
    const [author, other] = [fakeUser(), fakeUser()];
    const old = await write({ author, channel, content: QUESTION });
    advance(3 * HOUR);
    await write({ author: other, channel, content: "Docker işləməyəndə nə edirsiniz?" });
    await write({ author, channel, content: "Redis kimdə var, necə qurmusunuz?" });
    // A call for help stands for the older question: only that one is answered.
    const call = fakeId();
    await noteMemberPost(author.id, call, "question", { messageId: old.id, channelId: channel.id });
    await write({ channel, repliedUser: BOT_USER, referenceId: call, content: "Mən işlətmişəm" });
    const left = await db.waitingMessage.findMany({ where: { talkedAt: null }, select: { messageId: true } });
    expect(left).toHaveLength(2);
    expect(left).not.toContainEqual({ messageId: old.id });
  });

  it("are answered by a reply to something else their author just said, while they are fresh", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    const earlier = await write({ author, channel, content: "Bu gün Prisma ilə məşğulam" });
    advance(HOUR);
    await write({ author, channel, content: QUESTION });
    await write({ channel, repliedUser: author, referenceId: earlier.id, content: "Mən işlətmişəm, WAL-ı aç" });
    expect(await open()).toBe(0);
    await write({ author, channel, content: QUESTION + "!" });
    advance(HOUR);
    await write({ channel, repliedUser: author, referenceId: earlier.id, content: "Mən işlətmişəm, WAL-ı aç" });
    expect(await open()).toBe(1);
  });

  it("stay open when someone replies to another post that stands for the author", async () => {
    const channel = fakeChannel();
    const author = fakeUser();
    await write({ author, channel, content: QUESTION });
    advance(50 * HOUR);
    await write({ channel, repliedUser: BOT_USER, referenceId: await postFor(author, "answer"), content: "Çox sağ ol!" });
    expect(await open()).toBe(1);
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
    await messageDeleteEvent.execute(asked as never);
    expect(await open()).toBe(0);
    const newcomer = fakeUser();
    const hello = await write({ author: newcomer, joinedAt: new Date(), content: "Slaam" });
    await messageDeleteEvent.execute(hello as never);
    expect(await db.newcomerWatch.count()).toBe(0);
    const again = await write({ author: newcomer, joinedAt: new Date(), content: "Salam" });
    expect((await db.newcomerWatch.findFirstOrThrow()).messageId).toBe(again.id);
    await write({ repliedUser: newcomer, referenceId: again.id });
    const author = fakeUser();
    await write({ author, content: QUESTION });
    await deleteMemberData(author.id);
    expect(await open()).toBe(0);
    const old = await write({ content: QUESTION });
    await db.waitingMessage.update({ where: { messageId: old.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * HOUR) } });
    await forgetOldWaiting();
    expect(await open()).toBe(0);
  });

  it("are shared out: different members are sent to different messages", async () => {
    const channel = fakeChannel();
    const guild: any = fakeGuild();
    guild.channels.cache = new Map([[channel.id, channel]]);
    for (let i = 0; i < 6; i++) await write({ channel, content: QUESTION + "?".repeat(i) });
    advance(HOUR);
    const picks = await Promise.all(Array.from({ length: 20 }, () => findWaiting({ ...fakeMember(), guild } as never)));
    expect(picks.every((pick) => pick.length === 2)).toBe(true);
    expect(new Set(picks.flat().map((entry) => entry.messageId)).size).toBe(6);
  });

  it("go first to members who know the topic", async () => {
    const channel = fakeChannel();
    const guild: any = fakeGuild();
    guild.channels.cache = new Map([[channel.id, channel]]);
    for (let i = 0; i < 6; i++) await write({ channel, content: "Harada nahar edirsiniz" + "?".repeat(i + 1) });
    const asked = await write({ channel, content: "Postgres-də indeksi necə seçirsiniz?" });
    advance(HOUR);
    for (let i = 0; i < 5; i++) {
      const member = fakeMember();
      await db.user.create({ data: { discordId: member.id, username: "", helpTopics: "design,data" } });
      const [first, second] = await findWaiting({ ...member, guild } as never);
      expect(first).toMatchObject({ messageId: asked.id, shared: ["data"] });
      expect(second.shared).toEqual([]);
    }
  });

  it("are shown to admins after a day, only from channels everyone can see", async () => {
    const [open, secret, closed] = [fakeChannel(), fakeChannel(), fakeChannel()];
    secret.permissionsFor = () => new PermissionsBitField(0n);
    closed.type = ChannelType.PrivateThread;
    const guild: any = fakeGuild();
    guild.channels.cache = new Map([open, secret, closed].map((channel) => [channel.id, channel]));
    const asked = await write({ channel: open, content: QUESTION });
    for (const channel of [secret, closed]) await write({ channel, content: QUESTION });
    advance(23 * HOUR);
    expect(await findOverlooked(guild)).toEqual([]);
    advance(2 * HOUR);
    expect((await findOverlooked(guild)).map((entry) => entry.messageId)).toEqual([asked.id]);
  });

  it("offers thanked members a way to hear about questions, until they pick topics", async () => {
    const user = fakeUser();
    const channel = fakeChannel();
    const guild: any = fakeGuild();
    guild.channels.cache = new Map([[channel.id, channel]]);
    await write({ channel, content: QUESTION });
    advance(HOUR);
    const show = async () => {
      const member: any = { ...fakeMember(user), guild };
      const interaction = fakeInteraction({ userId: user.id, member, guild });
      await questsCommand.execute(interaction as never);
      return interaction.last().embeds[0].description ?? "";
    };
    expect(await show()).not.toContain("/preferences");
    const { id } = await db.user.findUniqueOrThrow({ where: { discordId: user.id } });
    await db.dailyActivity.create({ data: { userId: id, day: dayKey(), thanksReceived: 1 } });
    expect(await show()).toContain("/preferences");
    await db.user.update({ where: { id }, data: { helpTopics: "data" } });
    expect(await show()).not.toContain("/preferences");
  });

  it("count for the podium only when a reply clearly answers someone else", async () => {
    const channel = fakeChannel();
    const [author, helper] = [fakeUser(), fakeUser()];
    const answered = async () =>
      (await db.dailyActivity.aggregate({ where: { user: { discordId: helper.id } }, _sum: { questionsAnswered: true } }))._sum.questionsAnswered ?? 0;
    const first = await write({ author, channel, content: QUESTION });
    await write({ author: helper, channel, content: "Mən də baxıram buna" });
    expect(await answered()).toBe(0);
    const quick = await write({ author, channel, content: "Oyun nə vaxt başlayır?" });
    await write({ author: helper, channel, content: "Saat birdə başlayır", repliedUser: author, referenceId: quick.id });
    expect(await answered()).toBe(0);
    const second = await write({ author, channel, content: "Bəs bu xətanı necə tapım?" });
    advance(HOUR);
    await write({ author: helper, channel, content: "Log faylına bax", repliedUser: author, referenceId: second.id });
    expect(await answered()).toBe(1);
    const third = await write({ author, channel, content: "Server niyə açılmır görəsən?" });
    advance(HOUR);
    await write({ author: helper, channel, content: "Portu yoxla", repliedUser: author, referenceId: third.id });
    expect(await answered()).toBe(1);
    expect(first.id).not.toBe(second.id);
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
    expect(await show()).not.toContain("Cavab gözləyən mesajlar");
    advance(HOUR);
    const shown = await show();
    expect(shown).toContain(`<#${channel.id}> · [mesaja bax](https://discord.com/channels/${guild.id}/${channel.id}/${asked.id}) · <t:`);
    expect(shown).not.toContain(secret.id);
    expect(await show(author)).not.toContain(asked.id);

    for (const change of [
      { type: ChannelType.PrivateThread },
      { permissionsFor: () => new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]) },
    ]) {
      const before = { type: channel.type, permissionsFor: channel.permissionsFor };
      Object.assign(channel, change);
      expect(await show()).not.toContain(asked.id);
      Object.assign(channel, before);
    }

    const other = fakeChannel();
    guild.channels.cache.set(other.id, other);
    const hello = await write({ channel: other, joinedAt: new Date(), content: "Salam hamıya" });
    advance(HOUR);
    const lines = (await show()).split("\n").filter((line) => line.includes("discord.com"));
    expect(lines[0]).toContain(hello.id);
    expect(lines).toHaveLength(2);
    expect(new Set(lines).size).toBe(2);
  });
});
