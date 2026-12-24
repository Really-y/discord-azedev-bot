import { pulseNoise } from "./pulse.js";
import { median } from "../utils/median.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";
import { addDays, daysBetween } from "../utils/time.js";

/**
 * Community health, from aggregates only. Admins must not be able to work out
 * what one person does, so any group smaller than this is reported as "few".
 */
export const MIN_GROUP_SIZE = 5;

/** Comparisons and lifecycle groups need at least this much history. */
export const MIN_HISTORY_DAYS = 14;
/** Every window ends yesterday: today is incomplete and would look like a drop. */
export const PERIOD_DAYS = 28;
const WEEK = 7;
/**
 * Weeks a figure is averaged over. In a community of 10 to 40 people one week
 * says more about chance than about habits.
 */
const HABIT_WEEKS = PERIOD_DAYS / WEEK;
/** The usual week needs this many earlier weeks behind it. */
const MIN_USUAL_WEEKS = 3;

/** Joined this long ago or less counts towards newcomer activation. */
const ACTIVATION_DAYS = 30;
/** Retention: active at least once this many days after joining. */
const RETENTION = { from: 7, to: 14 };
/** Oldest join day in the retention group. */
const RETENTION_COHORT_DAYS = 42;

/** Share of members in the "most active" group, never fewer than MIN_GROUP_SIZE people. */
const TOP_SHARE = 0.1;
/** Below this many active members, five people are too large a share to judge. */
const MIN_ACTIVE_FOR_CONCENTRATION = 40;

const MIN_MESSAGES_FOR_HOURS = 50;
export const POSTING_WINDOW_HOURS = 3;

/** Days of activity rows that `buildHealth` needs, counted back from today. */
export const HISTORY_DAYS = RETENTION_COHORT_DAYS;

/**
 * Lifecycle groups, by active days in the last 28 (first match wins):
 *   new        joined within the last 14 days
 *   dormant    no activity in 28 days, but active before
 *   cooling    2+ active days in the older half, none in the last 14 days
 *   core       12 or more active days (three a week)
 *   regular    4 to 11 active days (one a week)
 *   occasional fewer
 * Members who have never been active belong to no group.
 */
export const LIFECYCLE_STAGES = [
  "new",
  "core",
  "regular",
  "occasional",
  "cooling",
  "dormant",
] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

const CORE_DAYS = 12;
const REGULAR_DAYS = 4;
const COOLING_DAYS = 2;
const COOLING_SILENCE_DAYS = 14;

/**
 * A number or a limit on it. A limit stands in for a share in which one side is
 * under MIN_GROUP_SIZE people, because the exact share would give that side away.
 */
export type Value = number | { atMost: number } | { atLeast: number };
/** A value, or why there is none: too few people, or too little history. */
export type Figure = Value | "few" | "early";

export interface PulseFigure {
  dimension: string;
  average: number;
  votes: number;
}

export interface HealthMember {
  id: string;
  joinedDay: string | null;
  lastActiveDay: string | null;
  hasWritten: boolean;
  hasLeft: boolean;
}

/** One day on which a member did something. */
export interface ActiveDay {
  userId: string;
  day: string;
  messages: number;
  thanksGiven: number;
  dailyAnswers: number;
}

export interface HealthInput {
  today: string;
  /** First day with any recorded activity, null when there is none. */
  dataStart: string | null;
  members: readonly HealthMember[];
  activity: readonly ActiveDay[];
  /** Minutes until each newcomer's first reply, null when nobody replied. */
  firstReplies: readonly (number | null)[];
  hours: readonly { hour: number; messages: number }[];
  /** The last pulse, null when it had too few votes or never ran. */
  pulse: PulseFigure | null;
}

/** `before` is null when too few people were active in that week. */
export interface WeekPair {
  now: number;
  before: number | null;
}

