import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { healthCommand, healthEmbeds } from "../src/commands/health.js";
import { runHealthReport } from "../src/cron/healthReport.js";
import { buildHealth, heatStrip, lifecycleStage, recommend } from "../src/domain/health.js";
import type { ActiveDay, HealthInput, HealthMember, HealthReport } from "../src/domain/health.js";
import { emptyCounts } from "../src/domain/metrics.js";
import { db } from "../src/services/database.js";
import { computeCommunityHealth, loadCommunityHealth } from "../src/services/health.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { addDays, dayKeyToDate } from "../src/utils/time.js";
import { fakeChannel, fakeInteraction, serialise } from "./helpers/discord.js";

const TODAY = "2026-07-06"; // Monday
const ago = (days: number) => addDays(TODAY, -days);

const member = (id: string, extra: Partial<HealthMember> = {}): HealthMember => ({
  id, joinedDay: null, lastActiveDay: ago(1), hasWritten: true, ...extra,
});
const active = (userId: string, daysAgo: number, extra: Partial<ActiveDay> = {}): ActiveDay => ({
  userId, day: ago(daysAgo), messages: 1, thanksGiven: 0, dailyAnswers: 0, ...extra,
});
const ids = (count: number, prefix = "m") => Array.from({ length: count }, (_, i) => `${prefix}${i}`);

const build = (input: Partial<HealthInput>) =>
  buildHealth({
    today: TODAY, dataStart: ago(60), members: [], activity: [], firstReplies: [], hours: [],
    pulseAverage: "few", ...input,
  });

describe("lifecycle stages", () => {
  const stage = (days: number[], extra: Partial<HealthMember> = {}) =>
    lifecycleStage(member("a", { lastActiveDay: days.length ? ago(Math.min(...days)) : null, ...extra }), days.map(ago), TODAY);
  const span = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

  it("uses the documented boundaries", () => {
    expect(stage(span(1, 12))).toBe("core");
    expect(stage(span(1, 11))).toBe("regular");
    expect(stage(span(1, 4))).toBe("regular");
    expect(stage(span(1, 3))).toBe("occasional");
    expect(stage([28])).toBe("occasional");
    expect(stage([29])).toBe("dormant");
    expect(stage([])).toBeNull();
  });

  it("treats joiners of the last 14 days as new whatever they do", () => {
    expect(stage(span(1, 12), { joinedDay: ago(14) })).toBe("new");
    expect(stage(span(1, 12), { joinedDay: ago(15) })).toBe("core");
    expect(stage([], { joinedDay: ago(3) })).toBe("new");
  });

  it("calls someone cooling after 14 silent days, but not once they return", () => {
    expect(stage([15, 16])).toBe("cooling");
    expect(stage([14, 15, 16])).toBe("occasional");
    expect(stage([15])).toBe("occasional");
    expect(stage([15, 16], { lastActiveDay: TODAY })).toBe("occasional");
    expect(stage([], { lastActiveDay: TODAY })).toBe("occasional");
  });
});

