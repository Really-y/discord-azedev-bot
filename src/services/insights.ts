import { generateText } from "./ai.js";
import { db } from "./database.js";
import { getUnanswered } from "./dailyQuestion.js";
import { ensureUser } from "./points.js";
import { whatIsPossible } from "./questFit.js";
import {
  FACTS,
  buildInsights,
  decodeStep,
  encodeStep,
  insightsFrom,
} from "../domain/insights.js";
import type {
  InsightsReport,
  Possibilities,
  Signal,
  Signals,
} from "../domain/insights.js";
import { isMotivationType } from "../domain/motivation.js";
import type { MotivationType } from "../domain/motivation.js";
import type { Lang } from "../i18n/translate.js";
import { dayKey, dayKeyToDate } from "../utils/time.js";

const REFLECTION_COOLDOWN_MS = 60 * 60 * 1000;
const MAX_REFLECTION_LENGTH = 900;

export type ReadyReport = Extract<InsightsReport, { status: "ready" }>;

export type InsightsResult =
  | { access: "opted_out" }
  | { access: "no_consent" }
  | {
      access: "ok";
      report: InsightsReport;
      motivation: MotivationType | null;
      possible: Possibilities;
    };

export async function giveInsightsConsent(
  discordId: string,
  username: string,
): Promise<void> {
  await ensureUser(discordId, username);
  await db.user.updateMany({
    where: { discordId, insightsConsentAt: null },
    data: { insightsConsentAt: new Date() },
  });
}

export async function withdrawInsightsConsent(
  discordId: string,
): Promise<void> {
  await db.user.updateMany({
    where: { discordId },
    data: { insightsConsentAt: null, insightsStep: null },
  });
}

/**
 * The member's own report. Reads activity only after consent. A new step is
 * remembered only when the member is about to see it (`isShown`).
 */
export async function loadInsights(
  discordId: string,
  { isShown = false } = {},
): Promise<InsightsResult> {
  const user = await db.user.findUnique({ where: { discordId } });
  if (user?.trackingOptOut) return { access: "opted_out" };
  if (!user?.insightsConsentAt) return { access: "no_consent" };

  const today = dayKey();
  const userId = user.id;
  const [rows, coffee, first, fit, question] = await Promise.all([
    db.dailyActivity.findMany({
      where: { userId, day: { gte: insightsFrom(today) } },
    }),
    db.coffeePair.findMany({
      where: {
        completedAt: { gte: dayKeyToDate(insightsFrom(today)) },
        OR: [{ user1Id: userId }, { user2Id: userId }],
      },
      select: { completedAt: true },
    }),
    db.dailyActivity.aggregate({ where: { userId }, _min: { day: true } }),
    whatIsPossible(userId, today),
    getUnanswered(discordId),
  ]);
  // Nothing to answer today, or answered already: another step fits better.
  const possible = { ...fit, hasDailyQuestion: question !== null };
  const motivation = isMotivationType(user.motivationType)
    ? user.motivationType
    : null;
  const report = buildInsights({
    rows,
    coffeeDays: coffee.flatMap(({ completedAt }) =>
      completedAt ? [dayKey(completedAt)] : [],
    ),
    firstDay: first._min.day,
    today,
    motivation,
    given: decodeStep(user.insightsStep),
    possible,
  });
  // Without a new step the last one stays, so that it is not given again.
  if (isShown && report.status === "ready" && report.isStepNew && report.step) {
    // Not when consent was withdrawn in the meantime.
    await db.user.updateMany({
      where: { id: userId, insightsConsentAt: { not: null } },
      data: { insightsStep: encodeStep(report.step) },
    });
  }
  return { access: "ok", report, motivation, possible };
}

/** In memory: after a restart the worst case is one early extra AI call. */
const reflectedAt = new Map<string, number>();

/** Reserves the hourly reflection. Returns the minutes left, 0 when reserved. */
export function claimReflection(discordId: string): number {
  const now = Date.now();
  const readyAt =
    (reflectedAt.get(discordId) ?? -Infinity) + REFLECTION_COOLDOWN_MS;
  if (now < readyAt) return Math.ceil((readyAt - now) / 60_000);
  reflectedAt.set(discordId, now);
  return 0;
}

/**
 * Contains the counts of the report and nothing else about the member. Earlier
 * counts are left out: they differ by chance alone, and an AI that sees two
 * numbers tells a story about them.
 */
function reflectionPrompt(signals: Signals, days: number): string {
  const lines = Object.values(FACTS)
    .flat()
    .map((signal) => `${AI_NAMES[signal]}: ${signals[signal]}`);
  return [
    `Activity counts of one member of an online developer community over the last ${days} days.`,
    lines.join("\n"),
    "Write 2-3 short sentences addressed to the member informally (Azerbaijani: sən). Name one or two concrete numbers, say what they show about how this person takes part, and suggest one small thing they could try this week.",
    "Do not guess mood, personality, health, motives or reasons. Do not compare with other people. Do not praise, blame or pressure. No greeting, no lists, no headings.",
  ].join("\n\n");
}

const AI_NAMES: Record<Signal, string> = {
  activeDays: "active days",
  replies: "replies to others",
  newcomerReplies: "replies to newcomers",
  thanksReceived: "thanks received",
  dailyAnswers: "answers to the daily question",
  voiceMinutes: "minutes in voice channels",
  messages: "messages",
  questionsAnswered: "questions of others answered that had been waiting",
  coffeeChats: "one-to-one coffee meetings",
  extraChannels: "times they moved on to another channel the same day",
  questsCompleted: "small daily quests completed",
};

/** Null when no AI provider answers; the caller says so instead. */
export async function generateReflection(
  { signals, days }: ReadyReport,
  lang: Lang,
): Promise<string | null> {
  const text = await generateText(reflectionPrompt(signals, days), lang);
  return text ? text.slice(0, MAX_REFLECTION_LENGTH) : null;
}