export interface HealthReport {
  /** Complete days of data. */
  historyDays: number;
  weeklyActive: Figure;
  /** The week before that one. */
  lastWeekActive: Figure;
  /** Average weekly active members over the four weeks before. */
  usualActive: Figure;
  /** Average daily active / weekly active over 28 days: 1 = everyone comes daily. */
  stickiness: Figure;
  lifecycle: Record<LifecycleStage, Figure>;
  /** Cooling members among everyone who was active in 28 days and is not new. */
  coolingShare: Figure;
  activation: Figure;
  firstReplyRate: Figure;
  firstReplyMinutes: Figure;
  retention: Figure;
  /** Share of messages written by the most active members. */
  concentration: Figure;
  concentrationPeople: number;
  /** Thanks per weekly active member and week, over 28 days. */
  thanksPerActive: Figure;
  /** Share of the members active in 28 days who answered a daily question. */
  dailyParticipation: Figure;
  /** Answers and thanks in the last week and the one before, for all members. */
  weekly: Record<"dailyAnswers" | "thanksGiven", WeekPair | null>;
  pulse: PulseFigure | null;
  /** Messages by hour, or null when there are too few to show a pattern. */
  hours: number[] | null;
  /** First hour of the busiest three-hour window. */
  bestHour: number | null;
}

function groupSize(count: number): Figure {
  return count < MIN_GROUP_SIZE ? "few" : count;
}

/**
 * Below twice the minimum one side is always too small, and saying which one
 * would already narrow it down.
 */
function share(part: number, group: number): Figure {
  const hidden = MIN_GROUP_SIZE - 1;
  if (group < 2 * MIN_GROUP_SIZE) return "few";
  if (part <= hidden) return { atMost: hidden / group };
  if (group - part <= hidden) return { atLeast: 1 - hidden / group };
  return part / group;
}

export function lifecycleStage(
  member: HealthMember,
  activeDays: readonly string[],
  today: string,
): LifecycleStage | null {
  const { joinedDay, lastActiveDay } = member;
  if (joinedDay && daysBetween(joinedDay, today) <= NEWCOMER_DAYS) return "new";

  const start = addDays(today, -PERIOD_DAYS);
  const recent = activeDays.filter((day) => day >= start && day < today);
  if (recent.length === 0) {
    if (!lastActiveDay) return null;
    // Active today, or before daily counts existed: too little to say more.
    return lastActiveDay < start ? "dormant" : "occasional";
  }
  const silentSince = addDays(today, -COOLING_SILENCE_DAYS);
  // Uses the last active day because it includes today: someone who just came
  // back is not cooling.
  if (
    recent.length >= COOLING_DAYS &&
    lastActiveDay !== null &&
    lastActiveDay < silentSince
  ) {
    return "cooling";
  }
  if (recent.length >= CORE_DAYS) return "core";
  return recent.length >= REGULAR_DAYS ? "regular" : "occasional";
}