describe("community health figures", () => {
  const group = (count: number, days: number[], extra?: Partial<ActiveDay>) => ({
    members: ids(count).map((id) => member(id)),
    activity: ids(count).flatMap((id) => days.map((day) => active(id, day, extra))),
  });

  it("hides groups smaller than five", () => {
    expect(build(group(4, [1])).weeklyActive).toBe("few");
    expect(build(group(4, [1])).stickiness).toBe("few");
    expect(build(group(5, [1])).weeklyActive).toBe(5);
    expect(build(group(4, [1])).lifecycle.occasional).toBe("few");
    expect(build({}).lifecycle.dormant).toBe("few");
  });

  it("uses the last seven complete days and leaves today out", () => {
    expect(build(group(6, [0])).weeklyActive).toBe("few");
    expect(build(group(6, [7])).weeklyActive).toBe(6);
    expect(build(group(6, [8])).weeklyActive).toBe("few");
    expect(build(group(6, [1, 2, 3, 4, 5, 6, 7])).stickiness).toBe(1);
    expect(build(group(6, [3])).stickiness).toBeCloseTo(1 / 7);
  });

  it("compares weeks only with 14 days of history and enough people", () => {
    const members = ids(10).map((id) => member(id));
    const activity = [...ids(6).map((id) => active(id, 2)), ...ids(10).map((id) => active(id, 9))];
    expect(build({ members, activity }).weeklyChange).toBeCloseTo(-0.4);
    expect(build({ members, activity, dataStart: ago(14) }).weeklyChange).toBeCloseTo(-0.4);
    expect(build({ members, activity, dataStart: ago(13) }).weeklyChange).toBe("early");
    expect(build({ members, activity: activity.slice(0, 10) }).weeklyChange).toBe("few");
  });

  it("does not show lifecycle groups or a short week too early", () => {
    const early = build({ ...group(6, [1]), dataStart: ago(6) });
    expect(early).toMatchObject({ historyDays: 6, weeklyActive: 6, stickiness: "early", retention: "early", coolingShare: "early" });
    expect(new Set(Object.values(early.lifecycle))).toEqual(new Set(["early"]));
  });

  it("ignores activity of people who are not in the member list", () => {
    const { activity } = group(8, [1]);
    expect(build({ members: ids(5).map((id) => member(id)), activity }).weeklyActive).toBe(5);
  });

  it("measures activation among recent joiners the bot saw join", () => {
    const joined = (id: string, daysAgo: number, hasWritten: boolean) => member(id, { joinedDay: ago(daysAgo), hasWritten });
    const members = [
      ...ids(3, "w").map((id) => joined(id, 30, true)), ...ids(3, "s").map((id) => joined(id, 1, false)),
      joined("today", 0, false), joined("old", 31, false),
    ];
    expect(build({ members }).activation).toBe(0.5);
    expect(build({ members, dataStart: ago(20) }).activation).toBe("few");
  });

  it("measures retention on days 7 to 14 after joining, once those have passed", () => {
    const members = ids(8).map((id) => member(id, { joinedDay: ago(15) }));
    const returning = [active("m0", 8), active("m1", 1), active("m2", 9), active("m3", 14), active("m4", 15)];
    expect(build({ members, activity: returning }).retention).toBe(2 / 8);
    const tooNew = members.map((m) => ({ ...m, joinedDay: ago(14) }));
    expect(build({ members: tooNew, activity: returning }).retention).toBe("few");
  });

  it("reports the first-reply rate and a median that ignores missing replies", () => {
    const report = build({ firstReplies: [10, 20, 30, 40, 600, null, null, null] });
    expect(report.firstReplyRate).toBe(5 / 8);
    expect(report.firstReplyMinutes).toBe(30);
    expect(build({ firstReplies: [10, 20, 30, 40, 50, 60] }).firstReplyMinutes).toBe(35);
    expect(build({ firstReplies: [1, 2, 3, 4, null] })).toMatchObject({ firstReplyRate: 0.8, firstReplyMinutes: "few" });
  });

  it("never singles out fewer than five people as the most active", () => {
    const people = (count: number) => ({
      members: ids(count).map((id) => member(id)),
      activity: ids(count).map((id, i) => active(id, 2, { messages: i < 5 ? 19 : 1 })),
    });
    expect(build(people(24)).concentration).toBe("few");
    expect(build(people(25))).toMatchObject({ concentrationPeople: 5, concentration: 95 / 115 });
    expect(build(people(80)).concentrationPeople).toBe(8);
  });

  it("averages thanks and daily answers over weekly active members", () => {
    const { members, activity } = group(5, [1, 2], { thanksGiven: 1 });
    activity[0].dailyAnswers = 1;
    activity[1].dailyAnswers = 1;
    expect(build({ members, activity })).toMatchObject({ thanksPerActive: 2, dailyParticipation: 0.2 });
  });

  it("finds the best posting window, also across midnight", () => {
    const hours = [[22, 5], [23, 30], [0, 30], [12, 32]].map(([hour, messages]) => ({ hour, messages }));
    expect(build({ ...group(5, [1]), hours }).bestHour).toBe(22);
    expect(build({ ...group(4, [1]), hours }).hours).toBeNull();
    expect(build({ ...group(5, [1]), hours: [{ hour: 3, messages: 49 }] }).bestHour).toBeNull();
  });

  it("draws one character per hour", () => {
    expect(heatStrip(Array(24).fill(0))).toBe("▁".repeat(24));
    expect(heatStrip([0, 5, 10])).toBe("▁▅█");
  });
});

const healthy: HealthReport = {
  ...build({}), historyDays: 60, weeklyActive: 50, weeklyChange: 0.02, stickiness: 0.4, coolingShare: 0.1,
  activation: 0.6, firstReplyRate: 0.9, firstReplyMinutes: 20, retention: 0.5, concentration: 0.4,
  concentrationPeople: 5, thanksPerActive: 0.5, dailyParticipation: 0.3, pulseAverage: 4,
};
const problems: Partial<HealthReport>[] = [
  { firstReplyRate: 0.79 }, { firstReplyMinutes: 61 }, { activation: 0.39 }, { retention: 0.29 },
  { weeklyChange: -0.15 }, { pulseAverage: 2.9 }, { concentration: 0.6 }, { coolingShare: 0.2 },
  { dailyParticipation: 0.19 }, { stickiness: 0.24 }, { thanksPerActive: 0.29 },
];

