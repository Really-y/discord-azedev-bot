import type { Guild } from "discord.js";
import { db } from "./database.js";
import { syncRoles } from "./gamification.js";
import type { ProgressEvent } from "./progress.js";
import type { AchievementKey } from "../domain/achievements.js";
import type { QuestKey } from "../domain/quests.js";
import { tAchievement } from "../i18n/achievements.js";
import { ordinalSuffix } from "../i18n/ordinal.js";
import { tProgress } from "../i18n/progress.js";
import { tQuest } from "../i18n/quests.js";
import type { Lang } from "../i18n/translate.js";
import { ROLE_THRESHOLDS } from "../utils/constants.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

/** One line per event, for private replies where the member asked for it. */
export function progressLines(events: ProgressEvent[], lang: Lang): string[] {
  return events.flatMap((event): string[] => {
    switch (event.type) {
      case "level_up":
        return [
          tProgress(lang, "level_up", {
            level: event.level,
            suffix: ordinalSuffix(event.level),
          }),
        ];
      case "streak": {
        const key = event.milestone
          ? "streak_milestone"
          : (`streak_${event.outcome}` as const);
        return [
          tProgress(lang, key, { weeks: event.weeks, points: event.points }),
        ];
      }
      case "quest":
        return [
          tProgress(lang, "quest", {
            name: tQuest(lang, event.key as QuestKey),
            points: event.points,
          }),
        ];
      case "all_quests":
        return [tProgress(lang, "all_quests", { points: event.points })];
      case "achievement":
        return [
          tProgress(lang, "achievement", {
            emoji: event.emoji,
            name: tAchievement(lang, event.key as AchievementKey),
            points: event.points,
          }),
        ];
    }
  });
}

/**
 * Achievements that say something about helping others. Those for welcoming
 * newcomers stay out: under a first hello it would look as if it was said for
 * the points.
 */
const PUBLIC_ACHIEVEMENTS: readonly string[] = [
  "helping_hand",
  "mentor",
] satisfies AchievementKey[];

const ROLE_LEVELS: readonly number[] = Object.values(ROLE_THRESHOLDS);

/**
 * Events that matter to others: a new role, or help given. Everything else is
 * visible in /profile. In a small server, announcing every step would make the
 * bot the loudest member.
 */
export function publicEvents(events: ProgressEvent[]): ProgressEvent[] {
  return events.filter(
    (event) =>
      (event.type === "level_up" && ROLE_LEVELS.includes(event.level)) ||
      (event.type === "achievement" && PUBLIC_ACHIEVEMENTS.includes(event.key)),
  );
}

/**
 * Applies level roles. Call after every `track` that may award XP. Returns the
 * role the member has for a new level.
 */
export async function applyLevelRoles(
  guild: Guild,
  discordId: string,
  events: ProgressEvent[],
): Promise<string | null> {
  const levelUp = events.find((event) => event.type === "level_up");
  return levelUp ? syncRoles(guild, discordId, levelUp.level) : null;
}

/** What the member is congratulated on. */
function celebrationTitle(
  discordId: string,
  events: ProgressEvent[],
  role: string | null,
  lang: Lang,
): string {
  const user = `<@${discordId}>`;
  if (!events.some(({ type }) => type === "level_up")) {
    return tProgress(lang, "celebration_help", { user });
  }
  // They may not have it yet: the rules are not accepted, or it is out of reach.
  return role
    ? tProgress(lang, "celebration_role", { user, role: `<@&${role}>` })
    : tProgress(lang, "celebration_level", { user });
}

/** Applies roles and posts milestones in `channel` without pinging anyone. */
export async function celebrate(
  guild: Guild,
  channel: { send: (options: object) => Promise<unknown> },
  discordId: string,
  events: ProgressEvent[],
  lang: Lang,
): Promise<void> {
  const role = await applyLevelRoles(guild, discordId, events);
  const visible = publicEvents(events);
  if (visible.length === 0) return;

  const user = await db.user.findUnique({
    where: { discordId },
    select: { levelUpNotices: true },
  });
  if (!user?.levelUpNotices) return;

  const embed = brandEmbed(
    "🎉",
    [
      celebrationTitle(discordId, visible, role, lang),
      ...progressLines(visible, lang),
    ].join("\n"),
  );
  try {
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  } catch (error) {
    logger.warn("Could not post celebration", {
      error: errorText(error),
    });
  }
}