export function buildHealth(input: HealthInput): HealthReport {
  const { today, dataStart, members } = input;
  const historyDays = dataStart ? daysBetween(dataStart, today) : 0;
  // Newcomer rates count people who left: without them every community that
  // loses its newcomers would look like it keeps them. All else is about
  // current members.
  const present = members.filter((member) => !member.hasLeft);
  const presentIds = new Set(present.map((member) => member.id));
  const recorded = input.activity.filter((row) => row.day < today);
  const activity = recorded.filter((row) => presentIds.has(row.userId));
  const activeDays = new Map<string, string[]>();
  for (const { userId, day } of recorded) {
    const days = activeDays.get(userId);
    if (days) days.push(day);
    else activeDays.set(userId, [day]);
  }

  const joinedSince = (oldest: number, newest: number) =>
    members.filter(
      ({ joinedDay }) =>
        joinedDay !== null &&
        dataStart !== null &&
        joinedDay >= dataStart &&
        joinedDay >= addDays(today, -oldest) &&
        joinedDay <= addDays(today, -newest),
    );
  // Someone who joined today has not had a day to write yet.
  const joiners = joinedSince(ACTIVATION_DAYS, 1);
  const cohort = joinedSince(RETENTION_COHORT_DAYS, RETENTION.to + 1).filter(
    (member) => member.hasWritten,
  );
  const stayed = cohort.filter(({ id, joinedDay }) =>
    (activeDays.get(id) ?? []).some(
      (day) =>
        day >= addDays(joinedDay as string, RETENTION.from) &&
        day <= addDays(joinedDay as string, RETENTION.to),
    ),
  );
  const waits = input.firstReplies.filter((wait) => wait !== null);

  return {
    historyDays,
    ...weeklyFigures(activity, today, historyDays),
    ...lifecycleFigures(present, activeDays, today, historyDays),
    activation: share(
      joiners.filter((member) => member.hasWritten).length,
      joiners.length,
    ),
    firstReplyRate: share(waits.length, input.firstReplies.length),
    firstReplyMinutes:
      waits.length < MIN_GROUP_SIZE ? "few" : median(waits as number[]),
    retention:
      historyDays <= RETENTION.to
        ? "early"
        : share(stayed.length, cohort.length),
    pulse: input.pulse,
    ...concentrationFigures(activity, today),
    ...(countActive(activity, today) < MIN_GROUP_SIZE
      ? { hours: null, bestHour: null }
      : hourFigures(input.hours)),
  };
}

function countActive(activity: readonly ActiveDay[], today: string): number {
  const start = addDays(today, -PERIOD_DAYS);
  return new Set(
    activity.filter((row) => row.day >= start).map((row) => row.userId),
  ).size;
}

function weeklyFigures(
  activity: readonly ActiveDay[],
  today: string,
  historyDays: number,
): Pick<
  HealthReport,
  | "weeklyActive"
  | "lastWeekActive"
  | "usualActive"
  | "stickiness"
  | "thanksPerActive"
  | "dailyParticipation"
  | "weekly"
> {
  const people = (rows: readonly ActiveDay[]) =>
    new Set(rows.map((row) => row.userId)).size;
  /** Rows of the week that ended `ago` weeks before yesterday. */
  const week = (ago: number) => {
    const start = addDays(today, -WEEK * (ago + 1));
    const end = addDays(today, -WEEK * ago);
    return activity.filter(({ day }) => day >= start && day < end);
  };
  const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

  // A week without a single row means that the bot was offline.
  const before = Array.from({ length: HABIT_WEEKS }, (_, i) => i + 1)
    .filter((ago) => historyDays >= WEEK * (ago + 1))
    .map((ago) => people(week(ago)))
    .filter((count) => count > 0);
  const usual = sum(before) / before.length;

  const weeks = Array.from({ length: HABIT_WEEKS }, (_, i) => week(i));
  const recent = weeks.flat();
  const perWeek = sum(weeks.map(people));
  const habit = (figure: () => Figure): Figure => {
    if (historyDays < MIN_HISTORY_DAYS) return "early";
    return people(recent) < MIN_GROUP_SIZE ? "few" : figure();
  };

  const pair = (metric: "dailyAnswers" | "thanksGiven"): WeekPair | null => {
    const total = (ago: number) => sum(week(ago).map((row) => row[metric]));
    if (historyDays < WEEK || people(week(0)) < MIN_GROUP_SIZE) return null;
    return {
      now: total(0),
      before:
        historyDays < 2 * WEEK || people(week(1)) < MIN_GROUP_SIZE
          ? null
          : total(1),
    };
  };

  return {
    weekly: {
      dailyAnswers: pair("dailyAnswers"),
      thanksGiven: pair("thanksGiven"),
    },
    weeklyActive: groupSize(people(week(0))),
    lastWeekActive:
      historyDays < 2 * WEEK ? "early" : groupSize(people(week(1))),
    usualActive:
      before.length < MIN_USUAL_WEEKS
        ? "early"
        : usual < MIN_GROUP_SIZE
          ? "few"
          : usual,
    // One row is one member on one day, so rows / 7 is the daily average.
    stickiness: habit(() => recent.length / WEEK / perWeek),
    thanksPerActive: habit(
      () => sum(recent.map((row) => row.thanksGiven)) / perWeek,
    ),
    dailyParticipation: habit(() =>
      share(
        people(recent.filter((row) => row.dailyAnswers > 0)),
        people(recent),
      ),
    ),
  };
}

