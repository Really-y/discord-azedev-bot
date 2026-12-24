import { afterAll, beforeAll, expect, it } from "vitest";
import { Harness } from "./harness.js";
import { buttonsOf, snowflake } from "./mockDiscord.js";
import type { MockMessage } from "./mockDiscord.js";
import { addDays, dayKey, weekStart } from "../../src/utils/time.js";

/** A week of scheduled jobs, with the bot's clock moved from one to the next. */
const harness = new Harness();
const { db, discord } = harness;
const general = discord.addChannel("general");
const quiet = discord.addChannel("suallar");
const voice = discord.addChannel("voice", { type: 2, bitrate: 64_000, user_limit: 0 });
const ADMIN = snowflake(Date.now() - 1e9);
const MEMBERS = Array.from({ length: 7 }, (_, i) => snowflake(Date.now() - 9e8 + i * 1e6));
const [first, second] = MEMBERS;

/**
 * `day` counts from next Monday; `time` is Baku time. The minutes avoid the real
 * schedule, or the bot would run the same job by itself as well.
 */
const nextMonday = addDays(weekStart(dayKey()), 7);
const at = (day: number, time: string) => new Date(`${addDays(nextMonday, day)}T${time}:00+04:00`);
const text = (value: unknown) => JSON.stringify(value);

beforeAll(async () => {
  discord.addMember(ADMIN, "admin");
  MEMBERS.forEach((id, i) => discord.addMember(id, `member${i}`));
  await harness.prepare();
  await harness.startBot();
  await discord.command(ADMIN, general.id, "ayar", { sub: "setup", admin: true });
});

afterAll(() => harness.dispose());

it("Monday and Tuesday: opens the goal, the daily question and the pulse once each", async () => {
  const community = harness.channel("community").id;
  const daily = harness.channel("daily-question").id;
  const questionsBefore = harness.posts(daily).length;
  for (const time of ["12:05", "13:05"]) {
    await harness.run(at(0, time), "services/dailyQuestion.js", "catchUpDailyQuestion");
    await harness.run(at(0, time), "cron/communityGoal.js", "runCommunityGoal");
  }
  for (const time of ["12:05", "13:05"]) {
    await harness.run(at(1, time), "cron/pulse.js", "runPulse");
  }
  expect(harness.posts(community)).toHaveLength(2);
  expect(harness.posts(daily)).toHaveLength(questionsBefore + 1);
});

it("everyone talks, votes and spends time in voice", async () => {
  const community = harness.channel("community").id;
  const pulse = harness.posts(community).find((m) => buttonsOf(m).some((b) => b.custom_id.startsWith("pulse:")))!;
  const votes = buttonsOf(pulse).filter((b) => b.custom_id.startsWith("pulse:vote:"));
  for (const [i, id] of MEMBERS.entries()) {
    discord.say(id, general.id, `Bu gün layihənin ${i + 1}-ci hissəsini bitirdim`);
    await discord.press(id, community, pulse, votes[i % 2].custom_id);
  }
  // Changing one's mind replaces the vote.
  await discord.press(first, community, pulse, votes[4].custom_id);
  expect(await db.pulseResponse.count()).toBe(MEMBERS.length);

  // Events arrive in order: once the bot answers a command, it knows who is in voice.
  discord.speak(first, voice.id);
  await discord.command(first, general.id, "help");
  await harness.run(at(1, "15:02"), "cron/voiceActivity.js", "runVoiceTick");
  discord.speak(second, voice.id);
  await discord.command(second, general.id, "help");
  await harness.run(at(1, "15:07"), "cron/voiceActivity.js", "runVoiceTick");
  const spoken = await db.dailyActivity.findMany({ where: { voiceMinutes: { gt: 0 } }, include: { user: true } });
  expect(spoken.map((row) => [row.user.discordId, row.voiceMinutes]).sort()).toEqual(
    [[first, 5], [second, 5]].sort(),
  );
});

it("passes an unanswered question on to a member who offered to help", async () => {
  const panel = await discord.command(first, general.id, "preferences");
  await discord.select(first, general.id, panel.body, "prefs:topics", ["devops"]);
  const question = discord.say(second, quiet.id, "Docker konteyneri niyə dərhal bağlanır?") as MockMessage;
  await harness.until("question", () => db.waitingMessage.findFirst({ where: { topics: { contains: "devops" } } }));
  await db.waitingMessage.updateMany({ data: { createdAt: at(1, "14:03") } });
  expect(text((await discord.command(first, general.id, "quests")).body)).toContain(question.id);
  expect(text((await discord.command(second, general.id, "quests")).body)).not.toContain(question.id);
  for (const time of ["16:03", "16:04"]) {
    await harness.run(at(1, time), "services/helpers.js", "askAboutWaitingQuestions");
  }
  const asked = harness.posts(quiet.id).filter((m) => m.author.id !== second);
  expect(asked).toHaveLength(1);
  expect(asked[0].content).toContain(`<@${first}>`);
  expect(asked[0].message_reference?.message_id).toBe(question.id);
  const opened = await discord.press(second, quiet.id, asked[0], "prefs:open");
  expect(opened.ephemeral).toBe(true);
});

it("Thursday: closes the pulse with the average and no names", async () => {
  const community = harness.channel("community").id;
  await harness.run(at(3, "12:05"), "cron/pulse.js", "runPulse");
  const result = harness.posts(community).at(-1)!;
  for (const id of MEMBERS) expect(text(result)).not.toContain(id);
  expect(harness.posts(community).some((m) => buttonsOf(m).some((b) => b.custom_id.startsWith("pulse:")))).toBe(false);
});

