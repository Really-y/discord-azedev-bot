import { emptyCounts, isOwnAction } from "./metrics.js";
import type { MetricCounts } from "./metrics.js";
import { isMotivationType } from "./motivation.js";
import type { MotivationType } from "./motivation.js";
import { addDays, daysBetween } from "../utils/time.js";

/**
 * A member's own activity, compared only with their own previous period and
 * with what they say they enjoy. The four dimensions follow Self-Determination
 * Theory loosely: relatedness (connection), competence (contribution) and
 * autonomy (curiosity), plus rhythm (consistency). They group activity counts;
 * nobody gets a score, because counts of different things cannot be ranked.
 */
export const WINDOW_DAYS = 28;
/** Below this many active days a summary would be noise. */
export const MIN_ACTIVE_DAYS = 5;
/** Below this many messages a share of them says little. */
const MIN_MESSAGES_FOR_SHARE = 10;
/** Two weeks with fewer active days than this are not compared. */
const MIN_ACTIVE_DAYS_A_WEEK = 2;
/** From here on the report mentions that a day off costs nothing. */
export const VERY_ACTIVE_DAYS = 26;
/** A step is kept this long, so that there is time to try it. */
const STEP_DAYS = 7;
/** An older step is no longer asked about. */
const FORGET_STEP_DAYS = WINDOW_DAYS;