function lifecycleFigures(
  members: readonly HealthMember[],
  activeDays: ReadonlyMap<string, string[]>,
  today: string,
  historyDays: number,
): Pick<HealthReport, "lifecycle" | "coolingShare"> {
  const counts = new Map<LifecycleStage, number>();
  for (const member of members) {
    const stage = lifecycleStage(
      member,
      activeDays.get(member.id) ?? [],
      today,
    );
    if (stage) counts.set(stage, (counts.get(stage) ?? 0) + 1);
  }
  const early = historyDays < MIN_HISTORY_DAYS;
  const count = (stage: LifecycleStage) => counts.get(stage) ?? 0;
  const lifecycle = Object.fromEntries(
    LIFECYCLE_STAGES.map((stage) => [
      stage,
      early ? "early" : groupSize(count(stage)),
    ]),
  ) as Record<LifecycleStage, Figure>;

  const settled = (["core", "regular", "occasional", "cooling"] as const).map(
    count,
  );
  let coolingShare: Figure = "early";
  if (!early) {
    // With a hidden group in the total, the share would give its size away.
    coolingShare = settled.some((size) => size < MIN_GROUP_SIZE)
      ? "few"
      : count("cooling") / settled.reduce((a, b) => a + b, 0);
  }
  return { lifecycle, coolingShare };
}

function concentrationFigures(
  activity: readonly ActiveDay[],
  today: string,
): Pick<HealthReport, "concentration" | "concentrationPeople"> {
  const start = addDays(today, -PERIOD_DAYS);
  const perMember = new Map<string, number>();
  for (const { userId, day, messages } of activity) {
    if (day < start || messages === 0) continue;
    perMember.set(userId, (perMember.get(userId) ?? 0) + messages);
  }
  const people = Math.max(
    MIN_GROUP_SIZE,
    Math.ceil(perMember.size * TOP_SHARE),
  );
  if (perMember.size < MIN_ACTIVE_FOR_CONCENTRATION) {
    return { concentration: "few", concentrationPeople: people };
  }
  const counts = [...perMember.values()].sort((a, b) => b - a);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return {
    concentration: sum(counts.slice(0, people)) / sum(counts),
    concentrationPeople: people,
  };
}

function hourFigures(
  rows: HealthInput["hours"],
): Pick<HealthReport, "hours" | "bestHour"> {
  const hours = Array<number>(24).fill(0);
  for (const { hour, messages } of rows) hours[hour] += messages;
  if (hours.reduce((a, b) => a + b, 0) < MIN_MESSAGES_FOR_HOURS) {
    return { hours: null, bestHour: null };
  }
  const windowTotal = (start: number) =>
    Array.from(
      { length: POSTING_WINDOW_HOURS },
      (_, i) => hours[(start + i) % 24],
    ).reduce((a, b) => a + b, 0);
  const totals = hours.map((_, start) => windowTotal(start));
  return { hours, bestHour: totals.indexOf(Math.max(...totals)) };
}

const HEAT_LEVELS = "▁▂▃▄▅▆▇█";

/** 24 characters, one per hour, scaled to the busiest hour. */
export function heatStrip(hours: readonly number[]): string {
  const most = Math.max(...hours, 1);
  return hours
    .map(
      (count) =>
        HEAT_LEVELS[Math.round((count / most) * (HEAT_LEVELS.length - 1))],
    )
    .join("");
}

export type RuleKey =
  | "weekly_drop"
  | "first_reply_rate"
  | "first_reply_time"
  | "activation"
  | "retention"
  | "pulse_low"
  | "concentration"
  | "cooling"
  | "daily_question"
  | "stickiness"
  | "helping";