it("Friday: invites when nobody joined, and draws no pairs", async () => {
  const coffee = harness.channel("coffee-roulette").id;
  await harness.run(at(4, "12:05"), "cron/coffeeRoulette.js", "runCoffeeRoulette");
  await harness.run(at(4, "13:05"), "cron/coffeeRoulette.js", "runCoffeeRoulette");
  expect(await db.coffeePair.count()).toBe(0);
  expect(harness.posts(coffee)).toHaveLength(1);
  const [invitation] = harness.posts(coffee);
  for (const id of MEMBERS) {
    const reply = await discord.press(id, coffee, invitation, "coffee:join");
    expect(reply.ephemeral).toBe(true);
  }
  expect(await db.user.count({ where: { coffeeOptIn: true } })).toBe(MEMBERS.length);
});

it("next Friday: pairs those who joined and pays both once both confirm", async () => {
  const coffee = harness.channel("coffee-roulette").id;
  await harness.run(at(11, "12:05"), "cron/coffeeRoulette.js", "runCoffeeRoulette");
  await harness.run(at(11, "13:05"), "cron/coffeeRoulette.js", "runCoffeeRoulette");
  expect(harness.posts(coffee)).toHaveLength(2);
  expect(harness.posts(coffee)[1].allowed_mentions).toMatchObject({ parse: [] });
  const pairs = await db.coffeePair.findMany({ include: { user1: true, user2: true } });
  expect(pairs).toHaveLength(3);
  expect(harness.posts(coffee).filter((m) => m.content.includes("@everyone"))).toEqual([]);
  const announced = harness.posts(coffee).map((m) => m.content).join("\n");
  for (const { user1, user2 } of pairs) {
    expect(announced.split(`<@${user1.discordId}>`)).toHaveLength(2);
    expect(announced.split(`<@${user2.discordId}>`)).toHaveLength(2);
  }

  const { threadId, user1, user2 } = pairs[0];
  const prompt = harness.posts(threadId!)[0];
  const done = buttonsOf(prompt).find((b) => b.custom_id.startsWith("coffee:done")).custom_id;
  await discord.press(user1.discordId, threadId!, prompt, done);
  // Not their total: members who are still in voice may earn points at any minute.
  const paid = (userId: string) => db.transaction.count({ where: { userId, description: "Coffee Roulette" } });
  expect(await paid(user1.id)).toBe(0);
  await discord.press(user2.discordId, threadId!, prompt, done);
  await discord.press(user2.discordId, threadId!, prompt, done);
  for (const user of [user1, user2]) {
    const after = (await harness.member(user.discordId))!;
    expect(await paid(user.id)).toBe(1);
    expect(after.azcPoints).toBeGreaterThan(user.azcPoints);
  }
});

it("sells a role once and gives it to the buyer", async () => {
  // Not one of the two still in voice, who may earn points at any minute.
  const buyer = MEMBERS[2];
  const role = [...discord.roles.values()].find((r) => r.position === 1);
  await discord.command(ADMIN, general.id, "shop", {
    sub: "add", values: { name: "Gecə quşu", price: 60, role: role.id }, admin: true,
  });
  await db.user.update({ where: { discordId: buyer }, data: { azcPoints: 100 } });
  const shop = await discord.command(buyer, general.id, "shop", { sub: "view" });
  const buy = buttonsOf(shop.body).find((b) => b.label.includes("Gecə quşu"));
  const ask = await discord.press(buyer, general.id, shop.body, buy.custom_id);
  const confirm = buttonsOf(ask.body).find((b) => b.custom_id.startsWith("shop:confirm")).custom_id;
  await Promise.all([1, 2, 3].map(() => discord.press(buyer, general.id, ask.body, confirm)));
  expect((await harness.member(buyer))!.azcPoints).toBe(40);
  expect(await db.purchase.count()).toBe(1);
  expect(discord.members.get(buyer).roles).toContain(role.id);
});

it("Sunday and Monday: posts the recap, the private report and a new goal", async () => {
  const board = harness.channel("leaderboard").id;
  await harness.run(at(6, "20:01"), "cron/weeklyRecap.js", "runWeeklyRecap");
  await harness.run(at(6, "20:01"), "cron/weeklyRecap.js", "runWeeklyRecap");
  expect(harness.posts(board)).toHaveLength(1);
  await harness.run(at(7, "09:01"), "cron/healthReport.js", "runHealthReport");
  const report = harness.posts(harness.channel("admin-report").id);
  expect(report).toHaveLength(1);
  for (const id of MEMBERS) expect(text(report)).not.toContain(id);
  await harness.run(at(7, "10:31"), "cron/communityGoal.js", "runCommunityGoal");
  expect(await db.communityGoal.count()).toBeGreaterThanOrEqual(2);
});

it("later: writes only to inactive members who asked for reminders", async () => {
  await db.user.update({ where: { discordId: second }, data: { dmOptIn: true } });
  const remind = () => harness.run(at(25, "18:01"), "services/reengagement.js", "sendReminders");
  const reminders = () => discord.messages.filter((m) => m.channel_id.startsWith("dm-"));
  // Nothing new to show them yet, so nobody is written to.
  await remind();
  expect(reminders()).toEqual([]);
  await harness.run(at(25, "17:01"), "services/dailyQuestion.js", "catchUpDailyQuestion");
  await remind();
  await remind();
  expect(reminders().map((m) => m.channel_id)).toEqual([`dm-${second}`]);
});

it("never sent Discord anything invalid or logged an error", () => {
  expect(discord.problems).toEqual([]);
  expect(harness.errors()).toEqual([]);
});