export const DIMENSIONS = [
  "connection",
  "contribution",
  "consistency",
  "curiosity",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type ActivityDay = MetricCounts & {
  day: string;
  /** Whoever only met someone that day was not absent. */
  hadCoffee?: boolean;
};

/** What a step can ask for, counted per day. */
const PER_DAY = {
  replies: (row) => row.replies,
  newcomerReplies: (row) => row.newcomerReplies,
  dailyAnswers: (row) => row.dailyAnswers,
  activeDays: (row) => (isOwnAction(row) || row.hadCoffee ? 1 : 0),
  // Channels beyond the first one that day: one busy channel is no variety.
  extraChannels: (row) => Math.max(0, row.channelsUsed - 1),
  questsCompleted: (row) => row.questsCompleted,
} satisfies Record<string, (row: ActivityDay) => number>;
export type StepSignal = keyof typeof PER_DAY;

/** Totals over one window. */
export type Signals = Record<
  | StepSignal
  | "messages"
  | "voiceMinutes"
  | "questionsAnswered"
  | "thanksReceived"
  | "coffeeChats",
  number
>;
export type Signal = keyof Signals;

/**
 * The figures shown for each dimension. None appears twice. Changing channels
 * is left out: it is only used for steps and says little to the member.
 * Whatever is added here must also be named in `consent_body`.
 */
export const FACTS: Record<Dimension, readonly Signal[]> = {
  connection: ["replies", "voiceMinutes", "coffeeChats"],
  contribution: [
    "questionsAnswered",
    "newcomerReplies",
    "thanksReceived",
    "dailyAnswers",
  ],
  consistency: ["activeDays", "questsCompleted"],
  curiosity: [],
};

/**
 * Roughly what a relaxed but regular member does in 28 days. Whoever does this
 * much already follows the advice, so it would be no news to them.
 */
const REGULAR: Record<StepSignal, number> = {
  replies: 15,
  newcomerReplies: 2,
  dailyAnswers: 4,
  activeDays: 8,
  extraChannels: 8,
  questsCompleted: 8,
};
const REGULAR_VOICE_MINUTES = 120;
/** Plain replies may be small talk, so only these count as helping. */
const REGULAR_HELP = 3;

/**
 * What the step for a dimension asks for (`step_*` in `i18n/insights.ts`), with
 * exceptions for members who took the quiz.
 */
const ASKS_FOR: Record<
  Dimension,
  { default: StepSignal } & Partial<Record<MotivationType, StepSignal>>
> = {
  connection: { default: "replies" },
  contribution: {
    default: "dailyAnswers",
    helper: "newcomerReplies",
    connector: "replies",
    achiever: "replies",
  },
  consistency: { default: "activeDays" },
  curiosity: { default: "extraChannels", achiever: "questsCompleted" },
};

/** Where members do what they say they enjoy. */
const ENJOYS: Record<MotivationType, Dimension> = {
  helper: "contribution",
  connector: "connection",
  achiever: "consistency",
  explorer: "curiosity",
};

export interface Step {
  dimension: Dimension;
  motivation: MotivationType | null;
}

/** The part of what is asked for that this server cannot offer right now. */
export interface Possibilities {
  hasDailyQuestion: boolean;
  /** Someone other than the member is new and has already written. */
  hasNewcomers: boolean;
}

function isPossible(
  signal: StepSignal,
  { hasDailyQuestion, hasNewcomers }: Possibilities,
): boolean {
  if (signal === "dailyAnswers") return hasDailyQuestion;
  return signal !== "newcomerReplies" || hasNewcomers;
}

/** A step the member was shown. `base` is what they had done that day already. */
export interface GivenStep extends Step {
  day: string;
  base: number;
}

export function stepSignal({ dimension, motivation }: Step): StepSignal {
  const signals = ASKS_FOR[dimension];
  return (motivation && signals[motivation]) ?? signals.default;
}

export function encodeStep({ dimension, motivation, day, base }: GivenStep) {
  return [dimension, motivation ?? "", day, base].join(":");
}

export function decodeStep(stored: string | null): GivenStep | null {
  const [dimension, motivation, day, base] = (stored ?? "").split(":");
  if (!DIMENSIONS.includes(dimension as Dimension) || !day) return null;
  return {
    dimension: dimension as Dimension,
    motivation: isMotivationType(motivation) ? motivation : null,
    day,
    base: Number(base) || 0,
  };
}

/** Of every 10 messages, how many replied to someone; null when too few. */
export function repliesInTen({ messages, replies }: Signals): number | null {
  if (messages < MIN_MESSAGES_FOR_SHARE) return null;
  return Math.min(10, Math.round((10 * replies) / messages));
}

function withCoffeeDays(
  rows: readonly ActivityDay[],
  coffeeDays: readonly string[],
): ActivityDay[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  for (const day of coffeeDays) {
    const row = byDay.get(day) ?? { ...emptyCounts(), day };
    byDay.set(day, { ...row, hadCoffee: true });
  }
  return [...byDay.values()];
}

export function collectSignals(
  rows: readonly ActivityDay[],
  coffeeDays: readonly string[] = [],
): Signals {
  const sum = (pick: (row: ActivityDay) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  const steps = Object.fromEntries(
    Object.entries(PER_DAY).map(([signal, pick]) => [signal, sum(pick)]),
  ) as Record<StepSignal, number>;
  return {
    ...steps,
    coffeeChats: coffeeDays.length,
    messages: sum((row) => row.messages),
    questionsAnswered: sum((row) => row.questionsAnswered),
    voiceMinutes: sum((row) => row.voiceMinutes),
    thanksReceived: sum((row) => row.thanksReceived),
  };
}

/** How often the member did what a step asked for since they were shown it. */
function countSince(step: GivenStep, rows: readonly ActivityDay[]): number {
  const pick = PER_DAY[stepSignal(step)];
  const total = rows
    .filter(({ day }) => day >= step.day)
    .reduce((sum, row) => sum + pick(row), 0);
  return Math.max(0, total - step.base);
}

/**
 * The step that is furthest from the member's habits. What they say they enjoy
 * comes first: a step they want to take is likelier to be taken.
 */
function chooseStep(
  /** 1 or more = as often as a regular member. */
  practised: (signal: StepSignal) => number,
  motivation: MotivationType | null,
  previous: Dimension | undefined,
  possible: Possibilities,
): Step | null {
  const missing = (step: Step) => practised(stepSignal(step));
  const isEnjoyed = ({ dimension }: Step) =>
    motivation !== null && ENJOYS[motivation] === dimension;
  const news = DIMENSIONS.map((dimension) => ({
    dimension,
    motivation,
  })).filter(
    (step) =>
      step.dimension !== previous &&
      isPossible(stepSignal(step), possible) &&
      missing(step) < 1,
  );
  return (
    news.sort(
      (a, b) =>
        Number(isEnjoyed(b)) - Number(isEnjoyed(a)) || missing(a) - missing(b),
    )[0] ?? null
  );
}

export interface StepProgress {
  step: Step;
  signal: StepSignal;
  count: number;
}

export type InsightsReport =
  | { status: "thin"; activeDays: number }
  | {
      status: "ready";
      /** Days of the window for which there can be records at all. */
      days: number;
      signals: Signals;
      /** Null when the member's previous window cannot be compared fairly. */
      before: Signals | null;
      /** The last two weeks instead, while `before` is not possible yet. */
      weeks: { now: Signals; before: Signals } | null;
      /** Whether they do here what they enjoy; null without a quiz result. */
      doesWhatTheyEnjoy: boolean | null;
      /** Null when no step would be news. */
      step: GivenStep | null;
      /** What came of `step`, or when it is new, of the one before. */
      progress: StepProgress | null;
      isStepNew: boolean;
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
  /** Days on which a Coffee Roulette meeting was confirmed. */
  coffeeDays?: readonly string[];
  firstDay: string | null;
  today: string;
  motivation: MotivationType | null;
  given: GivenStep | null;
  possible: Possibilities;
}): InsightsReport {
  const { firstDay, today, motivation, possible } = input;
  const allDays = withCoffeeDays(input.rows, input.coffeeDays ?? []);
  const previousStart = insightsFrom(today);
  const start = addDays(previousStart, WINDOW_DAYS);

  /** From `from` up to, not including, `to`. */
  const between = (from: string, to: string) =>
    collectSignals(
      allDays.filter(({ day }) => day >= from && day < to),
      input.coffeeDays?.filter((day) => day >= from && day < to),
    );
  const tomorrow = addDays(today, 1);
  const rows = allDays.filter(({ day }) => day >= start && day <= today);
  const signals = between(start, tomorrow);
  if (signals.activeDays < MIN_ACTIVE_DAYS) {
    return { status: "thin", activeDays: signals.activeDays };
  }

  const before = between(previousStart, start);
  const comparable =
    before.activeDays >= MIN_ACTIVE_DAYS &&
    firstDay !== null &&
    firstDay <= previousStart;

  // Until yesterday: with today they would look quieter every morning.
  const thisWeek = addDays(today, -7);
  const lastWeek = addDays(today, -14);
  const weeks = {
    now: between(thisWeek, today),
    before: between(lastWeek, thisWeek),
  };
  const areWeeksComparable =
    !comparable &&
    firstDay !== null &&
    firstDay <= lastWeek &&
    weeks.now.activeDays >= MIN_ACTIVE_DAYS_A_WEEK &&
    weeks.before.activeDays >= MIN_ACTIVE_DAYS_A_WEEK;

  const days = Math.min(WINDOW_DAYS, daysBetween(firstDay ?? start, today) + 1);
  const share = days / WINDOW_DAYS;
  const practised = (signal: StepSignal) => {
    const usual = signals[signal] / (REGULAR[signal] * share);
    // People who meet in voice are in touch without writing.
    return signal === "replies"
      ? Math.max(usual, signals.voiceMinutes / (REGULAR_VOICE_MINUTES * share))
      : usual;
  };

  const enjoyed = {
    helper: () =>
      (signals.questionsAnswered + signals.newcomerReplies) /
      (REGULAR_HELP * share),
    connector: () => practised("replies"),
    achiever: () => practised("questsCompleted"),
    explorer: () => practised("extraChannels"),
  } satisfies Record<MotivationType, () => number>;

  const age = input.given ? daysBetween(input.given.day, today) : Infinity;
  const isRecent = age < STEP_DAYS;
  // A step for another quiz result, replaced before there was time to try it,
  // is no "last time". One from long ago is not either.
  const isOutdated = isRecent
    ? input.given?.motivation !== motivation
    : age > FORGET_STEP_DAYS;
  const given = isOutdated ? null : input.given;
  const isKept = given !== null && isRecent;
  const step = isKept
    ? given
    : giveStep(
        chooseStep(practised, motivation, given?.dimension, possible),
        rows,
        today,
      );
  return {
    status: "ready",
    days,
    signals,
    before: comparable ? before : null,
    weeks: areWeeksComparable ? weeks : null,
    doesWhatTheyEnjoy: motivation && enjoyed[motivation]() >= 1,
    step,
    progress: given
      ? {
          step: given,
          signal: stepSignal(given),
          count: countSince(given, allDays),
        }
      : null,
    isStepNew: !isKept,
    veryActive: signals.activeDays >= VERY_ACTIVE_DAYS,
  };
}

function giveStep(
  step: Step | null,
  rows: readonly ActivityDay[],
  today: string,
): GivenStep | null {
  if (!step) return null;
  const row = rows.find(({ day }) => day === today);
  const base = row ? PER_DAY[stepSignal(step)](row) : 0;
  return { ...step, day: today, base };
}
