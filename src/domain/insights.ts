import { isOwnAction } from "./metrics.js";
import type { MetricCounts } from "./metrics.js";
import type { MotivationType } from "./motivation.js";
import { addDays, weekdayIndex } from "../utils/time.js";

/**
 * A member's own activity, compared only with their own previous period. The
 * four dimensions follow Self-Determination Theory loosely: relatedness
 * (connection), competence (contribution) and autonomy (curiosity), plus
 * rhythm (consistency). They describe activity counts, not the person.
 */
export const WINDOW_DAYS = 28;
/** Below this many active days any score would be noise. */
export const MIN_ACTIVE_DAYS = 5;
/** At or above this a dimension needs no advice. */
export const HIGH_SCORE = 70;
/** From here on the report mentions that a day off costs nothing. */
export const VERY_ACTIVE_DAYS = 26;
/** Smaller changes than this are shown as "about the same". */
export const TREND_STEP = 5;
/** Active days needed before naming a most active weekday. */
export const MIN_DAYS_FOR_WEEKDAY = 10;

export const DIMENSIONS = [
  "connection",
  "contribution",
  "consistency",
  "curiosity",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Scores = Record<Dimension, number>;

export type ActivityDay = MetricCounts & { day: string };

export interface CompletedQuest {
  day: string;
  questKey: string;
}

/** Totals over one window. */
export interface Signals {
  replies: number;
  /** Sum of each day's distinct people replied to. */
  peopleReached: number;
  voiceMinutes: number;
  newcomerReplies: number;
  thanksReceived: number;
  dailyAnswers: number;
  activeDays: number;
  /** Longest run of consecutive active days. */
  longestRun: number;
  /** Channels beyond the first one each day: one busy channel is no variety. */
  extraChannels: number;
  /** Different kinds of quest completed. */
  questKinds: number;
}

interface Curve {
  signal: keyof Signals;
  /** Share of the dimension; the weights of a dimension add up to 1. */
  weight: number;
  /** Amount over 28 days that earns half of the weight. */
  half: number;
}

/**
 * Every signal saturates: `half` earns 50%, twice that 75%, three times 87.5%.
 * The first few actions matter most and grinding one counter barely moves the
 * score. A `half` is roughly what a relaxed but regular member does in 28 days.
 */
export const CURVES: Record<Dimension, readonly Curve[]> = {
  connection: [
    { signal: "peopleReached", weight: 0.4, half: 12 },
    { signal: "replies", weight: 0.3, half: 20 },
    { signal: "voiceMinutes", weight: 0.15, half: 90 },
    { signal: "newcomerReplies", weight: 0.15, half: 3 },
  ],
  contribution: [
    // Thanks and newcomers are rare in a small community, so few count much.
    { signal: "replies", weight: 0.4, half: 15 },
    { signal: "thanksReceived", weight: 0.25, half: 1 },
    { signal: "newcomerReplies", weight: 0.15, half: 2 },
    { signal: "dailyAnswers", weight: 0.2, half: 4 },
  ],
  consistency: [
    { signal: "activeDays", weight: 0.7, half: 8 },
    { signal: "longestRun", weight: 0.3, half: 5 },
  ],
  curiosity: [
    { signal: "extraChannels", weight: 0.4, half: 8 },
    { signal: "dailyAnswers", weight: 0.3, half: 6 },
    { signal: "questKinds", weight: 0.3, half: 4 },
  ],
};

/**
 * What the advice for a dimension asks for (`step_*` in `i18n/insights.ts`),
 * with exceptions for members who took the quiz.
 */
const ADVICE: Record<
  Dimension,
  { default: keyof Signals } & Partial<Record<MotivationType, keyof Signals>>
> = {
  connection: {
    default: "replies",
    connector: "peopleReached",
    achiever: "peopleReached",
  },
  contribution: {
    default: "dailyAnswers",
    helper: "newcomerReplies",
    connector: "replies",
    achiever: "replies",
  },
  consistency: { default: "activeDays" },
  curiosity: { default: "extraChannels", achiever: "questKinds" },
};

/** Whether the member already does what the advice would tell them to do. */
function followsAdvice(
  dimension: Dimension,
  signals: Signals,
  motivation: MotivationType | null,
): boolean {
  const advice = ADVICE[dimension];
  const signal = (motivation && advice[motivation]) ?? advice.default;
  const curve = CURVES[dimension].find((curve) => curve.signal === signal);
  return curve !== undefined && signals[signal] >= curve.half;
}

/** The lowest dimension whose advice would be news, null when there is none. */
function chooseFocus(
  scores: Scores,
  signals: Signals,
  motivation: MotivationType | null,
): Dimension | null {
  const news = DIMENSIONS.filter(
    (dimension) =>
      scores[dimension] < HIGH_SCORE &&
      !followsAdvice(dimension, signals, motivation),
  );
  return news.sort((a, b) => scores[a] - scores[b])[0] ?? null;
}

/** 0 at zero, 0.5 at `half`, approaching 1. */
export function saturate(value: number, half: number): number {
  return 1 - 2 ** (-Math.max(0, value) / half);
}

function longestRun(activeDays: readonly string[]): number {
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of [...activeDays].sort()) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return longest;
}