interface Rule {
  key: RuleKey;
  figure: (report: HealthReport) => Figure;
  better: "higher" | "lower";
  /** At this value or worse the figure needs attention. */
  attention: (report: HealthReport) => number;
  /** At this value or better it is going well. */
  good: (report: HealthReport) => number;
  /** Smaller differences from the old value are often chance alone. */
  noise: (then: number, report: HealthReport) => number;
  /** Days until a new value shares almost nothing with the old one. */
  wait: number;
}

/** A drop counts when it is large both in people and as a share. */
const DROP_PEOPLE = 5;
const DROP_SHARE = 0.3;
const PULSE_MIDDLE = 3;
/**
 * The votes together must be this far below the middle, so a few low votes in
 * a small poll are not taken for the mood of the community.
 */
const PULSE_SHORTFALL = 5;

const FOUR_WEEKS = 28;
/** The poll has six questions, one a week: the same one returns after this. */
const PULSE_CYCLE_DAYS = 42;

const usualActive = ({ usualActive: usual }: HealthReport) =>
  typeof usual === "number" ? usual : NaN;

/**
 * In order of importance. A sudden drop comes first because it cannot wait. The
 * rest follows a member's path: someone lost at their first message is never
 * helped by a better weekly event, so earlier leaks come first.
 */
const RULES: readonly Rule[] = [
  {
    key: "weekly_drop",
    figure: (r) =>
      r.weeklyActive === "few"
        ? { atMost: MIN_GROUP_SIZE - 1 }
        : r.weeklyActive,
    better: "higher",
    attention: (r) =>
      Math.min(usualActive(r) - DROP_PEOPLE, usualActive(r) * (1 - DROP_SHARE)),
    good: usualActive,
    noise: (then) => Math.max(DROP_PEOPLE, then / 4),
    wait: WEEK,
  },
  {
    key: "first_reply_rate",
    figure: (r) => r.firstReplyRate,
    better: "higher",
    attention: () => 0.75,
    good: () => 0.85,
    noise: () => 0.25,
    wait: FOUR_WEEKS,
  },
  {
    key: "first_reply_time",
    figure: (r) => r.firstReplyMinutes,
    better: "lower",
    attention: () => 120,
    good: () => 30,
    noise: () => 45,
    wait: FOUR_WEEKS,
  },
  {
    key: "activation",
    figure: (r) => r.activation,
    better: "higher",
    // Many join only to read.
    attention: () => 0.2,
    good: () => 0.5,
    noise: () => 0.25,
    wait: FOUR_WEEKS,
  },
  {
    key: "retention",
    figure: (r) => r.retention,
    better: "higher",
    attention: () => 0.25,
    good: () => 0.5,
    noise: () => 0.25,
    wait: FOUR_WEEKS,
  },
  {
    key: "pulse_low",
    figure: (r) => r.pulse?.average ?? "few",
    better: "higher",
    attention: (r) => PULSE_MIDDLE - PULSE_SHORTFALL / (r.pulse?.votes ?? 1),
    good: () => 4,
    noise: (_, r) => pulseNoise(r.pulse?.votes ?? 1, r.pulse?.votes ?? 1),
    wait: PULSE_CYCLE_DAYS,
  },
  {
    key: "concentration",
    figure: (r) => r.concentration,
    better: "lower",
    // A small part of the members writes most of it in healthy communities too.
    attention: () => 0.85,
    good: () => 0.6,
    noise: () => 0.1,
    wait: FOUR_WEEKS,
  },
  {
    key: "cooling",
    figure: (r) => r.coolingShare,
    better: "lower",
    attention: () => 0.25,
    good: () => 0.1,
    noise: () => 0.1,
    wait: FOUR_WEEKS,
  },
  {
    key: "daily_question",
    figure: (r) => r.dailyParticipation,
    better: "higher",
    attention: () => 0.17,
    good: () => 0.4,
    noise: () => 0.15,
    wait: FOUR_WEEKS,
  },
  {
    key: "stickiness",
    figure: (r) => r.stickiness,
    better: "higher",
    attention: () => 0.22,
    good: () => 0.35,
    noise: () => 0.05,
    wait: FOUR_WEEKS,
  },
  {
    key: "helping",
    figure: (r) => r.thanksPerActive,
    better: "higher",
    attention: () => 0.15,
    good: () => 0.5,
    noise: () => 0.2,
    wait: FOUR_WEEKS,
  },
];

