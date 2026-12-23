import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insightsCommand } from "../src/commands/insights.js";
import { insightsComponents } from "../src/components/insights.js";
import {
  CURVES,
  DIMENSIONS,
  buildInsights,
  busiestWeekday,
  collectSignals,
  saturate,
  scoreSignals,
  trendOf,
} from "../src/domain/insights.js";
import type { ActivityDay, InsightsReport } from "../src/domain/insights.js";
import { emptyCounts } from "../src/domain/metrics.js";
import type { MetricDelta } from "../src/domain/metrics.js";
import { MOTIVATION_TYPES } from "../src/domain/motivation.js";
import type { MotivationType } from "../src/domain/motivation.js";
import { generateText } from "../src/services/ai.js";
import { db } from "../src/services/database.js";
import { reflectionPrompt } from "../src/services/insights.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { addDays } from "../src/utils/time.js";
import { fakeId, fakeInteraction } from "./helpers/discord.js";

vi.mock("../src/services/ai.js", () => ({ generateText: vi.fn(async () => null) }));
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

const build = (input: { rows: ActivityDay[]; quests?: { day: string; questKey: string }[]; firstDay?: string; motivation?: MotivationType }) =>
  buildInsights({ quests: [], firstDay: input.rows.at(-1)?.day ?? null, today: TODAY, motivation: null, ...input });

function ready(report: InsightsReport) {
  if (report.status !== "ready") throw new Error("Report is not ready");
  return report;
}

const EVERYTHING: MetricDelta = {
  messages: 10, replies: 10, peopleReached: 5, channelsUsed: 4, voiceMinutes: 60,
  newcomerReplies: 2, thanksReceived: 3, dailyAnswers: 1,
};

