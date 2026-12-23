import { afterAll, beforeAll, expect, it } from "vitest";
import { Harness } from "./harness.js";
import { buttonsOf, snowflake } from "./mockDiscord.js";
import type { MockMessage } from "./mockDiscord.js";

/**
 * One continuous story, because that is how a server lives: later steps rely on
 * what earlier ones did.
 */
const harness = new Harness();
const { db, discord } = harness;
const ADMIN = snowflake(Date.now() - 1e9);
const AYSEL = snowflake(Date.now() - 9e8);
const RASHAD = snowflake(Date.now() - 8e8);
const NEWBIE = snowflake();
const general = discord.addChannel("general");

const until: Harness["until"] = (...args) => harness.until(...args);
const member = (discordId: string) => harness.member(discordId);
const channelNamed = (name: string) => harness.channel(name);
const lastIn = (channelId: string, matches: (m: MockMessage) => boolean = () => true) =>
  harness.posts(channelId).filter(matches).at(-1);
const has = (customId: string) => (m: MockMessage) => buttonsOf(m).some((b) => b.custom_id === customId);

beforeAll(async () => {
  discord.addMember(ADMIN, "admin");
  discord.addMember(AYSEL, "aysel");
  discord.addMember(RASHAD, "rashad");
  await harness.prepare();
  // A member from before the update, with points but no activity records.
  await db.user.create({
    data: { discordId: RASHAD, username: "rashad", azcPoints: 40, xp: 120, level: 2, lastActive: new Date() },
  });
  await harness.startBot();
});

afterAll(() => harness.dispose());

it("starts, registers valid commands and creates only the core channels", async () => {
  expect(discord.commands.length).toBeGreaterThanOrEqual(16);
  expect(discord.problems).toEqual([]);
  const names = [...discord.channels.values()].map((c) => c.name);
  expect(names).toEqual(expect.arrayContaining(["daily-question", "coffee-roulette", "leaderboard"]));
  expect(names).not.toContain("community");
});

it("lets only admins change settings, and sets up the rest on request", async () => {
  const denied = await discord.command(AYSEL, general.id, "ayar", { sub: "setup" });
  expect(denied.ephemeral).toBe(true);
  expect(channelNamed("community")).toBeUndefined();
  await discord.command(ADMIN, general.id, "ayar", { sub: "setup", admin: true });
  expect(channelNamed("community")).toBeDefined();
  expect(channelNamed("admin-report").permission_overwrites.length).toBeGreaterThan(0);
  const before = discord.channels.size;
  await discord.command(ADMIN, general.id, "ayar", { sub: "setup", admin: true });
  expect(discord.channels.size).toBe(before);
});

it("welcomes a newcomer, posts their introduction and credits whoever replies", async () => {
  const welcomeId = channelNamed("welcome").id;
  discord.join(NEWBIE, "newbie");
  const welcome = await until("welcome", () => lastIn(welcomeId));
  expect(welcome.content).toContain(`<@${NEWBIE}>`);
  expect(welcome.allowed_mentions.users).toEqual([NEWBIE]);

  const introButton = buttonsOf(welcome)[0].custom_id;
  const modal = await discord.press(NEWBIE, welcomeId, welcome, introButton);
  expect(modal.type).toBe(9);
  const inputs = modal.body.components.flatMap((row: any) => row.components);
  const values = Object.fromEntries(inputs.map((i: any) => [i.custom_id, "Backend öyrənirəm, Go ilə məşğulam"]));
  await discord.submit(NEWBIE, welcomeId, welcome, modal.body, values);
  const intro = await until("intro", () => lastIn(welcomeId, (m) => JSON.stringify(m.embeds).includes("Go ilə")));

  discord.say(AYSEL, welcomeId, "Xoş gəldin! Go üçün hansı kitabı oxuyursan?", intro);
  await until("newcomer reply credit", async () =>
    (await db.dailyActivity.findFirst({ where: { user: { discordId: AYSEL }, newcomerReplies: 1 } })));
  const notice = await until("reply notice", () => lastIn(welcomeId, (m) => m.content.includes("təqdimatına cavab")));
  expect(notice.allowed_mentions.users).toEqual([NEWBIE]);
  const watch = await db.newcomerWatch.findFirstOrThrow({ where: { user: { discordId: NEWBIE } } });
  expect(watch.repliedAt).not.toBeNull();
});