const ruleFor = (key: RuleKey) => RULES.find((rule) => rule.key === key);

/** The lowest and highest number that a value can stand for. */
function range(value: Value): { low: number; high: number } {
  if (typeof value === "number") return { low: value, high: value };
  return "atMost" in value
    ? { low: 0, high: value.atMost }
    : { low: value.atLeast, high: 1 };
}

export interface RuleFigure {
  key: RuleKey;
  value: Value;
}

function select(
  report: HealthReport,
  matches: (rule: Rule, low: number, high: number) => boolean,
): RuleFigure[] {
  return RULES.flatMap((rule) => {
    const value = rule.figure(report);
    if (typeof value === "string") return [];
    const { low, high } = range(value);
    return matches(rule, low, high) ? [{ key: rule.key, value }] : [];
  });
}

/** Everything that needs attention, most important first. */
export function recommend(report: HealthReport): RuleFigure[] {
  return select(report, ({ better, attention }, low, high) =>
    better === "higher" ? high <= attention(report) : low >= attention(report),
  );
}

/** Whether any figure can be held against its threshold yet. */
export function canJudge(report: HealthReport): boolean {
  return (
    select(report, ({ attention }) => !Number.isNaN(attention(report))).length >
    0
  );
}

/** "All but a few" of a small group can still be a third of it. */
const PRAISED_LIMIT = 0.75;

/** With fewer than this in a week, half of it is chance. */
const MIN_WEEK_COUNT = 6;

export interface WeekDrop {
  key: "active" | keyof HealthReport["weekly"];
  now: number | "few";
  before: number;
}

/**
 * What was much less than in the week before. Most figures cover four weeks and
 * still look good then, so nothing is praised in such a week.
 */
export function weekDrops({
  weeklyActive,
  lastWeekActive,
  weekly,
}: HealthReport): WeekDrop[] {
  const drops: WeekDrop[] = [];
  if (typeof lastWeekActive === "number") {
    const now = typeof weeklyActive === "number" ? weeklyActive : "few";
    // How few "few" is stays hidden, so at least half has to be gone for sure.
    const isLess =
      now === "few"
        ? MIN_GROUP_SIZE - 1 <= lastWeekActive / 2
        : lastWeekActive - now >=
          Math.max(DROP_PEOPLE, lastWeekActive * DROP_SHARE);
    if (isLess) drops.push({ key: "active", now, before: lastWeekActive });
  }
  for (const key of ["dailyAnswers", "thanksGiven"] as const) {
    const { now, before } = weekly[key] ?? { now: 0, before: null };
    if (before !== null && before >= MIN_WEEK_COUNT && now <= before / 2) {
      drops.push({ key, now, before });
    }
  }
  return drops;
}

/** Whether so few were active that how many is not told, after a week with more. */
export const isNearlyEmpty = (report: HealthReport): boolean =>
  report.weeklyActive === "few" && typeof report.lastWeekActive === "number";

/** What is going well. */
export function strengths(report: HealthReport): RuleFigure[] {
  if (isNearlyEmpty(report) || weekDrops(report).length > 0) return [];
  return select(report, ({ better, good }, low, high) =>
    better === "higher"
      ? low >= good(report) && (low === high || low >= PRAISED_LIMIT)
      : high <= good(report),
  );
}

/**
 * The number of active members goes up and down by itself, and the poll asks
 * about something else every week.
 */
const NO_GOALS: readonly RuleKey[] = ["weekly_drop", "pulse_low"];

