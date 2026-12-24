import type { Client, EmbedBuilder, Guild } from "discord.js";
import { onceAWeek } from "./onceAWeek.js";
import { scheduleJob } from "./schedule.js";
import { progressBar } from "../domain/bars.js";
import { MIN_GROUP_SIZE } from "../domain/health.js";
import type { RankedScore } from "../domain/leaderboard.js";
import { tLeaderboard } from "../i18n/leaderboard.js";
import type { Lang } from "../i18n/translate.js";
import { mayBeAnswered } from "../services/answers.js";
import { findIntros } from "../services/memberPosts.js";
import { getWeekRecap } from "../services/recap.js";
import type { WeekRecap } from "../services/recap.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable } from "../services/setup.js";
import { findOverlooked, MAX_OVERLOOKED } from "../services/waitingMessages.js";
import type { OverlookedMessage } from "../services/waitingMessages.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { messageUrl } from "../utils/text.js";
import { dayKey } from "../utils/time.js";

const GOAL_IN_SIGHT = 0.7;

const MEDALS = ["🥇", "🥈", "🥉"];

function podiumLines(entries: RankedScore[], lang: Lang): string {
  if (entries.length === 0) return "";
  const places = entries.map(({ discordId, rank, score }) => {
    const value = tLeaderboard(lang, "score_helpers", { score });
    return `${MEDALS[rank - 1]} <@${discordId}> · ${value}`;
  });
  return [...places, `-# ${tLeaderboard(lang, "note_helpers")}`].join("\n");
}

function goalLine(goal: NonNullable<WeekRecap["goal"]>, lang: Lang): string {
  const { total, target, reached } = goal;
  return tLeaderboard(lang, reached ? "recap_goal_done" : "recap_goal_open", {
    total,
    target,
    bar: progressBar(total, target),
  });
}

/** A goal that is out of reach is left out: there is nothing to act on. */
function goalInSight(
  goal: WeekRecap["goal"],
): goal is NonNullable<WeekRecap["goal"]> {
  return goal !== null && goal.total >= goal.target * GOAL_IN_SIGHT;
}

export function recapEmbed(
  recap: WeekRecap,
  /** Links to public messages that nobody has answered. */
  open: string[],
  lang: Lang,
): EmbedBuilder {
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
      value: goalInSight(recap.goal) ? goalLine(recap.goal, lang) : "",
    },
    {
      name: tLeaderboard(lang, "recap_helpers"),
      value: podiumLines(recap.helpers, lang),
    },
    {
      name: tLeaderboard(lang, "recap_question"),
      value: recap.question
        ? tLeaderboard(lang, "recap_question_value", recap.question)
        : "",
    },
    {
      name: tLeaderboard(lang, "recap_open"),
      value:
        open.length > 0
          ? [...open, tLeaderboard(lang, "recap_open_hint")].join("\n")
          : "",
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

/** So many are looked at, each with a request to Discord. */
const MAX_CHECKED = 10;

/**
 * Questions to show everyone as unanswered, without those that somebody may
 * have answered. An introduction is not among them: that nobody has said hello
 * is for the greeters and admins to know.
 */
export async function stillOpen(guild: Guild): Promise<OverlookedMessage[]> {
  const overlooked = await findOverlooked(guild);
  const intros = await findIntros(overlooked);
  const open: OverlookedMessage[] = [];
  const questions = overlooked.filter(
    ({ messageId }) => !intros.has(messageId),
  );
  for (const entry of questions.slice(0, MAX_CHECKED)) {
    if (open.length === MAX_OVERLOOKED) break;
    const channel = await guild.channels
      .fetch(entry.channelId)
      .catch(() => null);
    if (!channel?.isTextBased()) continue;
    if (!(await mayBeAnswered(channel, entry))) open.push(entry);
  }
  return open;
}

async function postWeeklyRecap(client: Client): Promise<boolean> {
  const { leaderboard } = await getChannelIds();
  if (!leaderboard) return false;
  const channel = await fetchSendable(client, leaderboard);
  if (!channel || channel.isDMBased()) {
    logger.warn("weeklyRecap: channel not found or not writable");
    return false;
  }

  const recap = await getWeekRecap(channel.guildId, dayKey());
  if (recap.active < MIN_GROUP_SIZE) {
    logger.info("weeklyRecap: too few active members, skipping");
    return false;
  }
  const open = await stillOpen(channel.guild);
  const links = open.map(
    ({ channelId, messageId }) =>
      `• ${messageUrl(channel.guildId, channelId, messageId)}`,
  );
  await channel.send({
    embeds: [recapEmbed(recap, links, await getLang())],
    allowedMentions: { parse: [] },
  });
  return true;
}

export function startWeeklyRecap(client: Client): void {
  scheduleJob("weeklyRecap", "0 20-23 * * 0", () => runWeeklyRecap(client));
}