it("posts the daily question and rewards the first answer only", async () => {
  const dailyId = channelNamed("daily-question").id;
  await discord.command(ADMIN, general.id, "daily", { sub: "trigger", admin: true });
  const question = await until("question", () => lastIn(dailyId));
  const stored = await db.dailyQuestion.findFirstOrThrow({ where: { messageId: question.id } });
  expect(stored.threadId).not.toBeNull();

  const answerId = `daily:answer:${stored.id}`;
  const before = await member(AYSEL);
  for (const text of ["Mən əvvəlcə kiçik prototip yazıram", "Bir fikir də əlavə edim: testlər"]) {
    const modal = await discord.press(AYSEL, dailyId, question, answerId);
    const field = modal.body.components[0].components[0].custom_id;
    const done = await discord.submit(AYSEL, dailyId, question, modal.body, { [field]: text });
    expect(done.ephemeral).toBe(true);
  }
  expect(discord.messages.filter((m) => m.channel_id === stored.threadId)).toHaveLength(2);
  expect(await db.dailyParticipation.count({ where: { user: { discordId: AYSEL } } })).toBe(1);
  expect((await member(AYSEL))!.xp).toBeGreaterThan(before!.xp);

  // A plain message in the thread counts too.
  discord.say(RASHAD, stored.threadId!, "Məncə sürət daha vacibdir, sonra düzəldirik");
  await until("thread answer", () => db.dailyParticipation.findFirst({ where: { user: { discordId: RASHAD } } }));
  const rows = await db.dailyParticipation.findMany();
  expect(rows.every((row) => row.response === "")).toBe(true);
});

it("keeps old members' points and gives thanks once per person a day", async () => {
  discord.say(AYSEL, general.id, `!təşəkkür <@${RASHAD}>`);
  await until("thanks", () => db.transaction.findFirst({ where: { user: { discordId: RASHAD }, description: { contains: "hank" } } }));
  const points = (await member(RASHAD))!.azcPoints;
  const second = await discord.command(AYSEL, general.id, "thanks", { values: { user: RASHAD } });
  expect(second.ephemeral).toBe(true);
  expect((await member(RASHAD))!.azcPoints).toBe(points);
  const ledger = JSON.stringify(await db.transaction.findMany());
  expect(ledger).not.toContain("aysel");
});

it("answers every member command in both languages", async () => {
  const run = async () => {
    for (const [name, sub] of [
      ["help"], ["profile"], ["quests"], ["achievements"], ["leaderboard"], ["goal"], ["daily", "view"],
      ["quiz"], ["insights"], ["shop", "view"], ["preferences"], ["mydata", "export"],
    ] as [string, string?][]) {
      const result = await discord.command(AYSEL, general.id, name, { sub });
      const text = JSON.stringify([result.body, result.followUps]);
      expect(text, name).not.toMatch(/\{[a-zA-Z]\w*\}|undefined|\bNaN\b/);
    }
  };
  await run();
  await discord.command(ADMIN, general.id, "ayar", { sub: "language", values: { language: "en" }, admin: true });
  const help = await discord.command(AYSEL, general.id, "help");
  expect(JSON.stringify(help.body)).not.toMatch(/[əğşıƏĞŞ]/);
  await run();
  await discord.command(ADMIN, general.id, "ayar", { sub: "language", values: { language: "az" }, admin: true });
  for (const name of ["health"]) {
    await discord.command(ADMIN, general.id, name, { admin: true });
    const denied = await discord.command(AYSEL, general.id, name);
    expect(denied.ephemeral).toBe(true);
  }
});