/**
 * Figures between "needs attention" and "going well", those with the most room
 * first. A community without problems still gets a step worth taking.
 */
export function improvable(report: HealthReport): RuleFigure[] {
  /** 0 = going well, 1 = needs attention. */
  const room = (rule: Rule, low: number, high: number) => {
    const good = rule.good(report);
    return (good - (low + high) / 2) / (good - rule.attention(report));
  };
  const rooms = new Map<RuleKey, number>();
  const figures = select(report, (rule, low, high) => {
    rooms.set(rule.key, room(rule, low, high));
    // The best that a limit can stand for: "all but a few" may well be all.
    const best = rule.better === "higher" ? high : low;
    return !NO_GOALS.includes(rule.key) && room(rule, best, best) > 0;
  });
  return figures.sort(
    (a, b) => (rooms.get(b.key) ?? 0) - (rooms.get(a.key) ?? 0),
  );
}

/** A step the weekly report gave, with the figure as it was then. */
export interface GivenStep extends RuleFigure {
  /** The Monday on which it was first given. */
  day: string;
  /** For the poll: which question the value belongs to. */
  question?: string;
  /** Given without a problem, as the figure with the most room. */
  isOptional?: boolean;
}

/**
 * A step keeps its turn this long, because most figures need four weeks to
 * show anything.
 */
const TURN_DAYS = FOUR_WEEKS;
/** After a longer silence, "then and now" would say nothing about the step. */
const FORGET_DAYS = 56;
const LATER_STEPS = 2;

export type Reading =
  "early" | "better" | "worse" | "same" | "unclear" | "other_question";

export interface FollowUp {
  key: RuleKey;
  /** Whole weeks since the step was first given. */
  weeks: number;
  then: Value;
  now: Figure;
  reading: Reading;
  /** From this day on the two values may be compared. */
  compareFrom: string;
  /** The figure needed attention then and does not now. */
  settled: boolean;
}

export interface Plan {
  /** The one step for this week; `week` counts from 1 while it stays. */
  step:
    | (RuleFigure & {
        week: number;
        /** Nothing needs attention: this is the figure with the most room. */
        isOptional: boolean;
        /** For the poll: the question that the step was given for. */
        question?: string;
      })
    | null;
  /** Other things that need attention, for later. */
  later: RuleKey[];
  followUps: FollowUp[];
  /** What to remember once this plan has been posted as the weekly report. */
  given: GivenStep[];
}

/** Steps that are carried out by holding a live session. */
const LIVE_STEPS: readonly RuleKey[] = ["weekly_drop"];

/** A smaller difference than this is not worth moving the question for. */
const HOUR_DIFFERENCE = 3;

/** A livelier hour for the daily question, null when the current one is fine. */
export function betterDailyHour(
  { bestHour }: Pick<HealthReport, "bestHour">,
  current: number,
  allowed: { min: number; max: number },
): number | null {
  if (bestHour === null) return null;
  // Shortly after midnight is the end of the evening, not an early morning.
  const hour =
    bestHour < allowed.min - 3
      ? allowed.max
      : Math.min(Math.max(bestHour, allowed.min), allowed.max);
  return Math.abs(hour - current) >= HOUR_DIFFERENCE ? hour : null;
}

export function suggestsLiveSession({
  step,
  later,
}: Pick<Plan, "step" | "later">): boolean {
  return LIVE_STEPS.some((key) => key === step?.key || later.includes(key));
}

/**
 * Which step comes first this week:
 *   1. A sudden drop interrupts everything.
 *   2. The step already given stays while it applies, for up to four weeks.
 *   3. Then the next one gets its turn, so that a figure that does not move
 *      cannot hold the report forever. If it is the only one, it starts over.
 *   4. When the step no longer applies, the most important one follows.
 */
function chooseStep(
  candidates: readonly RuleFigure[],
  given: readonly GivenStep[],
  today: string,
): RuleFigure | undefined {
  const last = given.at(-1);
  const index = candidates.findIndex(({ key }) => key === last?.key);
  if (!last || index < 0 || candidates[0].key === "weekly_drop")
    return candidates[0];
  return daysBetween(last.day, today) < TURN_DAYS
    ? candidates[index]
    : candidates[(index + 1) % candidates.length];
}