describe("recommendations", () => {
  it("stays quiet when nothing crosses a threshold or data is missing", () => {
    expect(recommend(healthy)).toEqual([]);
    expect(recommend(build({}))).toEqual([]);
    expect(recommend({
      ...healthy, firstReplyRate: 0.8, firstReplyMinutes: 60, activation: 0.4, retention: 0.3, weeklyChange: -0.14,
      pulseAverage: 3, concentration: 0.59, coolingShare: 0.19, dailyParticipation: 0.2, stickiness: 0.25, thanksPerActive: 0.3,
    })).toEqual([]);
  });

  it("triggers each rule by its own metric and shows the three earliest leaks", () => {
    const keys = problems.map((problem) => {
      const found = recommend({ ...healthy, ...problem });
      expect(found).toHaveLength(1);
      expect(found[0].value).toBe(Object.values(problem)[0]);
      return found[0].key;
    });
    expect(new Set(keys).size).toBe(problems.length);
    const everything = Object.assign({ ...healthy }, ...problems);
    expect(recommend(everything).map((r) => r.key)).toEqual(keys.slice(0, 3));
  });

  it.each(["az", "en"] as const)("renders every state within Discord's limits (%s)", (lang) => {
    const pulse = {
      id: "p", dimension: "safety" as const, channelId: null, messageId: null, previousAverage: null,
      result: { votes: 9, average: 2.9, distribution: [1, 2, 3, 2, 1] },
    };
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const reports = [
      healthy, build({}), build({ dataStart: ago(3) }), build({ dataStart: ago(20) }),
      { ...healthy, hours, bestHour: 21 },
      ...[0, 3, 6, 8].map((i) => Object.assign({ ...healthy }, ...problems.slice(i, i + 3))),
    ];
    for (const report of reports) {
      for (const lastPulse of [null, pulse, { ...pulse, result: null }]) {
        const text = JSON.stringify(serialise("send", { embeds: healthEmbeds(lang, { report, pulse: lastPulse }) }));
        expect(text).not.toMatch(/\{\w+\}|undefined|NaN/);
      }
    }
    const [figures] = healthEmbeds(lang, { report: reports[4], pulse });
    expect(JSON.stringify(figures.toJSON())).toContain("21:00–00:00");
  });
});

describe("/health", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T05:00:00Z`) });
    await db.user.deleteMany();
    await db.pulse.deleteMany();
    await setSetting(SETTING_KEYS.language, "az");
    await setSetting(SETTING_KEYS.adminReportChannelId, "");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const run = async (admin: boolean) => {
    const interaction = fakeInteraction({ admin });
    await healthCommand.execute(interaction as never);
    return interaction;
  };
  const seed = (name: string, days: number[], counts = {}, data = {}) =>
    db.user.create({
      data: {
        discordId: name, username: name, lastActive: dayKeyToDate(ago(Math.min(...days))),
        activity: { create: days.map((d) => ({ ...emptyCounts(), messages: 2, ...counts, day: ago(d) })) },
        ...data,
      },
    });

  it("is for admins only and always private", async () => {
    const denied = await run(false);
    expect(denied.last()).toMatchObject({ content: "Bu əmr yalnız bot adminləri üçündür.", ephemeral: true });
    expect((await run(true)).sent[0].ephemeral).toBe(true);
  });

  it("explains itself when there is no complete day yet", async () => {
    expect((await run(true)).text()).toContain("Hələ məlumat yoxdur");
    await seed("only-today", [0]);
    expect((await run(true)).text()).toContain("Hələ məlumat yoxdur");
  });

  it("reads totals only, without opted-out, departed or merely thanked members", async () => {
    for (const id of ids(6, "h")) await seed(id, [1, 2, 20]);
    await seed("opted", [1], {}, { trackingOptOut: true });
    await seed("left", [1], {}, { leftAt: new Date() });
    await seed("thanked", [1], { messages: 0, thanksReceived: 3 });
    await db.newcomerWatch.create({
      data: { user: { connect: { discordId: "h0" } }, channelId: "c", messageId: "m", createdAt: new Date(), repliedAt: new Date() },
    });
    await db.hourlyActivity.create({ data: { day: ago(1), hour: 20, messages: 80 } });
    for (const [week, daysAgo] of [["2026-W01", 15], ["2026-W27", 4]] as const) {
      await db.pulse.create({
        data: {
          week, dimension: week === "2026-W01" ? "energy" : "safety", openedAt: dayKeyToDate(ago(daysAgo + 3)), closedAt: dayKeyToDate(ago(daysAgo)),
          responses: { create: [1, 2, 3, 3, 3].map((score, i) => ({ voterKey: `v${i}`, score })) },
        },
      });
      const pulse = (await computeCommunityHealth())?.pulse;
      expect(pulse?.dimension).toBe(daysAgo > 14 ? undefined : "safety");
    }
    const health = await loadCommunityHealth();
    expect(health?.report).toMatchObject({ historyDays: 20, weeklyActive: 6, bestHour: 18, firstReplyRate: "few", pulseAverage: 2.4 });
    const reply = await run(true);
    expect(reply.text()).not.toMatch(/h\d\b|opted|thanked/);
    expect(reply.text()).toContain("20 günlük məlumat var");
  });

  it("posts on schedule only when a report channel is set and there is data", async () => {
    const channel = fakeChannel();
    const client = { channels: { fetch: async () => channel } } as never;
    for (const id of ids(6, "r")) await seed(id, [1]);
    await runHealthReport(client);
    expect(channel.sent).toHaveLength(0);
    await setSetting(SETTING_KEYS.adminReportChannelId, channel.id);
    await runHealthReport(client);
    expect(channel.sent).toHaveLength(1);
    // Not again this week, and not next week without anyone to report on.
    await runHealthReport(client);
    vi.setSystemTime(Date.now() + 7 * 86_400_000);
    await db.user.deleteMany();
    await runHealthReport(client);
    expect(channel.sent).toHaveLength(1);
  });
});
