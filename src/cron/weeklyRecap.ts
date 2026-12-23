import type { Client, EmbedBuilder } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { progressBar } from "../domain/bars.js";
import type { RankedScore } from "../domain/leaderboard.js";
import { tLeaderboard } from "../i18n/leaderboard.js";
import type { Lang } from "../i18n/translate.js";
import { getWeekRecap } from "../services/recap.js";
import type { WeekRecap } from "../services/recap.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable } from "../services/setup.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { dayKey, isoWeek } from "../utils/time.js";

const MIN_ACTIVE_MEMBERS = 3;
const MEDALS = ["🥇", "🥈", "🥉"];

let postedWeek = "";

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

export async function postWeeklyRecap(client: Client): Promise<void> {
  const today = dayKey();
  const week = isoWeek(today);
  if (postedWeek === week) return;

  const { leaderboard } = await getChannelIds();
  if (!leaderboard) return;
  const channel = await fetchSendable(client, leaderboard);
  if (!channel) {
    logger.warn("weeklyRecap: channel not found or not writable");
    return;
  }

  const recap = await getWeekRecap(today);
  if (recap.active < MIN_ACTIVE_MEMBERS) {
    logger.info("weeklyRecap: too few active members, skipping");
    return;
  }
  await channel.send({
    embeds: [recapEmbed(recap, await getLang())],
    allowedMentions: { parse: [] },
  });
  postedWeek = week;
}

export function startWeeklyRecap(client: Client): void {
  scheduleJob("weeklyRecap", "0 20 * * 0", () => postWeeklyRecap(client));
}
