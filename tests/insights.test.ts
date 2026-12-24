import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insightsCommand } from "../src/commands/insights.js";
import { insightsComponents } from "../src/components/insights.js";
import { FACTS, buildInsights, collectSignals, decodeStep, encodeStep, repliesInTen } from "../src/domain/insights.js";
import type { ActivityDay, InsightsReport } from "../src/domain/insights.js";
import { emptyCounts } from "../src/domain/metrics.js";
import type { MetricDelta } from "../src/domain/metrics.js";
import { MOTIVATION_TYPES } from "../src/domain/motivation.js";
import type { MotivationType } from "../src/domain/motivation.js";
import { ChannelType, PermissionsBitField } from "discord.js";
import { generateText } from "../src/services/ai.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { addDays } from "../src/utils/time.js";
import { addWaiting } from "../src/services/waitingMessages.js";
import { fakeId, fakeInteraction } from "./helpers/discord.js";

vi.mock("../src/services/ai.js", () => ({ generateText: vi.fn(async () => null), hasAi: () => true }));
const ai = vi.mocked(generateText);

const TODAY = "2026-07-08"; // Wednesday

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T08:00:00Z`) });
  ai.mockReset().mockResolvedValue(null);
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

const row = (daysAgo: number, counts: MetricDelta = { messages: 1 }): ActivityDay => ({
  ...emptyCounts(),
  ...counts,
  day: addDays(TODAY, -daysAgo),
});
const rows = (count: number, counts?: MetricDelta, from = 0) =>
  Array.from({ length: count }, (_, i) => row(from + i, counts));

const build = (input: Partial<Parameters<typeof buildInsights>[0]> & { rows: ActivityDay[] }) =>
  buildInsights({ firstDay: "2026-01-01", today: TODAY, motivation: null, given: null,
    possible: { hasDailyQuestion: true, hasNewcomers: true }, ...input });

function ready(report: InsightsReport) {
  if (report.status !== "ready") throw new Error("Report is not ready");
  return report;
}

const EVERYTHING: MetricDelta = {
  messages: 10, replies: 10, peopleReached: 5, channelsUsed: 4, voiceMinutes: 60,
  newcomerReplies: 2, thanksReceived: 3, dailyAnswers: 1, questsCompleted: 2,
};

describe("insights report", () => {
  it("shows every figure once", () => {
    const shown = Object.values(FACTS).flat();
    expect(new Set(shown).size).toBe(shown.length);
    const hidden = Object.keys(collectSignals([])).filter((signal) => !shown.includes(signal as never));
    expect(hidden.sort()).toEqual(["extraChannels", "messages"]);
  });

  it("does not take one channel used daily for variety", () => {
    expect(collectSignals(rows(20, { messages: 1, channelsUsed: 1 })).extraChannels).toBe(0);
    expect(collectSignals([row(0, { channelsUsed: 3 }), row(1, { channelsUsed: 0 })]).extraChannels).toBe(2);
  });

  it("ignores days of only being thanked", () => {
    const days = [row(1), row(2), row(3), row(5), row(6), row(4, { thanksReceived: 1 })];
    expect(collectSignals(days)).toMatchObject({ activeDays: 5, thanksReceived: 1 });
  });

  it("counts a day with a coffee meeting towards a step for more active days", () => {
    const given = { dimension: "consistency", motivation: null, day: addDays(TODAY, -5), base: 0 } as const;
    const report = ready(build({ rows: rows(6, undefined, 6), given, coffeeDays: [addDays(TODAY, -3), addDays(TODAY, -1)] }));
    expect(report.signals).toMatchObject({ activeDays: 8, coffeeChats: 2 });
    expect(report.progress).toMatchObject({ signal: "activeDays", count: 2 });
  });

  it("needs five active days", () => {
    expect(build({ rows: [] })).toEqual({ status: "thin", activeDays: 0 });
    expect(build({ rows: rows(4) })).toEqual({ status: "thin", activeDays: 4 });
    // Someone who met for coffee that day was not absent; a day counts once.
    expect(build({ rows: rows(4), coffeeDays: [addDays(TODAY, -9)] }).status).toBe("ready");
    expect(build({ rows: rows(4), coffeeDays: [TODAY] })).toEqual({ status: "thin", activeDays: 4 });
    expect(build({ rows: rows(5) }).status).toBe("ready");
  });

  it("counts today and 27 days before it, and only days that could be recorded", () => {
    expect(ready(build({ rows: rows(60) }))).toMatchObject({ days: 28, signals: { activeDays: 28 }, veryActive: true });
    expect(build({ rows: rows(10, undefined, 28) }).status).toBe("thin");
    expect(ready(build({ rows: rows(5), firstDay: addDays(TODAY, -9) })).days).toBe(10);
  });

  it("compares only with a previous window that was fully recorded", () => {
    const active = [...rows(10), ...rows(10, { replies: 2 }, 28)];
    const firstDay = (daysAgo: number) => addDays(TODAY, -daysAgo);
    expect(ready(build({ rows: active, firstDay: firstDay(55) })).before).toMatchObject({ replies: 20 });
    expect(ready(build({ rows: active, firstDay: firstDay(54) })).before).toBeNull();
    expect(ready(build({ rows: [...rows(10), ...rows(4, undefined, 28)], firstDay: firstDay(90) })).before).toBeNull();
  });
});

describe("before a month can be compared", () => {
  const twoWeeks = [...rows(5, { messages: 3, replies: 2 }), ...rows(2, { messages: 1, replies: 1 }, 8)];

  it("puts the last two weeks side by side once both were recorded and lived in", () => {
    const weeks = (input: Parameters<typeof build>[0]) => ready(build(input)).weeks;
    expect(weeks({ rows: twoWeeks, firstDay: addDays(TODAY, -14) })).toMatchObject({
      // Today is not over yet, so it is left out.
      now: { replies: 8, activeDays: 4 }, before: { replies: 2, activeDays: 2 },
    });
    expect(weeks({ rows: twoWeeks, firstDay: addDays(TODAY, -13) })).toBeNull();
    expect(weeks({ rows: twoWeeks.slice(0, 6), firstDay: "2026-01-01" })).toBeNull();
    const month = [...rows(10), ...rows(10, undefined, 28)];
    expect(ready(build({ rows: month }))).toMatchObject({ weeks: null, before: { activeDays: 10 } });
  });

  it("tells how many of ten messages were replies, once there are ten", () => {
    const share = (messages: number, replies: number) => repliesInTen(collectSignals([row(0, { messages, replies })]));
    expect([share(9, 9), share(10, 4), share(200, 199), share(50, 0)]).toEqual([null, 4, 10, 0]);
  });
});

describe("the step", () => {
  // Does everything regularly except for what is overridden.
  const regular = { messages: 3, replies: 2, newcomerReplies: 1, dailyAnswers: 1, channelsUsed: 3, questsCompleted: 1 };
  const step = (lacks: MetricDelta, motivation: MotivationType | null = null) =>
    ready(build({ rows: rows(20, { ...regular, ...lacks }), motivation })).step;

  it("asks for what the member does not do yet, and for nothing they do", () => {
    expect(step({})).toBeNull();
    expect(step({ replies: 0 })).toMatchObject({ dimension: "connection", motivation: null, day: TODAY, base: 0 });
    expect(step({ channelsUsed: 1 })).toMatchObject({ dimension: "curiosity" });
    expect(step({ dailyAnswers: 0 })).toMatchObject({ dimension: "contribution" });
    // A helper is asked to answer newcomers instead, which this one does.
    expect(step({ dailyAnswers: 0 }, "helper")).toBeNull();
    expect(step({ newcomerReplies: 0 }, "helper")).toMatchObject({ dimension: "contribution", motivation: "helper" });
  });

  it("starts with what the member says they enjoy", () => {
    const quiet = { replies: 0, newcomerReplies: 0, dailyAnswers: 0, channelsUsed: 1, questsCompleted: 0 };
    expect(step(quiet, "helper")?.dimension).toBe("contribution");
    expect(step(quiet, "connector")?.dimension).toBe("connection");
    expect(step(quiet, "explorer")?.dimension).toBe("curiosity");
    const enjoys = (lacks: MetricDelta, motivation: MotivationType | null) =>
      ready(build({ rows: rows(20, { ...regular, ...lacks }), motivation })).doesWhatTheyEnjoy;
    expect(enjoys({}, "helper")).toBe(true);
    // Small talk is no help, and neither is time in voice.
    expect(enjoys({ newcomerReplies: 0, voiceMinutes: 60 }, "helper")).toBe(false);
    expect(enjoys({ newcomerReplies: 0, questionsAnswered: 1 }, "helper")).toBe(true);
    expect(enjoys({}, null)).toBeNull();
  });

  it("stays for a week, counts what was done since, and is not given twice in a row", () => {
    const day = (daysAgo: number, replies: number) => row(daysAgo, { messages: 1, replies });
    const early = [day(12, 0), day(11, 0), day(10, 0), day(9, 0), day(8, 1)];
    const given = { dimension: "connection", motivation: null, day: addDays(TODAY, -8), base: 1 } as const;
    // The reply from before the step was shown does not count.
    const kept = ready(build({ rows: [...early, day(6, 2)], given: { ...given, day: addDays(TODAY, -6), base: 1 } }));
    expect(kept).toMatchObject({ isStepNew: false, step: { day: addDays(TODAY, -6) }, progress: { count: 1, signal: "replies" } });
    const next = ready(build({ rows: [...early, day(5, 3)], given }));
    expect(next).toMatchObject({ isStepNew: true, progress: { step: given, count: 3 } });
    expect(next.step?.dimension).not.toBe("connection");
    expect(next.step?.day).toBe(TODAY);
    // Another quiz result asks for another step at once; an old one is let go.
    const fresh = { ...given, day: TODAY };
    expect(ready(build({ rows: early, given: fresh, motivation: "explorer" })).isStepNew).toBe(true);
    expect(ready(build({ rows: early, given: { ...given, day: addDays(TODAY, -29) } })).progress).toBeNull();
  });

  it("asks only for what the server offers", () => {
    const quiet = rows(20, { ...regular, dailyAnswers: 0, newcomerReplies: 0 });
    const given = (hasDailyQuestion: boolean, hasNewcomers: boolean, motivation: MotivationType | null) =>
      ready(build({ rows: quiet, motivation, possible: { hasDailyQuestion, hasNewcomers } })).step?.dimension;
    expect([given(true, false, null), given(false, true, null)]).toEqual(["contribution", undefined]);
    expect([given(false, true, "helper"), given(true, false, "helper")]).toEqual(["contribution", undefined]);
  });

  it("measures a short history by its own length, and counts talking in voice", () => {
    const week = { rows: rows(7, { messages: 1, channelsUsed: 1 }), firstDay: addDays(TODAY, -6) };
    const first = ready(build({ ...week, motivation: "achiever" }));
    expect(first).toMatchObject({ days: 7, signals: { activeDays: 7 } });
    expect(first.step?.dimension).not.toBe("consistency");
    const talks = ready(build({ rows: rows(20, { voiceMinutes: 60 }), motivation: "connector" }));
    expect(talks.doesWhatTheyEnjoy).toBe(true);
    expect(talks.step?.dimension).not.toBe("connection");
  });

  it("does not call a step skipped that was replaced after a new quiz result", () => {
    const given = { dimension: "connection", motivation: null, day: TODAY, base: 0 } as const;
    const report = ready(build({ rows: rows(10, { messages: 1 }), given, motivation: "connector" }));
    expect(report).toMatchObject({ isStepNew: true, progress: null, step: { dimension: "connection", motivation: "connector" } });
  });

  it("survives being stored", () => {
    for (const motivation of [null, ...MOTIVATION_TYPES]) {
      const given = { dimension: "curiosity", motivation, day: TODAY, base: 2 } as const;
      expect(decodeStep(encodeStep(given))).toEqual(given);
    }
    for (const broken of [null, "", "x", "curiosity", "mood::2026-07-08:1"]) expect(decodeStep(broken)).toBeNull();
  });
});

async function seed(count: number, data: object = {}, counts: MetricDelta = EVERYTHING) {
  const discordId = fakeId();
  await db.user.create({
    data: {
      discordId,
      username: "secret-name",
      insightsConsentAt: new Date(),
      activity: {
        create: rows(count, counts).map((r) => ({ ...r })),
      },
      ...data,
    },
  });
  return discordId;
}

async function click(action: string, userId: string) {
  const interaction = fakeInteraction({ customId: `insights:${action}`, userId, username: "secret-name" });
  interaction.isButton = () => true;
  await insightsComponents.execute(interaction as never, [action]);
  return interaction;
}

async function open(userId: string) {
  const interaction = fakeInteraction({ userId });
  await insightsCommand.execute(interaction as never);
  return interaction;
}

const consentAt = async (discordId: string) =>
  (await db.user.findUnique({ where: { discordId } }))?.insightsConsentAt;

describe("/insights", () => {
  it("comes with a real message to start from, or the question of the day", async () => {
    await db.dailyQuestion.deleteMany();
    await db.waitingMessage.deleteMany();
    const userId = await seed(10, {}, { messages: 1 });
    const inGuild = async () => {
      const guild: any = { id: "1", channels: { cache: new Map() } };
      const all = new PermissionsBitField(PermissionsBitField.All);
      guild.channels.cache.set("55", { type: ChannelType.GuildText, isThread: () => false, permissionsFor: () => all });
      const interaction = fakeInteraction({ userId, guild });
      Object.assign(interaction, { guildId: "1", member: { id: userId, guild } });
      await insightsCommand.execute(interaction as never);
      expect(interaction.text()).not.toMatch(/\{\w+\}|undefined/);
      return interaction.text();
    };
    expect(await inGuild()).not.toMatch(/Buradan başla|Günün sualı:/);

    const question = await db.dailyQuestion.create({
      data: { question: "Hansı editoru işlədirsən?", date: new Date(`${TODAY}T00:00:00Z`), messageId: "5", channelId: "6", createdBy: "ai" },
    });
    expect(await inGuild()).toContain(`daily:answer:${question.id}`);
    const user = (await db.user.findUnique({ where: { discordId: userId } }))!;
    await db.dailyParticipation.create({ data: { questionId: question.id, userId: user.id, response: "" } });
    const answered = await inGuild();
    expect(answered).not.toContain("daily:answer");
    // A step from before is for the next question, and no new one asks for an answer.
    await db.user.update({ where: { id: user.id }, data: { insightsStep: `contribution::${TODAY}:0` } });
    expect(await inGuild()).toContain("Bu, növbəti sual üçündür");
    await db.user.update({ where: { id: user.id }, data: { insightsStep: null } });
    expect(await inGuild()).not.toMatch(/[Gg]ünün sualına/);

    const asker = fakeId();
    await db.user.create({ data: { discordId: asker, username: "" } });
    await addWaiting(asker, { channelId: "55", messageId: "77" });
    await db.waitingMessage.updateMany({ data: { createdAt: new Date(Date.now() - 3_600_000) } });
    expect(await inGuild()).toContain("https://discord.com/channels/1/55/77");
    await db.waitingMessage.deleteMany();
    await db.dailyParticipation.deleteMany();
    await db.dailyQuestion.deleteMany();
  });

  it("does not ask a beginner for an answer they have already given", async () => {
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "6");
    const userId = await seed(2, {});
    const user = (await db.user.findUnique({ where: { discordId: userId } }))!;
    const question = await db.dailyQuestion.create({
      data: { question: "Hansı editoru işlədirsən?", date: new Date(`${TODAY}T00:00:00Z`), messageId: "5", channelId: "6", createdBy: "ai" },
    });
    expect((await open(userId)).text()).toContain("Günün sualına cavab ver.");
    // The week after, it is something else.
    vi.setSystemTime(new Date("2026-07-15T08:00:00Z"));
    await db.dailyQuestion.update({ where: { id: question.id }, data: { date: new Date("2026-07-15T00:00:00Z") } });
    expect((await open(userId)).text()).toContain("İndi nə üzərində işlədiyini");
    vi.setSystemTime(new Date(`${TODAY}T08:00:00Z`));
    await db.dailyQuestion.update({ where: { id: question.id }, data: { date: new Date(`${TODAY}T00:00:00Z`) } });
    await db.dailyParticipation.create({ data: { questionId: question.id, userId: user.id, response: "" } });
    const text = (await open(userId)).text();
    expect(text).not.toContain("Günün sualı");
    expect(text).toContain("İndi nə üzərində işlədiyini");
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "");
    await db.dailyParticipation.deleteMany();
    await db.dailyQuestion.deleteMany();
  });

  it("says who someone is here: whom they helped, how they write, whom they met", async () => {
    const userId = await seed(10, {}, { messages: 5, replies: 3, questionsAnswered: 1 });
    const me = (await db.user.findUnique({ where: { discordId: userId } }))!;
    const partner = await db.user.create({ data: { discordId: fakeId(), username: "" } });
    const pair = (daysAgo: number, done = true) => {
      const at = new Date(Date.now() - daysAgo * 86_400_000);
      return db.coffeePair.create({
        data: { user1Id: partner.id, user2Id: me.id, week: `w${daysAgo}`, completedAt: done ? at : null },
      });
    };
    for (const daysAgo of [3, 10, 40]) await pair(daysAgo);
    await pair(1, false);
    const text = (await open(userId)).text();
    expect(text).toContain("Coffee Roulette görüşü: **2**");
    expect(text).toContain("hər 10 mesajından cavab olanı: təxminən **6**");
    expect(text).toContain("cavab gözləyən suallara verdiyin cavab: **10**");
    expect(text).not.toContain("əlavə kanallar");
  });

  it("asks someone who only reads for a reaction, not for a message", async () => {
    const text = (await open(await seed(0))).text();
    expect(text).toContain("Yazmaq məcburi deyil");
    expect(text).not.toContain("daily:answer");
  });

  it("does not give a step again that it has just let go", async () => {
    const counts = { messages: 3, replies: 2, channelsUsed: 3, questsCompleted: 1 };
    await db.dailyQuestion.create({
      data: { question: "Hansı editoru işlədirsən?", date: new Date(`${TODAY}T00:00:00Z`), messageId: "5", channelId: "6", createdBy: "ai" },
    });
    const userId = await seed(20, {}, counts);
    expect((await open(userId)).text()).toContain("Günün sualına bir cümlə ilə");
    vi.setSystemTime(new Date("2026-07-16T08:00:00Z"));
    const [once, twice] = [await open(userId), await open(userId)];
    expect(once.text()).toContain("Keçən dəfəki addım");
    expect(twice.text()).toBe(once.text());
    await db.dailyQuestion.deleteMany();
  });

  it("has another idea each week for someone who does everything", async () => {
    const all = { messages: 3, replies: 2, newcomerReplies: 1, dailyAnswers: 1, channelsUsed: 3, questsCompleted: 1, questionsAnswered: 1 };
    const userId = await seed(0, {});
    const me = (await db.user.findUnique({ where: { discordId: userId } }))!;
    await db.dailyActivity.createMany({ data: rows(60, all, -40).map((r) => ({ ...r, userId: me.id })) });
    const steps = new Set<string>();
    for (let week = 0; week < 6; week++) {
      vi.setSystemTime(new Date(`${addDays("2026-07-08", 7 * week)}T08:00:00Z`));
      const fields = (await open(userId)).last().embeds[0].fields!;
      steps.add(fields.find((field) => field.name.includes("Bir kiçik addım"))!.value);
    }
    expect(steps.size).toBe(6);
    const backToQuestion = [...steps].filter((step) => step.includes("Alındımı"));
    expect(backToQuestion).toHaveLength(1);
    // There is nothing to go back to for someone who has not answered any.
    await db.dailyActivity.updateMany({ data: { questionsAnswered: 0 } });
    for (let week = 0; week < 6; week++) {
      vi.setSystemTime(new Date(`${addDays("2026-07-08", 7 * week)}T08:00:00Z`));
      expect((await open(userId)).text()).not.toContain("Alındımı");
    }
  });

  it("remembers its step for next time, and forgets it with the consent", async () => {
    const userId = await seed(10, {}, { messages: 1 });
    await open(userId);
    const stored = async () => (await db.user.findUnique({ where: { discordId: userId } }))!.insightsStep;
    const first = await stored();
    expect(first).toMatch(/^\w+::2026-07-08:0$/);
    await open(userId);
    expect(await stored()).toBe(first);
    vi.setSystemTime(new Date("2026-07-16T08:00:00Z"));
    const later = await open(userId);
    expect(later.text()).toContain("Keçən dəfəki addım");
    expect(later.text()).toContain("uyğun olmaya bilər");
    const second = await stored();
    expect(second).not.toBe(first);
    // The comment by AI does not show the step, so it must not replace it.
    vi.setSystemTime(new Date("2026-07-23T08:00:00Z"));
    await click("reflect", userId);
    expect(await stored()).toBe(second);
    await click("withdraw", userId);
    expect(await stored()).toBeNull();
  });

  it("shows nothing before consent and never stores it unasked", async () => {
    const userId = await seed(10, { insightsConsentAt: null });
    const first = await open(userId);
    expect(first.last().ephemeral).toBe(true);
    expect(first.text()).toContain("insights:consent");
    expect(first.text()).not.toContain("aktiv gün:");
    expect(await consentAt(userId)).toBeNull();

    const report = await click("consent", userId);
    expect(report.text()).toContain("aktiv gün: **10**/10");
    // Zeros are left out.
    expect(report.text()).not.toContain("**0**");
    expect(await consentAt(userId)).not.toBeNull();
  });

  it("works for someone the bot has never seen", async () => {
    const userId = fakeId();
    expect((await open(userId)).text()).toContain("insights:consent");
    const thin = await click("consent", userId);
    expect(thin.last().embeds[0].title).toContain("məlumat azdır");
    expect(thin.text()).not.toContain("insights:reflect");
  });

  it("withdraws consent, and old buttons then show the consent screen", async () => {
    const userId = await seed(10);
    await click("withdraw", userId);
    expect(await consentAt(userId)).toBeNull();
    const stale = await click("reflect", userId);
    expect(stale.text()).toContain("insights:consent");
    expect(ai).not.toHaveBeenCalled();
  });

  it("does not record consent for members who opted out", async () => {
    const userId = await seed(10, { trackingOptOut: true, insightsConsentAt: null });
    const reply = await click("consent", userId);
    expect(reply.text()).toContain("/mydata resume");
    expect(await consentAt(userId)).toBeNull();
  });

  it("suggests a break only to members who are here almost every day", async () => {
    expect((await open(await seed(27))).text()).toContain("həftədə bir gün bəsdir");
    expect((await open(await seed(20))).text()).not.toContain("Ara vermək olar");
  });

  it.each(["az", "en"])("renders every motivation without gaps (%s)", async (lang) => {
    await setSetting(SETTING_KEYS.language, lang);
    for (const motivationType of [null, "broken", ...MOTIVATION_TYPES]) {
      for (const days of [2, 12]) {
        const reply = await open(await seed(days, { motivationType }));
        expect(reply.text()).not.toMatch(/\{\w+\}|undefined|NaN/);
        expect(/`\/quiz` suallarına|Take `\/quiz`/.test(reply.text())).toBe(!MOTIVATION_TYPES.includes(motivationType as never));
      }
    }
  });
});

describe("AI reflection", () => {
  it("sends only numbers about the member", async () => {
    ai.mockResolvedValue("Cavabların artıb.");
    const userId = await seed(12);
    const reply = await click("reflect", userId);
    expect(reply.sent[0]).toMatchObject({ method: "deferReply", ephemeral: true });
    expect(reply.last().embeds[0].description).toBe("Cavabların artıb.");
    const [prompt] = ai.mock.calls[0];
    expect(prompt).not.toContain(userId);
    expect(prompt).not.toContain("secret-name");
    expect(prompt).toContain("replies to others: 120\n");
    // It would tell a story about a difference that is mostly chance.
    expect(prompt).not.toContain("previous");
  });

  it("falls back to a fixed text when AI is down, once an hour, even on a double click", async () => {
    const userId = await seed(12, {}, { messages: 2, replies: 8, peopleReached: 4 });
    const both = await Promise.all([click("reflect", userId), click("reflect", userId)]);
    expect(ai).toHaveBeenCalledTimes(1);
    const texts = both.map((reply) => reply.text());
    expect(texts.filter((text) => text.includes("AI hazırda cavab vermir"))).toHaveLength(1);
    expect(texts.filter((text) => text.includes("60 dəqiqə"))).toHaveLength(1);
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await click("reflect", userId);
    expect(ai).toHaveBeenCalledTimes(2);
  });

  it("cuts an overlong answer to fit", async () => {
    ai.mockResolvedValue("a".repeat(9000));
    const reply = await click("reflect", await seed(12));
    expect(reply.last().embeds[0].description).toHaveLength(900);
  });
});
