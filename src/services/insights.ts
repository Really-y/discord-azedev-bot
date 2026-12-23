import { generateText } from "./ai.js";
import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { buildInsights, DIMENSIONS, insightsFrom } from "../domain/insights.js";
import type { InsightsReport, Scores } from "../domain/insights.js";
import { isMotivationType } from "../domain/motivation.js";
import type { MotivationType } from "../domain/motivation.js";
import type { Lang } from "../i18n/translate.js";
import { dayKey } from "../utils/time.js";

const REFLECTION_COOLDOWN_MS = 60 * 60 * 1000;
const MAX_REFLECTION_LENGTH = 900;

export type InsightsResult =
  | { access: "opted_out" }
  | { access: "no_consent" }
  | {
      access: "ok";
      report: InsightsReport;
      motivation: MotivationType | null;
      streakFreezes: number;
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
    data: { insightsConsentAt: null },
  });
}

/** The member's own report. Reads activity only after consent. */
export async function loadInsights(discordId: string): Promise<InsightsResult> {
  const user = await db.user.findUnique({ where: { discordId } });
  if (user?.trackingOptOut) return { access: "opted_out" };
  if (!user?.insightsConsentAt) return { access: "no_consent" };

  const today = dayKey();
  const userId = user.id;
  const day = { gte: insightsFrom(today) };
  const [rows, quests, first] = await Promise.all([
    db.dailyActivity.findMany({ where: { userId, day } }),
    db.userQuest.findMany({
      where: { userId, day, completedAt: { not: null } },
      select: { day: true, questKey: true },
    }),
    db.dailyActivity.aggregate({ where: { userId }, _min: { day: true } }),
  ]);
  return {
    access: "ok",
    report: buildInsights({ rows, quests, firstDay: first._min.day, today }),
    motivation: isMotivationType(user.motivationType)
      ? user.motivationType
      : null,
    streakFreezes: user.streakFreezes,
  };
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

/** Contains the scores and nothing else about the member. */
export function reflectionPrompt(
  scores: Scores,
  changes: Scores | null,
): string {
  const lines = DIMENSIONS.map((dimension) => {
    const change = changes ? `, change ${changes[dimension]}` : "";
    return `${dimension}: ${scores[dimension]}${change}`;
  });
  return [
    "Four activity scores (0-100) of one member of an online developer community, for the last 28 days. A change is versus their own previous 28 days.",
    lines.join("\n"),
    "connection = replies and voice chat; contribution = helping and being thanked; consistency = active days; curiosity = variety of channels and activities.",
    "Write 2-3 short sentences addressed to the member informally (Azerbaijani: sən). Say what pattern the numbers show and name one small thing they could try.",
    "Do not guess mood, personality, health, motives or reasons. Do not compare with other people. Do not praise, blame or pressure. A drop is neutral. No greeting, no lists, no headings.",
  ].join("\n\n");
}

/** Null when no AI provider answers; the caller shows a fixed text instead. */
export async function generateReflection(
  scores: Scores,
  changes: Scores | null,
  lang: Lang,
): Promise<string | null> {
  const text = await generateText(reflectionPrompt(scores, changes), lang);
  return text ? text.slice(0, MAX_REFLECTION_LENGTH) : null;
}
