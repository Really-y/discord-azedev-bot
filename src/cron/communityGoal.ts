import type { Client, Message, SendableChannels } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { canStartGoal, GOAL_REWARD } from "../domain/communityGoal.js";
import { tGoal } from "../i18n/goal.js";
import type { Lang } from "../i18n/translate.js";
import { applyLevelRoles } from "../services/celebrations.js";
import {
  claimCompletion,
  ensureGoal,
  getGoalStatus,
  goalEmbed,
  releaseCompletion,
  rewardContributors,
  saveGoalMessage,
} from "../services/communityGoal.js";
import type { GoalStatus } from "../services/communityGoal.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable, fetchTextChannel } from "../services/setup.js";
import { brandEmbed } from "../utils/embedBuilder.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";
import { addDays, dayKey, localHour, weekdayIndex } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

/** Until Thursday, last week's goal can still be completed and paid. */
const SETTLE_UNTIL_WEEKDAY = 3;

/** Text last shown per week, so an unchanged message is not edited hourly. */
const shown = new Map<string, string>();

async function findMessage(
  client: Client,
  { goal }: GoalStatus,
): Promise<Message | null> {
  if (!goal.channelId || !goal.messageId) return null;
  const channel = await fetchTextChannel(client, goal.channelId);
  return channel?.messages.fetch(goal.messageId).catch(() => null) ?? null;
}

async function showProgress(
  client: Client,
  channel: SendableChannels,
  status: GoalStatus,
  lang: Lang,
): Promise<void> {
  const { goal } = status;
  const embed = goalEmbed(status, lang);
  const text = JSON.stringify([embed.data.title, embed.data.description]);

  const isOver = goal.endDay < dayKey();
  const hasMoved = goal.channelId !== channel.id && !isOver;
  if (goal.messageId && !hasMoved) {
    if (shown.get(goal.week) === text) return;
    const message = await findMessage(client, status);
    // One an admin deleted stays deleted; /goal still shows the progress.
    if (!message) return;
    await message.edit({ embeds: [embed] });
  } else {
    if (isOver) return;
    const message = await channel.send({
      embeds: [embed],
      allowedMentions: { parse: [] },
    });
    await saveGoalMessage(goal.week, channel.id, message.id);
    // The one in the previous channel would never change again.
    const old = await findMessage(client, status);
    await old?.delete().catch(() => undefined);
  }
  shown.set(goal.week, text);
}

async function celebrateGoal(
  channel: SendableChannels,
  { goal, total, contributions }: GoalStatus,
  lang: Lang,
): Promise<void> {
  const isOver = goal.endDay < dayKey();
  const embed = brandEmbed(
    tGoal(lang, "celebration_title"),
    tGoal(lang, isOver ? "celebration_late" : "celebration", {
      total,
      target: goal.target,
      contributors: contributions.length,
      ...GOAL_REWARD,
    }),
  );
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function posted(post: () => Promise<void>): Promise<boolean> {
  try {
    await post();
    return true;
  } catch (error) {
    logger.error("Could not post community goal", {
      error: errorText(error),
    });
    return false;
  }
}

async function updateGoal(
  client: Client,
  channel: SendableChannels,
  day: string,
  lang: Lang,
): Promise<void> {
  let status = await getGoalStatus(day);
  if (!status) return;

  const completedNow = await claimCompletion(status);
  if (completedNow) status = (await getGoalStatus(day)) ?? status;

  // A failed post must not stop the celebration or the rewards.
  const latest = status;
  await posted(() => showProgress(client, channel, latest, lang));
  const celebrated =
    !completedNow || (await posted(() => celebrateGoal(channel, latest, lang)));

  if (!latest.goal.completedAt) return;
  if (!celebrated) await releaseCompletion(latest.goal.week);
  for (const { discordId, events } of await rewardContributors(latest)) {
    if (!channel.isDMBased()) {
      await applyLevelRoles(channel.guild, discordId, events);
    }
  }
}

/** Opens the week's goal when it is due and brings its message up to date. */
export function runCommunityGoal(client: Client): Promise<void> {
  return withLock("community-goal", async () => {
    const { community } = await getChannelIds();
    if (!community) return;
    const channel = await fetchSendable(client, community);
    if (!channel) {
      logger.warn("communityGoal: channel not found or not writable");
      return;
    }

    const lang = await getLang();
    const today = dayKey();
    // Whatever happened after the last run on Sunday still counts, also when
    // the bot was offline at the turn of the week.
    if (weekdayIndex(today) <= SETTLE_UNTIL_WEEKDAY) {
      await updateGoal(client, channel, addDays(today, -7), lang);
    }
    if (canStartGoal(today, localHour())) await ensureGoal(today);
    await updateGoal(client, channel, today, lang);
  });
}

/** Half past every hour, which includes Monday 10:30 when a new goal opens. */
export function startCommunityGoal(client: Client): void {
  scheduleJob("communityGoal", "30 * * * *", () => runCommunityGoal(client));
}