it("creates a live session for an admin once and announces it once", async () => {
  const general = channelNamed("general");
  const voice = discord.addChannel("Görüş", { type: 2, bitrate: 64_000, user_limit: 0 });
  discord.dispatch("CHANNEL_CREATE", voice);
  const report = { components: [{ components: [{ type: 2, custom_id: "session:new:19" }] }] };
  const modal = await discord.press(ADMIN, general.id, report, "session:new:19", true);
  expect(modal.type).toBe(9);
  const values = Object.fromEntries(modal.body.components.map(({ component }: any) => [component.custom_id, component.value ?? ""]));
  expect(values.time).toBe("19:00");

  const online = { ...values, voice: voice.id };
  const [created] = await Promise.all([1, 2].map(() => discord.submit(ADMIN, general.id, report, modal.body, online, true)));
  expect(discord.events).toMatchObject([{ channel_id: voice.id, entity_type: 2 }]);
  // 19:00 in Baku.
  expect(discord.events[0].scheduled_start_time).toMatch(/T15:00:00/);
  await discord.submit(ADMIN, general.id, report, modal.body, { ...values, title: "Kofe", place: "Port Baku" }, true);
  expect(discord.events[1]).toMatchObject({ name: "Kofe", entity_type: 3, entity_metadata: { location: "Port Baku" } });

  const button = buttonsOf(created.body)[0].custom_id;
  await Promise.all([1, 2].map(() => discord.press(ADMIN, general.id, created.body, button, true)));
  const posts = discord.messages.filter((m) => m.content.includes(discord.events[0].id));
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ channel_id: channelNamed("community").id, allowed_mentions: { parse: [] } });
});

it("completes the quiz by buttons and lets the member erase the result", async () => {
  let view = await discord.command(RASHAD, general.id, "quiz");
  for (let step = 0; step < 12; step++) {
    const saved = await member(RASHAD);
    if (saved?.motivationType) break;
    const buttons = buttonsOf(view.body).filter((b) => !/back|cancel/.test(b.custom_id));
    const next = buttons.find((b) => b.custom_id.endsWith("h")) ?? buttons[0];
    view = await discord.press(RASHAD, general.id, view.body, next.custom_id);
  }
  expect((await member(RASHAD))!.motivationType).toBeTruthy();
  const remove = buttonsOf(view.body).find((b) => /delete|remove|clear/.test(b.custom_id));
  await discord.press(RASHAD, general.id, view.body, remove.custom_id);
  expect((await member(RASHAD))!.motivationType).toBeNull();
});

it("analyses a member only after they consent", async () => {
  const ask = await discord.command(RASHAD, general.id, "insights");
  expect(ask.ephemeral).toBe(true);
  expect((await member(RASHAD))!.insightsConsentAt).toBeNull();
  await discord.press(RASHAD, general.id, ask.body, buttonsOf(ask.body)[0].custom_id);
  expect((await member(RASHAD))!.insightsConsentAt).not.toBeNull();
});

it("does not lose or repeat anything across a restart", async () => {
  const before = await db.user.findMany({ orderBy: { discordId: "asc" } });
  const questions = discord.messages.filter(has(buttonsOf(lastIn(channelNamed("daily-question").id))[0].custom_id)).length;
  await harness.stopBot();
  await harness.startBot();
  expect((await db.user.findMany({ orderBy: { discordId: "asc" } })).map((u) => [u.azcPoints, u.xp, u.currentStreak]))
    .toEqual(before.map((u) => [u.azcPoints, u.xp, u.currentStreak]));
  expect(discord.messages.filter(has(buttonsOf(lastIn(channelNamed("daily-question").id))[0].custom_id))).toHaveLength(questions);
  // Buttons posted before the restart still work.
  const dailyId = channelNamed("daily-question").id;
  const question = lastIn(dailyId)!;
  const modal = await discord.press(NEWBIE, dailyId, question, buttonsOf(question)[0].custom_id);
  expect(modal.type).toBe(9);
});

it("erases a member and does not record them again", async () => {
  const ask = await discord.command(AYSEL, general.id, "mydata", { sub: "delete" });
  await discord.press(AYSEL, general.id, ask.body, "mydata:delete");
  discord.say(AYSEL, general.id, "Bu mesaj artıq sayılmamalıdır");
  const probe = discord.say(RASHAD, general.id, "Yoxlama üçün başqa mesaj yazıram");
  discord.react(NEWBIE, probe);
  await until("later event", () =>
    db.dailyActivity.findFirst({ where: { user: { discordId: NEWBIE }, reactionsGiven: 1 } }));
  expect(await member(AYSEL)).toMatchObject({ username: "", xp: 0, azcPoints: 0, trackingOptOut: true });
  expect(await db.dailyActivity.count({ where: { user: { discordId: AYSEL } } })).toBe(0);
});

it("notices when someone leaves", async () => {
  discord.leave(NEWBIE);
  await until("leave", async () => (await member(NEWBIE))?.leftAt);
});

it("never sent Discord anything invalid or logged an error", () => {
  expect(discord.problems).toEqual([]);
  expect(harness.errors()).toEqual([]);
});
