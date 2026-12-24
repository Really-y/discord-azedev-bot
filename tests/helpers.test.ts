import { Collection, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preferencesComponents } from "../src/components/preferences.js";
import { chooseHelpers, HELP_TOPICS, joinTopics, parseTopics, topicsOf } from "../src/domain/helpTopics.js";
import { answers } from "../src/services/answers.js";
import { db } from "../src/services/database.js";
import { askAboutWaitingQuestions, topicsWithoutHelper } from "../src/services/helpers.js";
import { noteMemberPost } from "../src/services/memberPosts.js";
import { processMessage } from "../src/services/messageActivity.js";
import { addWaiting } from "../src/services/waitingMessages.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { BOT_USER, fakeChannel, fakeId, fakeInteraction, fakeMessage, fakeUser } from "./helpers/discord.js";

const HOUR = 3_600_000;
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  // 12:00 in Baku
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.waitingMessage.deleteMany();
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => vi.useRealTimers());

describe("topics", () => {
  it("are recognised with endings and without diacritics", () => {
    const cases: [string, string[]][] = [
      ["Prisma ilə SQLite-ı kim işlədib?", ["data"]],
      ["REACT-də bu xətanı necə düzəldim?", ["frontend"]],
      ["React Native yoxsa Flutter?", ["mobile"]],
      ["Müsahibəyə necə hazırlaşım?", ["career"]],
      ["musahibeye nece hazirlasim?", ["career"]],
      ["İOS üçün hansı alət yaxşıdır?", ["mobile"]],
      ["Logonun rəngi necədir, dizaynda kim kömək edər?", ["design"]],
      ["Sistem dizaynını haradan öyrənim?", ["backend"]],
      ["Verilənlər bazasının dizaynını necə başlayım?", ["data"]],
      ["Is there a good way to handle reactions?", []],
      ["Express.js-də middleware sırası vacibdir?", ["backend"]],
      ["Bu niyə işləmir? ```import openai```", []],
      ["Mobil internet niyə zəifdir bu gün?", []],
      ["База данных падает, что делать?", ["data"]],
      ["Docker-də API niyə açılmır?", ["backend", "devops"]],
      ["İş tapşırığını nə vaxt verək?", []],
      ["Bu gün hava necədir, kim gəlir?", []],
      ["Baxın: https://github.com/x kim bilir?", []],
      ["Said necədir, rapid cavab?", []],
      ["C# öyrənmək üçün nə məsləhətdir?", ["backend"]],
    ];
    for (const [text, topics] of cases) expect(topicsOf(text), text).toEqual(topics);
  });

  it("are stored as a clean list", () => {
    expect(joinTopics(["design", "ai", "unknown", "ai"])).toBe("ai,design");
    expect(joinTopics([])).toBeNull();
    expect(parseTopics(null)).toEqual([]);
    expect(parseTopics("gone,ai")).toEqual(["ai"]);
  });

  it("give everyone a turn", () => {
    const helper = (id: string, askedAt: Date | null, topics = ["ai" as const]) => ({ id, askedAt, topics });
    const helpers = [
      helper("late", new Date(9)), helper("early", new Date(5)), helper("never", null),
      { id: "other", askedAt: null, topics: ["design" as const] },
    ];
    expect(chooseHelpers(["ai", "data"], helpers).map(({ id }) => id)).toEqual(["never", "early"]);
  });
});