/**
 * Says what changed, never why. Limits are compared by their nearest ends, so
 * "better" holds whatever the hidden number is.
 */
function read(
  rule: Rule,
  then: Value,
  now: Figure,
  report: HealthReport,
): Reading {
  if (typeof now === "string") return "unclear";
  const before = range(then);
  const after = range(now);
  // A little less, so that 35% against 20% is not lost to floating point.
  const least = rule.noise(before.high, report) - 1e-9;
  const up = after.low - before.high >= least;
  const down = before.low - after.high >= least;
  if (up || down) return up === (rule.better === "higher") ? "better" : "worse";
  return typeof then === "number" && typeof now === "number"
    ? "same"
    : "unclear";
}

/** The step for this week and what became of the earlier ones. */
export function planWeek(
  report: HealthReport,
  remembered: readonly GivenStep[],
  today: string,
  /**
   * People wait for an answer, and it cannot wait either. That comes before
   * anything that is merely worth improving.
   */
  isAnswerUrgent = false,
): Plan {
  const given = remembered.filter(
    ({ key, day }) => ruleFor(key) && daysBetween(day, today) <= FORGET_DAYS,
  );
  const age = ({ day }: GivenStep) => daysBetween(day, today);
  const isWaiting = (step: GivenStep) =>
    age(step) < (ruleFor(step.key) as Rule).wait;

  const needed = recommend(report);
  const isOptional = needed.length === 0;
  // A step stays for its turn until the figure is good, not only until it is
  // out of trouble: near a threshold it would come and go every week.
  // Unanswered people come first, but not halfway through a week.
  const last = given.at(-1);
  const isUnderway = last && age(last) < WEEK;
  const optional = improvable(report).filter(
    ({ key }) => !isAnswerUrgent || (isUnderway && key === last.key),
  );
  const chosen = chooseStep(isOptional ? optional : needed, given, today);
  // The first value stays the one to compare with, also after an interruption.
  const kept = given.find(
    (step) => step.key === chosen?.key && age(step) < TURN_DAYS,
  );
  const current: GivenStep | undefined =
    kept ??
    (chosen && {
      ...chosen,
      day: today,
      ...(isOptional && { isOptional }),
      ...(chosen.key === "pulse_low" && { question: report.pulse?.dimension }),
    });

  return {
    step:
      chosen && current
        ? {
            ...chosen,
            week: Math.floor(age(current) / WEEK) + 1,
            isOptional,
            ...(current.question && { question: current.question }),
          }
        : null,
    later: (isOptional && !chosen ? improvable(report) : needed)
      .filter(({ key }) => key !== chosen?.key)
      .slice(0, LATER_STEPS)
      .map(({ key }) => key),
    // An older step is mentioned once more, when its figure can be compared.
    followUps: given
      .filter((step) => step === given.at(-1) || !isWaiting(step))
      .map((step) => {
        const rule = ruleFor(step.key) as Rule;
        const now = rule.figure(report);
        const otherQuestion =
          step.question !== undefined &&
          report.pulse !== null &&
          step.question !== report.pulse.dimension;
        return {
          key: step.key,
          weeks: Math.floor(age(step) / WEEK),
          then: step.value,
          now,
          reading: isWaiting(step)
            ? "early"
            : otherQuestion
              ? "other_question"
              : read(rule, step.value, now, report),
          compareFrom: addDays(step.day, rule.wait),
          settled:
            !step.isOptional &&
            step.key !== chosen?.key &&
            typeof now !== "string" &&
            !otherQuestion &&
            !needed.some(({ key }) => key === step.key),
        };
      }),
    given: [
      ...given.filter((step) => step !== kept && isWaiting(step)),
      ...(current ? [current] : []),
    ],
  };
}
