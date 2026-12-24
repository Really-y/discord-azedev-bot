import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RESTJSONErrorCodes,
} from "discord.js";
import type { Client, EmbedBuilder } from "discord.js";
import type { Prisma } from "@prisma/client";
import { getOpenQuestion, mostAnswered } from "./dailyQuestion.js";
import { db, VISIBLE_MEMBER } from "./database.js";
import { disableReminders } from "./memberData.js";
import { getLang } from "./settings.js";
import {
  MAX_REMINDERS_PER_ABSENCE,
  pickReminderTopic,
  reminderWindow,
} from "../domain/reengagement.js";
import type { PostedItem, ReminderTopic } from "../domain/reengagement.js";
import { tReengagement } from "../i18n/reengagement.js";
import type { Lang } from "../i18n/translate.js";
import { infoEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { wasNotSent } from "../utils/outage.js";
import { addDays, dayKey } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

/** Spacing between DMs. Discord flags bots that open many of them at once. */
const SEND_DELAY_MS = 3_000;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function dueMembers(now: Date): Prisma.UserWhereInput {
  const { activeSince, inactiveSince, remindedBefore } = reminderWindow(now);
  return {
    ...VISIBLE_MEMBER,
    dmOptIn: true,
    lastActive: { gte: activeSince, lte: inactiveSince },
    reminderCount: { lt: MAX_REMINDERS_PER_ABSENCE },
    OR: [{ lastReminderAt: null }, { lastReminderAt: { lte: remindedBefore } }],
  };
}

/** Where a post can be opened, or null when its channel is gone. */
async function locate(
  client: Client,
  post: { channelId: string | null; messageId: string | null } | null,
): Promise<PostedItem | null> {
  if (!post?.channelId || !post.messageId) return null;
  const channel = await client.channels.fetch(post.channelId).catch(() => null);
  if (!channel || !("guildId" in channel) || !channel.guildId) return null;
  return {
    guildId: channel.guildId,
    channelId: post.channelId,
    messageId: post.messageId,
  };
}

type Topics = Parameters<typeof pickReminderTopic>[0];

async function findTopics(client: Client): Promise<Topics> {
  const today = dayKey();
  const [question, best, goal] = await Promise.all([
    getOpenQuestion(),
    mostAnswered(addDays(today, -7), addDays(today, -1)),
    db.communityGoal.findFirst({
      where: {
        startDay: { lte: today },
        endDay: { gte: today },
        completedAt: null,
      },
    }),
  ]);
  const questionPost = await locate(client, question);
  const bestPost = await locate(client, best?.question ?? null);
  return {
    question:
      question && questionPost
        ? { ...questionPost, text: question.question }
        : null,
    read:
      best && bestPost
        ? { ...bestPost, text: best.question.question, answers: best.answers }
        : null,
    goal: await locate(client, goal),
  };
}

function reminderMessage(
  topic: ReminderTopic,
  lang: Lang,
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  const embed = infoEmbed(
    tReengagement(lang, `${topic.kind}_title`),
    tReengagement(lang, `${topic.kind}_body`, { ...topic }),
  ).setFooter({ text: tReengagement(lang, "why") });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setURL(topic.url)
      .setLabel(tReengagement(lang, `${topic.kind}_button`)),
    new ButtonBuilder()
      .setStyle(ButtonStyle.Secondary)
      .setCustomId("prefs:dmoff")
      .setLabel(tReengagement(lang, "stop_button")),
  );
  return { embeds: [embed], components: [row] };
}

function isDmClosed(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser
  );
}

/** Sends the reminders that are due now and returns how many arrived. */
export async function sendReminders(
  client: Client,
  wait: (ms: number) => Promise<void> = pause,
): Promise<number> {
  const members = await db.user.findMany({
    where: dueMembers(new Date()),
    select: { discordId: true, reminderCount: true, lastReminderAt: true },
  });
  if (members.length === 0) return 0;
  const [topics, lang] = await Promise.all([findTopics(client), getLang()]);

  let sent = 0;
  for (const { discordId, reminderCount, lastReminderAt } of members) {
    const isLast = reminderCount === MAX_REMINDERS_PER_ABSENCE - 1;
    const topic = pickReminderTopic(topics, isLast);
    if (!topic) continue;
    // Same conditions again: they may have returned or opted out meanwhile.
    const claimed = await db.user.updateMany({
      where: { ...dueMembers(new Date()), discordId },
      data: { reminderCount: { increment: 1 }, lastReminderAt: new Date() },
    });
    if (claimed.count === 0) continue;
    try {
      const user = await client.users.fetch(discordId);
      await user.send(reminderMessage(topic, lang));
      sent += 1;
    } catch (error) {
      if (isDmClosed(error)) await disableReminders(discordId);
      if (wasNotSent(error)) {
        // It did not arrive, so it does not use up one of the few reminders.
        await db.user.updateMany({
          where: { discordId, reminderCount: reminderCount + 1 },
          data: { reminderCount, lastReminderAt },
        });
      }
      logger.warn("Could not send reminder", {
        error: errorText(error),
      });
    }
    await wait(SEND_DELAY_MS);
  }
  return sent;
}