describe("asking for help", () => {
  const QUESTION = "Postgres-də indeksi necə seçirsiniz?";

  function setup() {
    const channel = fakeChannel();
    const members = new Map<string, unknown>();
    (channel as any).guild = { members: { cache: members } };
    const client = { channels: { fetch: async () => channel } };
    const run = () => askAboutWaitingQuestions(client as never);
    const helper = async (helpTopics: string | null, data = {}) => {
      const { id } = fakeUser();
      members.set(id, { id });
      await db.user.create({ data: { discordId: id, username: "", helpTopics, lastActive: new Date(), ...data } });
      return id;
    };
    const ask = async (content = QUESTION) => {
      const message = fakeMessage({ channel, content });
      await processMessage(message as never);
      return message;
    };
    return { channel, members, run, helper, ask };
  }

  it("marks its call as answered, once, and still passes on replies to it", async () => {
    const { channel, run, helper, ask } = setup();
    const id = await helper("data");
    const { id: questionId } = await ask();
    advance(HOUR);
    await run();
    const [call] = await db.memberPost.findMany({ where: { callFor: questionId } });
    expect(call).toMatchObject({ kind: "question", channelId: channel.id });
    const edits: any[] = [];
    channel.messages.fetch = vi.fn(async (messageId: string) => {
      expect(messageId).toBe(call.messageId);
      return { content: "🙋 çağırış", edit: async (payload: unknown) => void edits.push(payload) };
    }) as never;
    const answer = async () => {
      const message = fakeMessage({ author: fakeUser(id), channel, content: "EXPLAIN ilə yoxla", repliedUser: BOT_USER, referenceId: call.messageId });
      Object.assign(message, { client: { ...message.client, channels: { fetch: async () => channel } } });
      await processMessage(message as never);
      return message;
    };
    await answer();
    expect(edits).toEqual([{ content: "🙋 çağırış\n-# ✅ Cavab yazılıb.", components: [], allowedMentions: { parse: [] } }]);
    await answer();
    expect(edits).toHaveLength(1);
    expect(await db.memberPost.count({ where: { messageId: call.messageId, callFor: null } })).toBe(1);
  });

  it("lets people sleep in at the weekend", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    vi.setSystemTime(new Date("2026-07-11T05:30:00Z")); // Saturday 09:30 in Baku
    await ask();
    vi.setSystemTime(new Date("2026-07-11T06:59:00Z"));
    await run();
    expect(channel.sent).toHaveLength(0);
    vi.setSystemTime(new Date("2026-07-11T07:00:00Z"));
    await run();
    expect(channel.sent).toHaveLength(1);
  });

  it("mentions two members who chose the topic, once, after an hour", async () => {
    const { channel, run, helper, ask } = setup();
    const ids = [await helper("data"), await helper("ai,data"), await helper("data")];
    await helper("design");
    const { id } = await ask();
    await run();
    expect(channel.sent).toHaveLength(0);
    const send = vi.spyOn(channel, "send");
    advance(HOUR);
    await Promise.all([run(), run()]);
    expect(channel.sent).toHaveLength(1);
    const [sent] = channel.sent as any[];
    expect(sent.allowedMentions.users).toHaveLength(2);
    for (const user of sent.allowedMentions.users) expect(ids).toContain(user);
    expect(sent.allowedMentions.repliedUser).toBe(false);
    expect((send.mock.calls as any)[0][0].reply.messageReference).toBe(id);
    expect(sent.content).toContain("Verilənlər bazası");
    expect(sent.content).not.toMatch(/\{\w+\}/);

    // The third one is still free today, and after that nobody is.
    await ask("SQL-də join necə işləyir?");
    await ask("Redis nə vaxt lazım olur?");
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(2);
    expect((channel.sent[1] as any).allowedMentions.users).toHaveLength(1);
  });

  it("takes the topic from the channel when the question names none", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("startup");
    await ask("Qiyməti saytda yazmaq lazımdır, yoxsa yox?");
    expect((await db.waitingMessage.findFirstOrThrow()).topics).toBe("");
    channel.name = "startup";
    await ask("Bunu necə etməliyəm, bilən var?");
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].content).toContain("Startap və biznes");
  });

  it("brings a newcomer together with someone who shares their topic", async () => {
    const { channel, run, helper } = setup();
    const id = await helper("startup");
    const newcomer = fakeUser();
    await db.user.create({ data: { discordId: newcomer.id, username: "" } });
    const messageId = fakeId();
    await noteMemberPost(newcomer.id, messageId, "intro");
    await addWaiting(newcomer.id, { channelId: channel.id, messageId, topics: ["startup"] });
    advance(HOUR);
    await run();
    expect(channel.sent[0].content).toContain(`<@${id}>, <@${newcomer.id}> özünü təqdim edib və ortaq mövzunuz var`);
    expect(channel.sent[0].allowedMentions).toEqual({ users: [id], repliedUser: false });
  });

  it("names only the topics that everyone called for a newcomer shares with them", async () => {
    const { channel, run, helper } = setup();
    const introduce = async () => {
      const { id } = fakeUser();
      const messageId = fakeId();
      await db.user.create({ data: { discordId: id, username: "" } });
      await addWaiting(id, { channelId: channel.id, messageId, topics: ["frontend", "career"] });
      await noteMemberPost(id, messageId, "intro");
      advance(HOUR);
      await run();
      return channel.sent.at(-1)!;
    };
    const front = await helper("frontend,design");
    expect((await introduce()).content).toMatch(/Frontend\*\*/);
    expect(channel.sent[0].content).not.toContain("Karyera");
    // Two who have nothing in common are not called together.
    await db.user.updateMany({ data: { helpAskedAt: null } });
    await helper("career");
    const call = await introduce();
    expect(call.allowedMentions!.users).toHaveLength(1);
    expect(call.content!.includes("Karyera")).toBe((call.allowedMentions!.users as string[])[0] !== front);
    expect(call.content).not.toMatch(/Frontend.*Karyera|Karyera.*Frontend/);
  });

  it("finds answers from while the bot was offline, but not talk with the author", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    const question = await ask();
    const asked = { messageId: question.id, discordId: question.author.id };
    const say = (content: string, extra: object = {}) =>
      ({ author: fakeUser(), content, channelId: channel.id, attachments: { size: 0 }, reference: null, mentions: { users: new Map() }, createdTimestamp: 1, ...extra }) as never;
    const named = { mentions: { users: new Map([[question.author.id, {}]]) } };
    const other = { reference: { messageId: "other" }, ...named };
    for (const no of [
      say("Sabah görüşərik, danışarıq", other),
      say("sabahkı görüşə gəlirsən?", named),
      say("👋", { reference: { messageId: question.id } }),
      say("Mən də maraqlanıram bununla"),
      say("Özüm tapdım, sağ olun", { author: question.author, ...named }),
    ]) expect(answers(no, asked)).toBe(false);
    for (const yes of [
      say("EXPLAIN ilə yoxla", { reference: { messageId: question.id } }),
      say("EXPLAIN ilə yoxlamaq lazımdır", named),
      say("EXPLAIN ilə yoxlamaq lazımdır", { channelId: question.id }),
    ]) expect(answers(yes, asked)).toBe(true);

    // In the thread that someone opened on the question.
    const thread = fakeChannel(question.id);
    channel.threads.cache.set(question.id, thread);
    thread.messages.fetch = vi.fn(async () => new Collection([["1", say("Bəlkə EXPLAIN kömək edər", { channelId: question.id })]]));
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(0);
    expect(await db.waitingMessage.count()).toBe(0);
  });

  it("does not call twice when only Discord's answer was lost", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    await ask();
    advance(HOUR);
    const { send } = channel;
    channel.send = async (payload: unknown) => {
      await send(payload);
      throw Object.assign(new Error("This operation was aborted"), { name: "AbortError" });
    };
    await run();
    await run();
    expect(channel.sent).toHaveLength(1);
  });

  it("asks again after an outage, but not when the message is the problem", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    await ask();
    advance(HOUR);
    const { send } = channel;
    channel.send = vi.fn().mockRejectedValue(Object.assign(new Error("Bad Gateway"), { status: 502 }));
    await run();
    expect((await db.waitingMessage.findFirstOrThrow()).askedAt).toBeNull();
    channel.send = vi.fn().mockRejectedValue(Object.assign(new Error("Unknown Message"), { status: 400 }));
    await run();
    channel.send = send;
    await run();
    expect(channel.sent).toHaveLength(0);
  });

  it("counts a topic as covered only by someone who is still around", async () => {
    const { helper } = setup();
    await db.user.updateMany({ data: { helpTopics: null } });
    await helper("data");
    await helper("design", { lastActive: new Date(Date.now() - 20 * 24 * HOUR) });
    expect(await topicsWithoutHelper(["data", "design", "design"])).toEqual(["design"]);
  });

  it("puts introductions first", async () => {
    const { channel, run, helper, ask } = setup();
    const id = await helper("data");
    await ask();
    const newcomer = fakeUser();
    await db.user.create({ data: { discordId: newcomer.id, username: "" } });
    const messageId = fakeId();
    await noteMemberPost(newcomer.id, messageId, "intro");
    await addWaiting(newcomer.id, { channelId: channel.id, messageId, topics: ["data"] });
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].content).toContain(`<@${id}>, <@${newcomer.id}> özünü təqdim edib`);
  });

  it("leaves an introduction to the greeters once they were reminded of it", async () => {
    const { channel, run, helper } = setup();
    await helper("data");
    const newcomer = fakeUser();
    const messageId = fakeId();
    await db.user.create({
      data: { discordId: newcomer.id, username: "", newcomer: { create: { channelId: channel.id, messageId, remindedAt: new Date() } } },
    });
    await addWaiting(newcomer.id, { channelId: channel.id, messageId, topics: ["data"] });
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(0);
  });

  it("asks a helper less often after calls without an answer, until they answer someone", async () => {
    const { channel, run, helper, ask } = setup();
    const id = await helper("data");
    const missed = async () => (await db.user.findUniqueOrThrow({ where: { discordId: id } })).helpMissed;
    const day = async () => {
      await db.user.update({ where: { discordId: id }, data: { lastActive: new Date() } });
      const question = await ask();
      advance(HOUR);
      await run();
      advance(23 * HOUR);
      return question;
    };
    for (let i = 0; i < 6; i++) await day();
    expect(channel.sent).toHaveLength(4);
    expect(await missed()).toBe(4);
    advance(24 * HOUR);
    const question = await day();
    expect(channel.sent).toHaveLength(4);
    await processMessage(fakeMessage({ channel, author: { ...fakeUser(), id }, repliedUser: question.author, referenceId: question.id, content: "EXPLAIN ilə yoxla" }) as never);
    expect(await missed()).toBe(0);
    await day();
    expect(channel.sent).toHaveLength(5);
  });

  it("asks nobody when the answer came without reply", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    await ask();
    advance(25 * 60_000);
    await processMessage(fakeMessage({ channel, content: "Mən WHERE-dəki sütundan başlayıram" }) as never);
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(0);
  });

  it("does not call someone who may have answered without reply", async () => {
    const { channel, run, helper, ask } = setup();
    const [wrote, other] = [await helper("data"), await helper("data")];
    const question = await ask();
    const message = {
      author: { id: wrote, bot: false }, content: "Mən sütunun seçiciliyinə baxıram", channelId: channel.id,
      attachments: { size: 0 }, reference: null, mentions: { users: new Map() }, createdTimestamp: 1,
    };
    channel.messages.fetch = vi.fn(async () => new Collection([["1", message]]));
    advance(HOUR);
    await run();
    expect(channel.sent[0].allowedMentions).toEqual({ users: [other], repliedUser: false });
    // Someone who only asked something else there can still help.
    await db.waitingMessage.updateMany({ data: { askedAt: null } });
    await db.user.updateMany({ data: { helpAskedAt: null } });
    Object.assign(message, { content: "Bəs MySQL-də bu necə olur?" });
    await run();
    expect(channel.sent[1].allowedMentions!.users).toHaveLength(2);
    Object.assign(message, { content: "Mən sütunun seçiciliyinə baxıram" });
    await db.user.updateMany({ data: { helpAskedAt: null } });
    // With nobody else to call, they are asked, in other words.
    await db.waitingMessage.updateMany({ where: { messageId: question.id }, data: { askedAt: null } });
    await db.user.update({ where: { discordId: other }, data: { helpTopics: null } });
    await run();
    expect(channel.sent).toHaveLength(3);
    expect(channel.sent[2].allowedMentions!.users).toEqual([wrote]);
    expect(channel.sent[2].content).toContain("hələ cavab yazmamısansa");
    expect(await db.waitingMessage.count({ where: { askedAt: null } })).toBe(0);
  });

  it("leaves out whoever cannot or should not be asked", async () => {
    const { channel, members, run, helper, ask } = setup();
    await helper("data", { trackingOptOut: true });
    await helper("data", { leftAt: new Date() });
    await helper("data", { lastActive: new Date(Date.now() - 20 * 24 * HOUR) });
    members.delete(await helper("data"));
    const asked = await ask();
    await db.user.updateMany({ where: { discordId: asked.author.id }, data: { helpTopics: "data" } });
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(0);
    // Nobody was free, so the question keeps its chance.
    await helper("data");
    channel.permissionsFor = () => new PermissionsBitField(0n);
    await run();
    expect(channel.sent).toHaveLength(0);
    channel.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
    await run();
    expect(channel.sent).toHaveLength(1);
  });

  it("asks once about a question split over several messages", async () => {
    const { channel, run, helper } = setup();
    for (let i = 0; i < 4; i++) await helper("frontend");
    const author = fakeUser();
    const say = (content: string) => processMessage(fakeMessage({ author, channel, content }) as never);
    await say("Salam, React bilən kim var?");
    advance(20 * 60_000);
    await say("useEffect React-də niyə iki dəfə işləyir?");
    advance(45 * 60_000);
    await run();
    expect(channel.sent).toHaveLength(0);
    advance(20 * 60_000);
    await run();
    advance(24 * HOUR);
    await run();
    expect(channel.sent).toHaveLength(1);
  });

  it("tells the author when a helper replies to the call instead of the question", async () => {
    const { channel, run, helper, ask } = setup();
    const id = await helper("data");
    const { author } = await ask();
    advance(HOUR);
    await run();
    const { messageId } = await db.memberPost.findFirstOrThrow({ where: { kind: "question", user: { discordId: author.id } } });
    const reply = fakeMessage({ author: fakeUser(id), channel, content: "Hansı versiyadır?", repliedUser: BOT_USER, referenceId: messageId });
    await processMessage(reply as never);
    expect(reply.replies[0]).toMatchObject({ content: `<@${author.id}>, <@${id}> sənin sualına cavab yazdı. İşinə yarasa, \`/thanks\` ilə bildir.` });
    expect(await db.waitingMessage.count({ where: { user: { discordId: author.id } } })).toBe(0);
    expect(await db.dailyActivity.count({ where: { user: { discordId: id }, replies: 1 } })).toBe(1);
  });

  it("drops questions that were settled without a reply", async () => {
    const { channel, run, helper } = setup();
    await helper("data");
    const author = fakeUser();
    const say = (content: string, by = fakeUser()) => processMessage(fakeMessage({ author: by, channel, content }) as never);
    await say(QUESTION, author);
    await say("İndeks əlavə etmisən? Yoxdursa, CREATE INDEX yaz");
    expect(await db.waitingMessage.count({ where: { talkedAt: null } })).toBe(0);
    advance(10_000);
    await say("Bəs Redis-i necə qurursunuz?", author);
    advance(10_000);
    await say("Tapdım, port səhv imiş", author);
    expect(await db.waitingMessage.count()).toBe(0);
    advance(10_000);
    await say("SQL sorğusu niyə yavaşdır belə?", author);
    channel.isThread = () => true;
    Object.assign(channel, { archived: true });
    advance(HOUR);
    await run();
    expect(channel.sent).toHaveLength(0);
  });

  it("stays quiet at night, about answered questions and about unknown topics", async () => {
    const { channel, run, helper, ask } = setup();
    await helper("data");
    await ask("Bu gün kim gəlir görüşə?");
    advance(HOUR);
    await run();
    await ask();
    vi.setSystemTime(new Date("2026-07-08T19:00:00Z"));
    await run();
    expect(channel.sent).toHaveLength(0);
    const { messageId } = await db.waitingMessage.findFirstOrThrow({ where: { topics: "data" } });
    await processMessage(fakeMessage({ channel, referenceId: messageId, content: "Sorğuna baxıb seç" }) as never);
    vi.setSystemTime(new Date("2026-07-09T07:00:00Z"));
    await run();
    expect(channel.sent).toHaveLength(0);
  });
});