export function collectSignals(
  rows: readonly ActivityDay[],
  quests: readonly CompletedQuest[],
): Signals {
  const sum = (pick: (row: ActivityDay) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  const activeDays = rows.filter(isOwnAction).map((row) => row.day);
  return {
    replies: sum((row) => row.replies),
    peopleReached: sum((row) => row.peopleReached),
    voiceMinutes: sum((row) => row.voiceMinutes),
    newcomerReplies: sum((row) => row.newcomerReplies),
    thanksReceived: sum((row) => row.thanksReceived),
    dailyAnswers: sum((row) => row.dailyAnswers),
    activeDays: activeDays.length,
    longestRun: longestRun(activeDays),
    extraChannels: sum((row) => Math.max(0, row.channelsUsed - 1)),
    questKinds: new Set(quests.map((quest) => quest.questKey)).size,
  };
}

export function scoreSignals(signals: Signals): Scores {
  return Object.fromEntries(
    DIMENSIONS.map((dimension) => [
      dimension,
      Math.round(
        100 *
          CURVES[dimension].reduce(
            (total, { signal, weight, half }) =>
              total + weight * saturate(signals[signal], half),
            0,
          ),
      ),
    ]),
  ) as Scores;
}

export type Trend = "up" | "down" | "same";

export function trendOf(change: number): Trend {
  if (change >= TREND_STEP) return "up";
  if (change <= -TREND_STEP) return "down";
  return "same";
}

/**
 * Weekday (Monday = 0) with the most messages, or null when there is too little
 * data, no single leader, or the lead comes from one unusually busy day.
 */
export function busiestWeekday(rows: readonly ActivityDay[]): number | null {
  const active = rows.filter(isOwnAction);
  if (active.length < MIN_DAYS_FOR_WEEKDAY) return null;
  const messages = Array<number>(7).fill(0);
  const days = Array<number>(7).fill(0);
  for (const row of active) {
    const weekday = weekdayIndex(row.day);
    messages[weekday] += row.messages;
    days[weekday] += 1;
  }
  const most = Math.max(...messages);
  const leader = messages.indexOf(most);
  if (most === 0 || messages.lastIndexOf(most) !== leader) return null;
  return days[leader] >= 2 ? leader : null;
}

export type InsightsReport =
  | { status: "thin"; activeDays: number }
  | {
      status: "ready";
      signals: Signals;
      scores: Scores;
      /** Null when the member's previous window cannot be compared fairly. */
      changes: Scores | null;
      strongest: Dimension;
      /** What the suggestion is about; null when no advice would be news. */
      focus: Dimension | null;
      weekday: number | null;
      veryActive: boolean;
    };

/** First day of the previous window; older rows are not needed. */
export function insightsFrom(today: string): string {
  return addDays(today, 1 - 2 * WINDOW_DAYS);
}

/**
 * `firstDay` is the member's first recorded day ever. A previous window that
 * they (or the bot's records) joined midway would make any trend look like
 * growth, so it is not compared.
 */
export function buildInsights(input: {
  rows: readonly ActivityDay[];
  quests: readonly CompletedQuest[];
  firstDay: string | null;
  today: string;
  motivation: MotivationType | null;
}): InsightsReport {
  const previousStart = insightsFrom(input.today);
  const start = addDays(previousStart, WINDOW_DAYS);
  const inCurrent = ({ day }: { day: string }) =>
    day >= start && day <= input.today;
  const inPrevious = ({ day }: { day: string }) =>
    day >= previousStart && day < start;

  const rows = input.rows.filter(inCurrent);
  const signals = collectSignals(rows, input.quests.filter(inCurrent));
  if (signals.activeDays < MIN_ACTIVE_DAYS) {
    return { status: "thin", activeDays: signals.activeDays };
  }

  const scores = scoreSignals(signals);
  const before = collectSignals(
    input.rows.filter(inPrevious),
    input.quests.filter(inPrevious),
  );
  const comparable =
    before.activeDays >= MIN_ACTIVE_DAYS &&
    input.firstDay !== null &&
    input.firstDay < addDays(previousStart, 7);

  const ranked = [...DIMENSIONS].sort((a, b) => scores[b] - scores[a]);
  return {
    status: "ready",
    signals,
    scores,
    changes: comparable ? difference(scores, scoreSignals(before)) : null,
    strongest: ranked[0],
    focus: chooseFocus(scores, signals, input.motivation),
    weekday: busiestWeekday(rows),
    veryActive: signals.activeDays >= VERY_ACTIVE_DAYS,
  };
}

function difference(now: Scores, before: Scores): Scores {
  return Object.fromEntries(
    DIMENSIONS.map((dimension) => [
      dimension,
      now[dimension] - before[dimension],
    ]),
  ) as Scores;
}
