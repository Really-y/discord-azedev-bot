import type { Client, EmbedBuilder } from "discord.js";
import { onceAWeek } from "./onceAWeek.js";
import { scheduleJob } from "./schedule.js";
import { progressBar } from "../domain/bars.js";
import { MIN_GROUP_SIZE } from "../domain/health.js";
import type { RankedScore } from "../domain/leaderboard.js";
import { tLeaderboard } from "../i18n/leaderboard.js";
import type { Lang } from "../i18n/translate.js";
import { getWeekRecap } from "../services/recap.js";
import type { WeekRecap } from "../services/recap.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable } from "../services/setup.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { dayKey } from "../utils/time.js";

const MEDALS = ["🥇", "🥈", "🥉"];

function podium(
  entries: RankedScore[],
  category: "points" | "helpers",
  lang: Lang,
): string {
  return entries
    .map(({ discordId, rank, score }) => {
      const value = tLeaderboard(lang, `score_${category}`, { score });
      return `${MEDALS[rank - 1]} <@${discordId}> · ${value}`;
    })
    .join("\n");
}

function goalLine(goal: NonNullable<WeekRecap["goal"]>, lang: Lang): string {
  const { total, target, reached } = goal;
  return tLeaderboard(lang, reached ? "recap_goal_done" : "recap_goal_open", {
    total,
    target,
    bar: progressBar(total, target),
  });
}

export function recapEmbed(recap: WeekRecap, lang: Lang): EmbedBuilder {
  const together = [
    recap.thanks > 0 &&
      tLeaderboard(lang, "recap_thanks", { count: recap.thanks }),
    recap.answers > 0 &&
      tLeaderboard(lang, "recap_answers", { count: recap.answers }),
    recap.newcomers > 0 &&
      tLeaderboard(lang, "recap_newcomers", { count: recap.newcomers }),
  ].filter((line) => line !== false);

  const fields = [
    { name: tLeaderboard(lang, "recap_together"), value: together.join("\n") },
    {
      name: tLeaderboard(lang, "recap_goal"),
      value: recap.goal ? goalLine(recap.goal, lang) : "",
    },
    {
      name: tLeaderboard(lang, "recap_helpers"),
      value: podium(recap.helpers, "helpers", lang),
    },
    {
      name: tLeaderboard(lang, "recap_improved"),
      value: recap.improved
        ? tLeaderboard(lang, "recap_improved_value", {
            user: `<@${recap.improved}>`,
          })
        : "",
    },
    {
      name: tLeaderboard(lang, "recap_top"),
      value: podium(recap.top, "points", lang),
    },
  ];
  return brandEmbed(
    tLeaderboard(lang, "recap_title"),
    tLeaderboard(lang, "recap_intro", { active: recap.active }),
  )
    .addFields(fields.filter(({ value }) => value !== ""))
    .setFooter({ text: tLeaderboard(lang, "recap_footer") });
}

export function runWeeklyRecap(client: Client): Promise<void> {
  return onceAWeek("weeklyRecap", () => postWeeklyRecap(client));
}

async function postWeeklyRecap(client: Client): Promise<boolean> {
  const { leaderboard } = await getChannelIds();
  if (!leaderboard) return false;
  const channel = await fetchSendable(client, leaderboard);
  if (!channel) {
    logger.warn("weeklyRecap: channel not found or not writable");
    return false;
  }

  const recap = await getWeekRecap(dayKey());
  if (recap.active < MIN_GROUP_SIZE) {
    logger.info("weeklyRecap: too few active members, skipping");
    return false;
  }
  await channel.send({
    embeds: [recapEmbed(recap, await getLang())],
    allowedMentions: { parse: [] },
  });
  return true;
}

export function startWeeklyRecap(client: Client): void {
  scheduleJob("weeklyRecap", "0 20-23 * * 0", () => runWeeklyRecap(client));
}
