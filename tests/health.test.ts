import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { healthCommand, healthEmbeds } from "../src/commands/health.js";
import type { HealthView } from "../src/commands/health.js";
import { runHealthReport } from "../src/cron/healthReport.js";
import {
  betterDailyHour, buildHealth, heatStrip, improvable, lifecycleStage, planWeek, recommend, strengths, weekDrops } from "../src/domain/health.js";
import type { ActiveDay, GivenStep, HealthInput, HealthMember, HealthReport, RuleKey } from "../src/domain/health.js";
import { emptyCounts } from "../src/domain/metrics.js";
import { db } from "../src/services/database.js";
import { loadCommunityHealth } from "../src/services/health.js";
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
    pulse: null, ...input,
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
    expect(build(group(4, [1])).thanksPerActive).toBe("few");
    expect(build(group(5, [1])).weeklyActive).toBe(5);
    expect(build(group(4, [1])).lifecycle.occasional).toBe("few");
    expect(build({}).lifecycle.dormant).toBe("few");
  });

  it("leaves today out and averages habits over four weeks", () => {
    expect(build(group(6, [0])).weeklyActive).toBe("few");
    expect(build(group(6, [7])).weeklyActive).toBe(6);
    expect(build(group(6, [8])).weeklyActive).toBe("few");
    expect(build(group(6, [1, 2, 3, 4, 5, 6, 7])).stickiness).toBe(1);
    expect(build(group(6, [3])).stickiness).toBeCloseTo(1 / 7);
    expect(build(group(6, [3, 10, 11, 12])).stickiness).toBeCloseTo(2 / 7);
    expect(build(group(6, [3, 29])).stickiness).toBeCloseTo(1 / 7);
  });

  it("takes the usual week from three or four earlier ones", () => {
    const members = ids(16).map((id) => member(id));
    // 6 people this week; 10, 12, 14 and 16 in the weeks before.
    const activity = [6, 10, 12, 14, 16].flatMap((count, week) => ids(count).map((id) => active(id, 2 + week * 7)));
    expect(build({ members, activity })).toMatchObject({ weeklyActive: 6, usualActive: 13 });
    expect(build({ members, activity, dataStart: ago(28) }).usualActive).toBe(12);
    expect(build({ members, activity, dataStart: ago(27) }).usualActive).toBe("early");
    // A week without any row means that the bot was offline, not that nobody came.
    const outage = activity.filter(({ day }) => day !== ago(9));
    expect(build({ members, activity: outage }).usualActive).toBe(14);
    expect(build({ members: members.slice(0, 4), activity }).usualActive).toBe("few");
  });

  it("does not show lifecycle groups or a short week too early", () => {
    const early = build({ ...group(6, [1]), dataStart: ago(6) });
    expect(early).toMatchObject({ historyDays: 6, weeklyActive: 6, usualActive: "early", stickiness: "early", retention: "early", coolingShare: "early" });
    expect(new Set(Object.values(early.lifecycle))).toEqual(new Set(["early"]));
  });

  it("ignores activity of people who are not in the member list", () => {
    const { activity } = group(8, [1]);
    expect(build({ members: ids(5).map((id) => member(id)), activity }).weeklyActive).toBe(5);
  });

  it("measures activation among recent joiners the bot saw join", () => {
    const joined = (id: string, daysAgo: number, hasWritten: boolean) => member(id, { joinedDay: ago(daysAgo), hasWritten });
    const members = [
      ...ids(5, "w").map((id) => joined(id, 30, true)), ...ids(5, "s").map((id) => joined(id, 1, false)),
      joined("today", 0, false), joined("old", 31, false),
    ];
    expect(build({ members }).activation).toBe(0.5);
    expect(build({ members, dataStart: ago(20) }).activation).toBe("few");
  });

  it("measures retention on days 7 to 14 after joining, once those have passed", () => {
    const members = ids(12).map((id) => member(id, { joinedDay: ago(15) }));
    const returning = [
      ...ids(5).map((id) => active(id, 8)), active("m5", 1), active("m6", 9), active("m7", 14), active("m8", 15),
    ];
    expect(build({ members, activity: returning }).retention).toBe(6 / 12);
    const tooNew = members.map((m) => ({ ...m, joinedDay: ago(14) }));
    expect(build({ members: tooNew, activity: returning }).retention).toBe("few");
  });

  it("reports the first-reply rate and a median that ignores missing replies", () => {
    const report = build({ firstReplies: [10, 20, 30, 40, 600, null, null, null, null, null] });
    expect(report.firstReplyRate).toBe(5 / 10);
    expect(report.firstReplyMinutes).toBe(30);
    expect(build({ firstReplies: [10, 20, 30, 40, 50, 60] }).firstReplyMinutes).toBe(35);
    expect(build({ firstReplies: [1, 2, 3, 4, null] })).toMatchObject({ firstReplyRate: "few", firstReplyMinutes: "few" });
  });

  it("gives only a limit when one side of a share is under five people", () => {
    const rate = (answered: number, group: number) =>
      build({ firstReplies: Array.from({ length: group }, (_, i) => (i < answered ? 5 : null)) }).firstReplyRate;
    for (const group of [10, 13, 30]) {
      const seen = Array.from({ length: group + 1 }, (_, answered) => JSON.stringify(rate(answered, group)));
      // 0 to 4 people look the same, and so does everyone but 0 to 4.
      expect(new Set(seen.slice(0, 5)).size).toBe(1);
      expect(new Set(seen.slice(-5)).size).toBe(1);
      expect(rate(4, group)).toEqual({ atMost: 4 / group });
      expect(rate(group - 4, group)).toEqual({ atLeast: 1 - 4 / group });
      expect(rate(5, group)).toBe(5 / group);
    }
    // With fewer than ten people even the side that is hidden would tell something.
    for (let answered = 0; answered <= 9; answered++) expect(rate(answered, 9)).toBe("few");
  });

  it("never singles out fewer than five people as the most active", () => {
    const people = (count: number) => ({
      members: ids(count).map((id) => member(id)),
      activity: ids(count).map((id, i) => active(id, 2, { messages: i < 5 ? 19 : 1 })),
    });
    expect(build(people(39)).concentration).toBe("few");
    expect(build(people(40))).toMatchObject({ concentrationPeople: 5, concentration: 95 / 130 });
    expect(build(people(80)).concentrationPeople).toBe(8);
  });

  it("averages thanks per week and counts who answered a daily question", () => {
    const { members, activity } = group(12, [1, 2, 9], { thanksGiven: 1 });
    // 12 members active in two of the four weeks, three thank-yous each.
    expect(build({ members, activity }).thanksPerActive).toBe(36 / 24);
    const answered = (people: number) =>
      build({ members, activity: activity.map((row) => ({ ...row, dailyAnswers: Number(row.userId.slice(1)) < people ? 1 : 0 })) });
    expect(answered(6).dailyParticipation).toBe(0.5);
    expect(answered(1).dailyParticipation).toEqual(answered(4).dailyParticipation);
  });

  it("counts this week's answers and thanks next to the week before", () => {
    const { members, activity } = group(6, [2, 9], { dailyAnswers: 1, thanksGiven: 2 });
    const rows = activity.filter(({ day, userId }) => day !== ago(2) || userId !== "m0");
    const { weekly } = build({ members, activity: rows });
    expect(weekly.dailyAnswers!.before).toBe(6);
    expect(weekly.thanksGiven!.before).toBe(12);
    expect(weekly.thanksGiven!.now).toBe(2 * weekly.dailyAnswers!.now);
    expect(build({ members, activity, dataStart: ago(13) }).weekly.dailyAnswers).toEqual({ now: 6, before: null });
    expect(build({ members, activity, dataStart: ago(6) }).weekly.dailyAnswers).toBeNull();
    expect(build(group(4, [2], { dailyAnswers: 1 })).weekly.dailyAnswers).toBeNull();
    // Few answers after a normal week: nothing is called fine.
    const quiet = build({ members, activity: activity.map((row) => ({ ...row, dailyAnswers: row.day === ago(2) && row.userId !== activity[0].userId ? 0 : row.dailyAnswers })) });
    expect(weekDrops(quiet)).toEqual([{ key: "dailyAnswers", now: 1, before: 6 }]);
    expect(strengths(quiet)).toEqual([]);
    expect(weekDrops(build({ members, activity }))).toEqual([]);
    // One person's week before must not show either.
    const alone = activity.filter(({ day, userId }) => day !== ago(9) || userId === activity[0].userId);
    expect(build({ members, activity: alone }).weekly.thanksGiven).toEqual({ now: 12, before: null });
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
  ...build({}), historyDays: 60, weeklyActive: 50, usualActive: 49, stickiness: 0.3, coolingShare: 0.15,
  activation: 0.4, firstReplyRate: 0.8, firstReplyMinutes: 60, retention: 0.4, concentration: 0.7,
  concentrationPeople: 5, thanksPerActive: 0.4, dailyParticipation: 0.3, pulse: { dimension: "energy", average: 3.5, votes: 10 },
};
/** Nothing left to improve. */
const excellent: HealthReport = {
  ...healthy, stickiness: 0.4, coolingShare: 0.05, activation: 0.8, firstReplyRate: 0.9, firstReplyMinutes: 12, retention: 0.6,
  concentration: 0.4, thanksPerActive: 0.6, dailyParticipation: 0.5, pulse: { dimension: "energy", average: 4.2, votes: 10 },
};
const pulse = (average: number, votes: number, dimension = "safety") => ({ pulse: { dimension, average, votes } });
/** One figure just over its threshold, per rule, most important first. */
const problems: [RuleKey, Partial<HealthReport>, just: Partial<HealthReport>][] = [
  ["weekly_drop", { weeklyActive: 34 }, { weeklyActive: 35 }],
  ["first_reply_rate", { firstReplyRate: 0.75 }, { firstReplyRate: 0.76 }],
  ["first_reply_time", { firstReplyMinutes: 120 }, { firstReplyMinutes: 119 }],
  ["activation", { activation: 0.2 }, { activation: 0.21 }],
  ["retention", { retention: 0.25 }, { retention: 0.26 }],
  ["pulse_low", pulse(2.5, 10), pulse(2.6, 10)],
  ["concentration", { concentration: 0.85 }, { concentration: 0.84 }],
  ["cooling", { coolingShare: 0.25 }, { coolingShare: 0.24 }],
  ["daily_question", { dailyParticipation: { atMost: 0.17 } }, { dailyParticipation: { atMost: 0.18 } }],
  ["stickiness", { stickiness: 0.22 }, { stickiness: 0.23 }],
  ["helping", { thanksPerActive: 0.15 }, { thanksPerActive: 0.16 }],
];
const problem = (...keys: RuleKey[]): HealthReport =>
  Object.assign({ ...healthy }, ...problems.filter(([key]) => keys.includes(key)).map(([, change]) => change));
const keysOf = (report: HealthReport) => recommend(report).map(({ key }) => key);

describe("what needs attention", () => {
  it("stays quiet when nothing crosses a threshold or data is missing", () => {
    expect(recommend(healthy)).toEqual([]);
    expect(recommend(build({}))).toEqual([]);
  });

  it("finds each problem by its own figure, most important first", () => {
    for (const [key, change, almost] of problems) {
      expect(keysOf({ ...healthy, ...change })).toEqual([key]);
      expect(keysOf({ ...healthy, ...almost })).toEqual([]);
    }
    const all = problems.map(([key]) => key);
    expect(keysOf(problem(...all))).toEqual(all);
  });

  it("calls it a drop only when it is large in people and as a share", () => {
    const drop = (usualActive: number, weeklyActive: number | "few") => keysOf({ ...healthy, usualActive, weeklyActive });
    expect(drop(14, 10)).toEqual([]); // four people, but 29%
    expect(drop(14, 9)).toEqual(["weekly_drop"]);
    expect(drop(9, 6)).toEqual([]); // a third, but three people
    expect(drop(40, 30)).toEqual([]);
    expect(drop(40, 28)).toEqual(["weekly_drop"]);
    // A hidden count is at most four people.
    expect(drop(9, "few")).toEqual(["weekly_drop"]);
    expect(drop(8, "few")).toEqual([]);
    expect(keysOf({ ...healthy, usualActive: "early", weeklyActive: "few" })).toEqual([]);
  });

  it("needs a lower average when few people voted", () => {
    expect(keysOf({ ...healthy, ...pulse(2.4, 5) })).toEqual([]);
    expect(keysOf({ ...healthy, ...pulse(2.4, 30) })).toEqual(["pulse_low"]);
  });

  it("names what is going well", () => {
    expect(strengths(healthy).map(({ key }) => key)).toEqual(["weekly_drop"]);
    expect(strengths({ ...healthy, weeklyActive: 45, firstReplyRate: { atLeast: 0.86 }, firstReplyMinutes: 20 }).map(({ key }) => key))
      .toEqual(["first_reply_rate", "first_reply_time"]);
    expect(strengths(build({}))).toEqual([]);
    // "All but a few" of eleven may hide four who never wrote.
    expect(strengths({ ...healthy, activation: { atLeast: 7 / 11 } }).map(({ key }) => key)).not.toContain("activation");
    expect(strengths({ ...healthy, activation: { atLeast: 16 / 20 } }).map(({ key }) => key)).toContain("activation");
  });
});

describe("the step for the week", () => {
  /** Posts the weekly report on the given Mondays and returns the plans. */
  const mondays = (...weeks: [week: number, report: HealthReport][]) => {
    let given: GivenStep[] = [];
    return weeks.map(([week, report]) => {
      const plan = planWeek(report, given, addDays(TODAY, week * 7));
      given = plan.given;
      return plan;
    });
  };
  const steps = (plans: ReturnType<typeof mondays>) => plans.map(({ step }) => step && `${step.key} ${step.week}`);

  it("shows one step and keeps the rest for later", () => {
    const [plan] = mondays([0, problem("activation", "retention", "cooling", "helping")]);
    expect(plan.step).toEqual({ key: "activation", value: 0.2, week: 1, isOptional: false });
    expect(plan.later).toEqual(["retention", "cooling"]);
    expect(plan.followUps).toEqual([]);
    expect(mondays([0, excellent])[0]).toEqual({ step: null, later: [], followUps: [], given: [] });
  });

  it("suggests where there is most room when nothing needs fixing, and a real problem takes over", () => {
    const report = { ...healthy, activation: 0.22, stickiness: 0.27 };
    const plans = mondays([0, report], [1, report], [2, { ...report, ...problem("cooling") }], [4, report]);
    expect(steps(plans)).toEqual(["activation 1", "activation 2", "cooling 1", "cooling 3"]);
    expect(plans.map(({ step }) => step?.isOptional)).toEqual([true, true, false, true]);
    expect(plans[0].later).toEqual([]);
    // It never needed attention, so it cannot stop needing it.
    expect(plans[1].followUps).toMatchObject([{ key: "activation", settled: false }]);
    // The number of active members is no goal of its own.
    expect(improvable({ ...excellent, weeklyActive: 40 })).toEqual([]);
  });

  it("puts people who wait before anything that is merely worth improving", () => {
    const fair = { ...excellent, stickiness: 0.3 };
    expect(planWeek(fair, [], TODAY).step).toMatchObject({ key: "stickiness", isOptional: true });
    expect(planWeek(fair, [], TODAY, true)).toMatchObject({ step: null, later: ["stickiness"], given: [] });
    expect(planWeek(problem("cooling"), [], TODAY, true).step?.key).toBe("cooling");
    // Monday's step is not called off on Wednesday, but the next report is about the people.
    const monday = (daysAgo: number): GivenStep[] => [{ key: "stickiness", value: 0.3, day: ago(daysAgo), isOptional: true }];
    expect(planWeek(fair, monday(2), TODAY, true)).toMatchObject({ step: { key: "stickiness" }, later: [] });
    expect(planWeek(fair, monday(7), TODAY, true).step).toBeNull();
  });

  it("does not go back and forth when a figure hovers at its threshold", () => {
    const plans = mondays(...[0.215, 0.225, 0.218, 0.226].map((stickiness, week) => [week, { ...excellent, stickiness }] as [number, HealthReport]));
    expect(steps(plans)).toEqual(["stickiness 1", "stickiness 2", "stickiness 3", "stickiness 4"]);
    expect(plans[1].followUps).toMatchObject([{ settled: false }]);
  });

  it("does not take a perfect result, or the poll's changing topics, for room to improve", () => {
    const few = { ...excellent, firstReplyRate: { atLeast: 0.6 }, ...pulse(3.2, 10) };
    expect(improvable(few)).toEqual([]);
    expect(improvable({ ...excellent, dailyParticipation: { atMost: 0.33 } }).map(({ key }) => key)).toEqual(["daily_question"]);
  });

  it("proposes another hour for the daily question only when it differs clearly", () => {
    const hours = { min: 8, max: 20 };
    const better = (bestHour: number | null, current = 10) => betterDailyHour({ bestHour }, current, hours);
    expect([null, 9, 12, 13, 22, 1, 6].map((hour) => better(hour))).toEqual([null, null, null, 13, 20, 20, null]);
    expect(better(21, 18)).toBeNull();
  });

  it("stays for four weeks, then gives the next one its turn", () => {
    const report = problem("activation", "cooling");
    expect(steps(mondays(...[0, 1, 2, 3, 4, 5, 8].map((week) => [week, report] as [number, HealthReport]))))
      .toEqual(["activation 1", "activation 2", "activation 3", "activation 4", "cooling 1", "cooling 2", "activation 1"]);
    // An only problem starts over, with a new value to compare with.
    const alone = mondays([0, problem("cooling")], [4, { ...healthy, coolingShare: 0.4 }]);
    expect(steps(alone)).toEqual(["cooling 1", "cooling 1"]);
    expect(alone[1].given).toEqual([{ key: "cooling", value: 0.4, day: addDays(TODAY, 28) }]);
  });

  it("keeps the step when an earlier leak appears, but lets a sudden drop interrupt it", () => {
    const plans = mondays(
      [0, problem("cooling")], [1, problem("activation", "cooling")], [2, problem("weekly_drop", "cooling")], [3, problem("cooling")],
    );
    expect(steps(plans)).toEqual(["cooling 1", "cooling 2", "weekly_drop 1", "cooling 4"]);
    // The first value is still the one to compare with.
    expect(plans[3].given.at(-1)).toEqual({ key: "cooling", value: 0.25, day: TODAY });
  });

  it("moves on when a step no longer applies and compares it once, after four weeks", () => {
    const fixed = { ...problem("cooling"), activation: 0.55 };
    const plans = mondays([0, problem("activation", "cooling")], [1, fixed], [2, fixed], [4, fixed], [5, fixed]);
    expect(steps(plans)).toEqual(["activation 1", "cooling 1", "cooling 2", "cooling 4", "cooling 1"]);
    expect(plans[1].followUps).toMatchObject([{ key: "activation", reading: "early", settled: true, compareFrom: addDays(TODAY, 28) }]);
    expect(plans[2].followUps).toMatchObject([{ key: "cooling", reading: "early", settled: false }]);
    expect(plans[3].followUps).toMatchObject([{ key: "activation", weeks: 4, then: 0.2, now: 0.55, reading: "better" }, { key: "cooling" }]);
    expect(plans[4].followUps.map(({ key }) => key)).toEqual(["cooling"]);
  });

  const followUp = (key: RuleKey, then: GivenStep["value"], weeks: number, report: Partial<HealthReport>, question?: string) =>
    planWeek({ ...healthy, ...report }, [{ key, value: then, day: ago(weeks * 7), question }], TODAY).followUps[0];

  it("reads the change honestly", () => {
    const active = (then: number, now: number, days = 7) =>
      planWeek({ ...healthy, usualActive: 14, weeklyActive: now }, [{ key: "weekly_drop", value: then, day: ago(days) }], TODAY).followUps[0].reading;
    expect(active(8, 13)).toBe("better");
    expect(active(8, 12)).toBe("same");
    expect(active(10, 5)).toBe("worse");
    // In a larger community more people come and go by chance.
    expect(active(40, 31)).toBe("same");
    // The two weeks still share days.
    expect(active(8, 14, 6)).toBe("early");
    expect(followUp("activation", 0.2, 3, { activation: 0.9 }).reading).toBe("early");
    expect(followUp("activation", 0.2, 4, { activation: 0.45 }).reading).toBe("better");
    expect(followUp("activation", 0.2, 4, { activation: 0.4 }).reading).toBe("same");
    // For these, less is better.
    expect(followUp("first_reply_time", 200, 4, { firstReplyMinutes: 40 }).reading).toBe("better");
    expect(followUp("concentration", 0.7, 4, { concentration: 0.85 }).reading).toBe("worse");
  });

  it("claims no change that a hidden group would make uncertain", () => {
    expect(followUp("activation", { atMost: 0.2 }, 4, { activation: 0.45 }).reading).toBe("better");
    expect(followUp("activation", { atMost: 0.2 }, 4, { activation: 0.4 }).reading).toBe("unclear");
    expect(followUp("activation", 0.3, 4, { activation: { atMost: 0.2 } }).reading).toBe("unclear");
    expect(followUp("activation", 0.3, 4, { activation: "few" })).toMatchObject({ now: "few", reading: "unclear", settled: false });
    expect(planWeek({ ...healthy, weeklyActive: "few", usualActive: 6 }, [{ key: "weekly_drop", value: 9, day: ago(7) }], TODAY).followUps[0])
      .toMatchObject({ now: { atMost: 4 }, reading: "worse" });
  });

  it("compares poll answers only when the same question returns", () => {
    expect(mondays([0, problem("pulse_low")])[0].given).toMatchObject([{ key: "pulse_low", question: "safety" }]);
    expect(followUp("pulse_low", 2.2, 1, pulse(4, 10, "belonging"), "safety")).toMatchObject({ reading: "early", settled: false });
    expect(followUp("pulse_low", 2.2, 6, pulse(4, 10, "safety"), "safety")).toMatchObject({ reading: "better", settled: true });
    expect(followUp("pulse_low", 2.2, 6, pulse(4, 10, "energy"), "safety").reading).toBe("other_question");
    expect(followUp("pulse_low", 2.2, 6, { pulse: null }, "safety").reading).toBe("unclear");
  });

  it("copes with missed weeks and forgets steps after eight", () => {
    const missed = (weeks: number) => planWeek(problem("cooling"), [{ key: "cooling", value: 0.6, day: ago(weeks * 7) }], TODAY);
    expect(missed(3)).toMatchObject({ step: { week: 4 }, followUps: [{ weeks: 3, reading: "early" }] });
    expect(missed(6)).toMatchObject({ step: { week: 1 }, followUps: [{ weeks: 6, reading: "better" }] });
    expect(missed(9)).toMatchObject({ step: { week: 1 }, followUps: [] });
    // A rule that no longer exists must not break the report.
    expect(planWeek(healthy, [{ key: "gone" as RuleKey, value: 1, day: ago(7) }], TODAY).followUps).toEqual([]);
  });
});

describe("the report as text", () => {
  const view = (report: HealthReport, given: GivenStep[] = [], extra: Partial<HealthView> = {}): HealthView => ({
    report, plan: planWeek(report, given, TODAY), hasWeeklyReport: true, dailyHour: 10, overlooked: [], uncoveredTopics: [],
    places: { welcome: "11", community: "22", daily: "33", greeters: "44" }, ...extra,
  });
  const render = (lang: "az" | "en", input: HealthView) => healthEmbeds(lang, input).map((embed) => embed.toJSON());

  it.each(["az", "en"] as const)("renders every state within Discord's limits (%s)", (lang) => {
    const hours = { hours: Array.from({ length: 24 }, (_, i) => i), bestHour: 21 };
    const everything = { ...problem(...problems.map(([key]) => key)), ...hours };
    const states = [
      healthy, build({}), build({ dataStart: ago(3) }), build({ dataStart: ago(20) }), everything,
      ...problems.map(([key]) => problem(key)),
    ];
    const none = { welcome: "", community: "", daily: "", greeters: "" };
    for (const report of states) {
      const memories = [[], ...problems.flatMap(([key]) => [0, 1, 2, 4, 6].map((weeks): GivenStep[] => [{ key, value: 0.1, day: ago(weeks * 7) }]))];
      for (const given of memories) {
        for (const extra of [{}, { places: none, hasWeeklyReport: false }]) {
          const embeds = render(lang, view(report, given, extra));
          const text = JSON.stringify(embeds);
          expect(text).not.toMatch(/\{\w+\}|undefined|NaN|\[object/);
          // Discord counts all embeds of a message together.
          expect(text.length).toBeLessThan(6000);
        }
      }
    }
    expect(JSON.stringify(render(lang, view(everything)))).toContain("21:00–00:00");
  });

  it("opens with one step: what, why, how here and when it is done", () => {
    const [step, figures] = render("en", view(problem("activation", "cooling", "helping")));
    expect(step.title).toBe("🧭 This week's step");
    expect(step.description).toBe([
      "**Write a sample introduction for newcomers**",
      "",
      "**Why:** Wrote a first message after joining (30 days): **20%**. For many, reading is enough, and that is fine. An example may help those who want to write but hesitate.",
      "**How:** Write one sentence about yourself in <#11> and pin it: “I'm …, currently working on …”.",
      "**Done when:** The sample is pinned and everyone who joined this week was greeted.",
      "",
      "**For later:** Ask which topic is missing; Get more people thanked for helping",
    ].join("\n"));
    expect(figures.title).toBe("🩺 Figures");
  });

  it("says when the last week was much quieter, although four weeks still look good", () => {
    const weekly = { dailyAnswers: { now: 3, before: 16 }, thanksGiven: { now: 4, before: 6 } };
    for (const base of [healthy, excellent]) {
      const [step] = render("en", view({ ...base, weekly }));
      expect(step.description).toContain("answers to the daily question 3 (before 16). One week can also be chance.");
      expect(step.description).not.toMatch(/Going well|thanks 4|No figure needs/);
      expect(step.title).toBe("🧭 This week's step");
    }
    expect(weekDrops({ ...healthy, weeklyActive: "few", lastWeekActive: 9 })).toEqual([{ key: "active", now: "few", before: 9 }]);
    expect(weekDrops({ ...healthy, weeklyActive: "few", lastWeekActive: "few" })).toEqual([]);
    expect(weekDrops({ ...excellent, weeklyActive: "few", lastWeekActive: 8 })).toHaveLength(1);
    const [collapsed] = render("en", view({ ...excellent, weeklyActive: "few", lastWeekActive: 6 }));
    expect(collapsed.title).toBe("🧭 This week's step");
    // One person fewer is no drop, though too few are left to praise anything.
    expect(weekDrops({ ...excellent, weeklyActive: "few", lastWeekActive: 5 })).toEqual([]);
    expect(strengths({ ...excellent, weeklyActive: "few", lastWeekActive: 5 })).toEqual([]);
    // It is said as well while someone waits for an answer.
    const [waiting] = render("en", view({ ...excellent, weekly }, [], { overlooked: [{ url: "u", isNewcomer: true, helpersAsked: false }] }));
    expect(waiting.description).toContain("answers to the daily question 3 (before 16)");
  });

  it("counts new thanks only once a whole week came after the step", () => {
    const helping = (now: number, since: string) => {
      const report = { ...problem("helping"), weekly: { dailyAnswers: null, thanksGiven: { now, before: 1 } } };
      return render("en", view(report, [{ key: "helping", value: 0.1, day: since }]))[0].description;
    };
    expect(helping(3, TODAY)).not.toContain("In the last 7 days");
    expect(helping(3, ago(6))).not.toContain("In the last 7 days");
    expect(helping(2, ago(7))).toContain("There are at least 3 new thank-yous. In the last 7 days: **2**.");
    expect(helping(3, ago(7))).toContain("✅ In the last 7 days: **3**.");
  });

  it("does not repeat the same text the next week", () => {
    const given: GivenStep[] = [{ key: "activation", value: 0.3, day: ago(7) }];
    const [step] = render("en", view(problem("activation"), given));
    expect(step.description).toContain("The same step continues: week 2 of 4.");
    expect(step.description).toContain("Greet everyone who joined this week by name in <#11>");
    expect(step.description).not.toMatch(/pin it|stay silent/);
    expect(step.fields).toEqual([{
      name: "🔁 Tracking this week's step: Write a sample introduction for newcomers",
      value: "Wrote a first message after joining (30 days): then **30%**. Too early to compare; that can be done from July 27.",
    }]);
  });

  it("shows then and now without claiming a cause", () => {
    const text = (then: GivenStep["value"], now: HealthReport["activation"]) =>
      render("en", view({ ...healthy, activation: now }, [{ key: "activation", value: then, day: ago(28) }]))[0].fields?.[0].value;
    expect(text(0.2, 0.5)).toBe([
      "Wrote a first message after joining (30 days): then **20%**, now **50%**. Better.",
      "This figure does not need attention now.",
      "The cause may be something else: the bot does not know whether the step was taken.",
    ].join("\n"));
    expect(text({ atMost: 0.2 }, 0.5)).toContain("then **fewer than 5 people**, now **50%**. Better.");
    expect(text(0.2, "few")).toBe("Wrote a first message after joining (30 days): then **20%**. Not enough data for an exact comparison.");
  });

  it("puts everything without data into one line", () => {
    const [, figures] = render("en", view({ ...healthy, retention: "few", activation: { atMost: 0.31 }, firstReplyRate: { atLeast: 0.8 } }));
    expect(figures.fields?.map(({ name }) => name)).toEqual(["Activity", "Newcomers", "Participation (last 28 days)", "\u200b"]);
    expect(figures.fields?.[0].value).toContain("Weekly active members (7 days): **50 (usually 49)**");
    // Limits in words: 4 of 13 as a percentage would give the group away.
    expect(figures.fields?.[1].value).toContain("Wrote a first message after joining (30 days): **fewer than 5 people**");
    expect(JSON.stringify(figures)).not.toMatch(/31%|80%/);
    expect(figures.fields?.[3].value).toBe(
      "Not shown yet (little data or a small group): Came back in the second week after a first message · Member groups · Liveliest hours.",
    );
  });

  it("says so when nothing needs fixing, and does not say it without data", () => {
    const [optional] = render("en", view({ ...healthy, activation: 0.32, firstReplyMinutes: 12 }));
    expect(optional.title).toBe("🧭 This week's step");
    expect(optional.description).toContain("No figure needs special attention this week.");
    expect(optional.description).toContain("**Write a sample introduction for newcomers**");
    expect(optional.description).toContain("• A newcomer's wait for the first reply (median, 30 days): **12 min**");
    const [fine] = render("en", view(excellent));
    expect(fine.title).toBe("✅ Nothing needs fixing this week");
    expect(fine.description).toContain("• A newcomer's wait for the first reply (median, 30 days): **12 min**");
    // Not while people are waiting, though.
    const [busy] = render("en", view(excellent, [], { overlooked: [{ url: "u", isNewcomer: true, helpersAsked: false }] }));
    expect(busy.title).toBe("🧭 This week's step");
    expect(busy.description).toContain("**Answer the messages that are waiting**");
    // A few days with one good figure prove nothing.
    expect(render("en", view({ ...excellent, historyDays: 6 }))[0].description).toContain("not enough data to judge yet");
    const places = { welcome: "11", community: "22", daily: "", greeters: "44" };
    const [noQuestion] = render("en", view(build({ dataStart: ago(5) }), [], { places }));
    expect(noQuestion.description).not.toContain("daily question");
    const [unknown] = render("en", view(build({ dataStart: ago(5) })));
    expect(unknown.title).toBe("🧭 This week's step");
    expect(unknown.description).toContain("not enough data to judge yet");
    expect(unknown.description).toContain("<#33>");
  });

  it("links to what waits for an answer, and to a livelier hour, whatever the step is", () => {
    const url = "https://discord.com/channels/1/2/3";
    const lively = { hours: Array.from({ length: 24 }, (_, i) => i), bestHour: 19 };
    const [step, figures] = render("en", view({ ...problem("daily_question"), ...lively }, [], { overlooked: [{ url, isNewcomer: false, helpersAsked: true }, { url: "u", isNewcomer: true, helpersAsked: false }] }));
    expect(step.fields?.[0]).toEqual({
      name: "💬 Waiting for an answer for more than a day",
      value: `One sentence is enough. Reply yourself or pass it on to someone who knows. If somebody answered without using “Reply”, the bot may not know:\n• ${url} · helpers were called, no reply yet\n• 🌱 u · new member, start here`,
    });
    expect(step.description).toContain("The daily question goes out at 10:00 now. For a livelier time: `/ayar daily-hour hour:19`.");
    expect(JSON.stringify(figures)).toContain("hour:19");
    expect(JSON.stringify(render("en", view({ ...healthy, ...lively }, [], { dailyHour: 18 })))).not.toContain("daily-hour");
  });

  it("says how many more are waiting, and which topics have no helper", () => {
    const overlooked = Array.from({ length: 5 }, (_, i) => ({ url: `u${i}`, isNewcomer: false, helpersAsked: false }));
    const [step] = render("az", view(healthy, [], { overlooked, uncoveredTopics: ["data", "design"] }));
    const { value } = step.fields![0];
    expect(value).toContain("• u2\nBunlardan başqa daha 2 mesaj cavab gözləyir.");
    expect(value).not.toContain("u3");
    expect(value).toMatch(/Bu mövzularda köməkçi yoxdur: .*Verilənlər bazası/);
  });

  it("compares with last week while there is no usual number, and praises nothing after a weak week", () => {
    const weak = { ...excellent, usualActive: "early" as const, weeklyActive: 15, lastWeekActive: 22 };
    expect(strengths(weak)).toEqual([]);
    expect(JSON.stringify(render("az", view(weak)))).toContain("**15 (keçən həftə 22)**");
    expect(strengths({ ...weak, weeklyActive: 19 })).not.toEqual([]);
    expect(strengths({ ...weak, weeklyActive: "few" })).toEqual([]);
  });

  it.each(["belonging", "competence", "autonomy", "energy", "safety", "usefulness"])("answers a low score for %s with its own action", (dimension) => {
    const text = (question: string) => render("en", view({ ...healthy, ...pulse(1.5, 10, question) }))[0].description;
    expect(text(dimension)).toContain("**How:** ");
    expect(text(dimension)).not.toContain("one point higher");
    expect(text("gone")).toContain("one point higher");
    // Two weeks on, the step still speaks about the poll it was given for.
    const given: GivenStep[] = [{ key: "pulse_low", value: 1.5, day: ago(14), question: dimension }];
    const later = (question: string) => render("en", view({ ...healthy, ...pulse(1.6, 10, question) }, given))[0].description;
    const how = /\*\*How:.*/.exec(text(dimension) ?? "")?.[0];
    expect(later("gone")).toContain(how);
    expect(later("gone")).not.toContain("**Why:**");
    expect(later(dimension)).toContain("**Why:**");
  });
});

describe("/health", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T05:00:00Z`) });
    await db.user.deleteMany();
    await db.pulse.deleteMany();
    await db.setting.deleteMany();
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
    // "Few" would become a number with ten of them.
    for (const discordId of ids(10, "o")) {
      const user = { create: { discordId, username: "", trackingOptOut: true } };
      await db.newcomerWatch.create({ data: { user, channelId: "c", messageId: "m", createdAt: dayKeyToDate(ago(3)), repliedAt: new Date() } });
    }
    await db.hourlyActivity.create({ data: { day: ago(1), hour: 20, messages: 80 } });
    for (const [week, daysAgo] of [["2026-W01", 15], ["2026-W27", 4]] as const) {
      await db.pulse.create({
        data: {
          week, dimension: week === "2026-W01" ? "energy" : "safety", openedAt: dayKeyToDate(ago(daysAgo + 3)), closedAt: dayKeyToDate(ago(daysAgo)),
          responses: { create: [1, 2, 3, 3, 3].map((score, i) => ({ voterKey: `v${i}`, score })) },
        },
      });
      await db.setting.deleteMany({ where: { key: "HEALTH_SNAPSHOT" } });
      expect((await loadCommunityHealth())?.report.pulse?.dimension).toBe(daysAgo > 14 ? undefined : "safety");
    }
    const health = await loadCommunityHealth();
    expect(health?.report).toMatchObject({ historyDays: 20, weeklyActive: 6, bestHour: 18, firstReplyRate: "few", pulse: { average: 2.4, votes: 5 } });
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

  describe("from week to week", () => {
    const WEEK_MS = 7 * 86_400_000;
    const nextWeek = () => vi.setSystemTime(Date.now() + WEEK_MS);
    const remembered = async () => (await db.setting.findUnique({ where: { key: "HEALTH_STEPS" } }))?.value;
    const setUp = async () => {
      const channel = fakeChannel();
      await setSetting(SETTING_KEYS.language, "en");
      await setSetting(SETTING_KEYS.adminReportChannelId, channel.id);
      // Everyone comes daily, 30 people for four weeks, then 12.
      for (const [i, id] of ids(30, "w").entries()) {
        await seed(id, Array.from({ length: i < 12 ? 35 : 28 }, (_, d) => (i < 12 ? d + 1 : d + 8)), { thanksGiven: 1, dailyAnswers: 1 });
      }
      return { channel, client: { channels: { fetch: async () => channel } } as never };
    };

    it("remembers the posted step across restarts and compares it the next Monday", async () => {
      const { channel, client } = await setUp();
      await runHealthReport(client);
      expect(channel.sent[0].embeds[0].description).toContain("**12 (usually 30)**");
      expect(JSON.parse((await remembered()) as string)).toEqual([{ key: "weekly_drop", value: 12, day: TODAY }]);

      // A new process has only the database.
      vi.resetModules();
      const restarted = await import("../src/cron/healthReport.js");
      nextWeek();
      for (const id of ids(20, "w")) {
        const user = await db.user.findUniqueOrThrow({ where: { discordId: id } });
        await db.dailyActivity.create({ data: { ...emptyCounts(), userId: user.id, messages: 1, day: addDays(TODAY, 3) } });
      }
      await restarted.runHealthReport(client);
      expect(channel.sent).toHaveLength(2);
      const [followUp] = channel.sent[1].embeds[0].fields ?? [];
      expect(followUp.name).toBe("🔁 Last week's step: Hold a one-hour live session");
      expect(followUp.value).toContain("then **12**, now **20**. Up again.");
      // It would most likely have risen without the step too.
      expect(followUp.value).toContain("does not show that the step worked");
    });

    it("offers to create the live session under both reports, only while it is a step", async () => {
      const { channel, client } = await setUp();
      await db.hourlyActivity.create({ data: { day: ago(1), hour: 21, messages: 80 } });
      await runHealthReport(client);
      const button = [{ components: [{ custom_id: "session:new:19", label: "Create a live session" }] }];
      expect(channel.sent[0].components).toMatchObject(button);
      expect((await run(true)).last().components).toMatchObject(button);
      await db.setting.deleteMany({ where: { key: { startsWith: "HEALTH_" } } });
      await db.dailyActivity.deleteMany({ where: { day: { lt: ago(7) } } });
      expect((await run(true)).last().components).toEqual([]);
    });

    it("lets /health read the memory but never write it", async () => {
      const { client } = await setUp();
      const before = await run(true);
      expect(before.text()).not.toContain("🔁");
      expect(await remembered()).toBeUndefined();
      await runHealthReport(client);
      const memory = await remembered();
      vi.setSystemTime(Date.now() + 2 * 86_400_000);
      const reply = await run(true);
      expect(reply.text()).toContain("🔁 Tracking this week's step");
      expect(reply.text()).toContain("that can be done from July 13");
      expect(await remembered()).toBe(memory);
    });

    it("remembers nothing that was not posted", async () => {
      const { channel, client } = await setUp();
      await setSetting(SETTING_KEYS.adminReportChannelId, "off");
      await runHealthReport(client);
      expect(await remembered()).toBeUndefined();
      expect((await run(true)).text()).toContain("needs the weekly report");
      await setSetting(SETTING_KEYS.adminReportChannelId, channel.id);
      const send = channel.send;
      channel.send = async () => { throw new Error("Missing Permissions"); };
      await expect(runHealthReport(client)).rejects.toThrow();
      expect(await remembered()).toBeUndefined();
      channel.send = send;
      await runHealthReport(client);
      expect(await remembered()).toBeDefined();
    });

    it("does not read a snapshot from an older version of the report", async () => {
      await setUp();
      await db.setting.create({ data: { key: "HEALTH_SNAPSHOT", value: JSON.stringify({ day: TODAY, health: { report: {}, pulse: null } }) } });
      expect((await loadCommunityHealth())?.report.weeklyActive).toBe(12);
    });
  });
});