describe("insights scoring", () => {
  it("saturates: half at `half`, never above 100", () => {
    expect(saturate(0, 5)).toBe(0);
    expect(saturate(-3, 5)).toBe(0);
    expect(saturate(5, 5)).toBeCloseTo(0.5);
    expect(saturate(10, 5)).toBeCloseTo(0.75);
    expect(saturate(1e6, 5)).toBeLessThanOrEqual(1);
  });

  it("has weights that add up to 1 in every dimension", () => {
    for (const dimension of DIMENSIONS) {
      expect(CURVES[dimension].reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(1);
    }
  });

  it("scores 0 for nothing and at most 100 for everything", () => {
    expect(Object.values(scoreSignals(collectSignals([], [])))).toEqual([0, 0, 0, 0]);
    const scores = scoreSignals(collectSignals(rows(28, { ...EVERYTHING, replies: 9999 }), []));
    for (const score of Object.values(scores)) expect(score).toBeLessThanOrEqual(100);
  });

  it("does not take one channel used daily for variety", () => {
    expect(collectSignals(rows(20, { messages: 1, channelsUsed: 1 }), []).extraChannels).toBe(0);
    expect(collectSignals([row(0, { channelsUsed: 3 }), row(1, { channelsUsed: 0 })], []).extraChannels).toBe(2);
  });

  it("measures the longest run and ignores days of only being thanked", () => {
    const days = [row(1), row(2), row(3), row(5), row(6), row(4, { thanksReceived: 1 })];
    expect(collectSignals(days, [])).toMatchObject({ activeDays: 5, longestRun: 3, thanksReceived: 1 });
  });

  it("calls small changes the same", () => {
    expect([4, 5, -4, -5, 0].map(trendOf)).toEqual(["same", "up", "same", "down", "same"]);
  });
});

describe("insights report", () => {
  it("needs five active days", () => {
    expect(build({ rows: [] })).toEqual({ status: "thin", activeDays: 0 });
    expect(build({ rows: rows(4) })).toEqual({ status: "thin", activeDays: 4 });
    expect(build({ rows: rows(5) }).status).toBe("ready");
  });

  it("counts today and 27 days before it, and nothing older", () => {
    expect(ready(build({ rows: rows(60) })).signals.activeDays).toBe(28);
    expect(build({ rows: rows(10, undefined, 28) }).status).toBe("thin");
  });

  it("compares only with a previous window that was fully recorded", () => {
    const active = [...rows(10), ...rows(10, undefined, 28)];
    const firstDay = (daysAgo: number) => addDays(TODAY, -daysAgo);
    expect(ready(build({ rows: active, firstDay: firstDay(49) })).changes).not.toBeNull();
    expect(ready(build({ rows: active, firstDay: firstDay(48) })).changes).toBeNull();
    expect(ready(build({ rows: [...rows(10), ...rows(4, undefined, 28)], firstDay: firstDay(90) })).changes).toBeNull();
  });

  it("reports changes against the member's own previous window", () => {
    const report = ready(
      build({ rows: [...rows(10, { replies: 5 }), ...rows(10, { replies: 1 }, 28)], firstDay: "2026-01-01" }),
    );
    expect(report.changes?.connection).toBeGreaterThan(0);
    expect(report.changes?.consistency).toBe(0);
  });

  it("does not advise what the member already does", () => {
    // Contribution is lowest, but answering newcomers is this member's habit.
    const greeter = { messages: 2, replies: 1, newcomerReplies: 1, peopleReached: 2, channelsUsed: 3, voiceMinutes: 10 };
    const plain = ready(build({ rows: rows(20, greeter) }));
    expect(plain.focus).toBe("contribution"); // to answer the daily question
    // The helper's advice, to answer newcomers, is already this member's habit, as is all the rest.
    expect(ready(build({ rows: rows(20, greeter), motivation: "helper" })).focus).toBeNull();
    expect(ready(build({ rows: rows(20, { ...greeter, channelsUsed: 1 }), motivation: "helper" })).focus).toBe("curiosity");
  });

  it("suggests the lowest dimension, or nothing when all are high", () => {
    expect(ready(build({ rows: rows(12, { messages: 3, replies: 6, peopleReached: 4 }) })).focus).toBe("curiosity");
    const kinds = Array.from({ length: 12 }, (_, i) => ({ day: TODAY, questKey: `q${i}` }));
    const full = ready(build({ rows: rows(27, EVERYTHING), quests: kinds }));
    expect(full.focus).toBeNull();
    expect(full.veryActive).toBe(true);
    expect(ready(build({ rows: rows(25, EVERYTHING) })).veryActive).toBe(false);
    expect(ready(build({ rows: rows(26, EVERYTHING) })).veryActive).toBe(true);
  });

  it("names a weekday only when one clearly leads", () => {
    const fridays = rows(28).map((r) => (r.day === "2026-07-03" || r.day === "2026-06-26" ? { ...r, messages: 9 } : r));
    expect(busiestWeekday(fridays)).toBe(4);
    expect(busiestWeekday(rows(28))).toBeNull();
    expect(busiestWeekday(rows(9, { messages: 5 }))).toBeNull();
    expect(busiestWeekday(rows(28, { voiceMinutes: 5 }))).toBeNull();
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
  it("shows nothing before consent and never stores it unasked", async () => {
    const userId = await seed(10, { insightsConsentAt: null });
    const first = await open(userId);
    expect(first.last().ephemeral).toBe(true);
    expect(first.text()).toContain("insights:consent");
    expect(first.text()).not.toContain("█");
    expect(await consentAt(userId)).toBeNull();

    const report = await click("consent", userId);
    expect(report.last().embeds[0].fields?.length).toBeGreaterThanOrEqual(5);
    expect(await consentAt(userId)).not.toBeNull();
  });

  it("works for someone the bot has never seen", async () => {
    const userId = fakeId();
    expect((await open(userId)).text()).toContain("insights:consent");
    const thin = await click("consent", userId);
    expect(thin.last().embeds[0].title).toContain("məlumat azdır");
    expect(thin.text()).not.toContain("█");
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
        expect(reply.text().includes("/quiz")).toBe(!MOTIVATION_TYPES.includes(motivationType as never));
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
    expect(prompt).toMatch(/connection: \d+/);
  });

  it("includes changes only when there are any", () => {
    const scores = { connection: 40, contribution: 30, consistency: 60, curiosity: 10 };
    expect(reflectionPrompt(scores, null)).toContain("connection: 40\n");
    expect(reflectionPrompt(scores, { ...scores, connection: -7 })).toContain("connection: 40, change -7");
  });

  it("falls back to a fixed text when AI is down, once an hour, even on a double click", async () => {
    const userId = await seed(12, {}, { messages: 2, replies: 8, peopleReached: 4 });
    const both = await Promise.all([click("reflect", userId), click("reflect", userId)]);
    expect(ai).toHaveBeenCalledTimes(1);
    const texts = both.map((reply) => reply.text());
    expect(texts.filter((text) => text.includes("ən aşağısı"))).toHaveLength(1);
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
