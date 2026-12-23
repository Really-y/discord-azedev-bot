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

/** Joined this long ago or less counts towards newcomer activation. */
const ACTIVATION_DAYS = 30;
/** Retention: active at least once this many days after joining. */
const RETENTION = { from: 7, to: 14 };
/** Oldest join day in the retention group. */
const RETENTION_COHORT_DAYS = 42;

/** Share of members in the "most active" group, never fewer than MIN_GROUP_SIZE people. */
const TOP_SHARE = 0.1;
/** Below this many active members, five people are too large a share to judge. */
const MIN_ACTIVE_FOR_CONCENTRATION = 25;

const MIN_MESSAGES_FOR_HOURS = 50;
const POSTING_WINDOW_HOURS = 3;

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

/** A number, or why there is none: too few people, or too little history. */
export type Figure = number | "few" | "early";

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
  /** Average of the last pulse, "few" when it had too few votes or never ran. */
  pulseAverage: Figure;
}

export interface HealthReport {
  /** Complete days of data. */
  historyDays: number;
  weeklyActive: Figure;
  /** Relative change against the week before, 0.1 = 10% more. */
  weeklyChange: Figure;
  /** Average daily active / weekly active: 1 = everyone comes daily. */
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
  thanksPerActive: Figure;
  dailyParticipation: Figure;
  pulseAverage: Figure;
  /** Messages by hour, or null when there are too few to show a pattern. */
  hours: number[] | null;
  /** First hour of the busiest three-hour window. */
  bestHour: number | null;
}

function groupSize(count: number): Figure {
  return count < MIN_GROUP_SIZE ? "few" : count;
}

function share(part: number, group: number): Figure {
  return group < MIN_GROUP_SIZE ? "few" : part / group;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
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
      historyDays <= RETENTION.to ? "early" : share(stayed.length, cohort.length),
    pulseAverage: input.pulseAverage,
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
  | "weeklyChange"
  | "stickiness"
  | "thanksPerActive"
  | "dailyParticipation"
> {
  const start = addDays(today, -WEEK);
  const previousStart = addDays(start, -WEEK);
  const week = activity.filter((row) => row.day >= start);
  const people = (rows: readonly ActiveDay[]) =>
    new Set(rows.map((row) => row.userId)).size;
  const active = people(week);
  const before = people(
    activity.filter((row) => row.day >= previousStart && row.day < start),
  );

  let weeklyChange: Figure;
  if (historyDays < MIN_HISTORY_DAYS) weeklyChange = "early";
  else if (Math.min(active, before) < MIN_GROUP_SIZE) weeklyChange = "few";
  else weeklyChange = (active - before) / before;

  return {
    weeklyActive: groupSize(active),
    weeklyChange,
    // One row is one member on one day, so rows / 7 is the daily average.
    stickiness:
      historyDays < WEEK ? "early" : share(week.length / WEEK, active),
    thanksPerActive: share(
      week.reduce((total, row) => total + row.thanksGiven, 0),
      active,
    ),
    dailyParticipation: share(
      people(week.filter((row) => row.dailyAnswers > 0)),
      active,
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
    const stage = lifecycleStage(member, activeDays.get(member.id) ?? [], today);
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
  const people = Math.max(MIN_GROUP_SIZE, Math.ceil(perMember.size * TOP_SHARE));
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

export type RecommendationKey =
  | "first_reply_rate"
  | "first_reply_time"
  | "activation"
  | "retention"
  | "weekly_drop"
  | "pulse_low"
  | "concentration"
  | "cooling"
  | "daily_question"
  | "stickiness"
  | "helping";

export interface Recommendation {
  key: RecommendationKey;
  /** The figure that crossed its threshold. */
  value: number;
}

interface Rule {
  key: RecommendationKey;
  value: (report: HealthReport) => Figure;
  triggers: (value: number) => boolean;
}

/**
 * Checked in this order, and the first three that apply are shown. It follows
 * a member's path: someone lost at their first message is never helped by a
 * better weekly event, so earlier leaks come first.
 */
const RULES: readonly Rule[] = [
  { key: "first_reply_rate", value: (r) => r.firstReplyRate, triggers: (v) => v < 0.8 },
  { key: "first_reply_time", value: (r) => r.firstReplyMinutes, triggers: (v) => v > 60 },
  { key: "activation", value: (r) => r.activation, triggers: (v) => v < 0.4 },
  { key: "retention", value: (r) => r.retention, triggers: (v) => v < 0.3 },
  { key: "weekly_drop", value: (r) => r.weeklyChange, triggers: (v) => v <= -0.15 },
  { key: "pulse_low", value: (r) => r.pulseAverage, triggers: (v) => v < 3 },
  { key: "concentration", value: (r) => r.concentration, triggers: (v) => v >= 0.6 },
  { key: "cooling", value: (r) => r.coolingShare, triggers: (v) => v >= 0.2 },
  { key: "daily_question", value: (r) => r.dailyParticipation, triggers: (v) => v < 0.2 },
  { key: "stickiness", value: (r) => r.stickiness, triggers: (v) => v < 0.25 },
  { key: "helping", value: (r) => r.thanksPerActive, triggers: (v) => v < 0.3 },
];

const MAX_RECOMMENDATIONS = 3;

export function recommend(report: HealthReport): Recommendation[] {
  return RULES.flatMap(({ key, value, triggers }) => {
    const figure = value(report);
    return typeof figure === "number" && triggers(figure)
      ? [{ key, value: figure }]
      : [];
  }).slice(0, MAX_RECOMMENDATIONS);
}