describe("choosing topics", () => {
  it("saves the selection, shows it and can be emptied", async () => {
    const userId = fakeUser().id;
    const choose = async (values: string[]) => {
      const interaction = fakeInteraction({ userId, customId: "prefs:topics", values });
      await preferencesComponents.execute(interaction as never, ["topics"]);
      return interaction.last();
    };
    const shown = await choose(["design", "ai"]);
    expect(shown.method).toBe("update");
    expect(JSON.stringify(shown.embeds)).toContain("🤖 Süni intellekt, 🎨 Dizayn");
    const menu = (shown.components as any[])[1].components[0];
    expect(menu.options).toHaveLength(HELP_TOPICS.length);
    expect(menu.options.filter((o: any) => o.default).map((o: any) => o.value)).toEqual(["ai", "design"]);
    const saved = () => db.user.findUniqueOrThrow({ where: { discordId: userId } });
    expect(await saved()).toMatchObject({ helpTopics: "ai,design", lastActive: new Date() });
    await choose([]);
    expect((await saved()).helpTopics).toBeNull();
  });

  it("opens privately from the button under a question", async () => {
    const interaction = fakeInteraction({ customId: "prefs:open" });
    await preferencesComponents.execute(interaction as never, ["open"]);
    expect(interaction.last()).toMatchObject({ method: "reply", ephemeral: true });
    expect(interaction.text()).toContain("Kömək mövzuları");
  });
});
