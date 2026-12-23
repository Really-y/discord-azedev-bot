import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} from "discord.js";
import type { Client, GuildTextBasedChannel } from "discord.js";
import type { Prisma } from "@prisma/client";
import { db } from "./database.js";
import { findMemberPost, noteMemberPost } from "./memberPosts.js";
import { getLang } from "./settings.js";
import {
  chooseHelpers,
  parseTopics,
  TOPIC_EMOJI,
} from "../domain/helpTopics.js";
import type { Helper, HelpTopic } from "../domain/helpTopics.js";
import { tHelpers } from "../i18n/helpers.js";
import type { Lang } from "../i18n/translate.js";
import { logger } from "../utils/logger.js";
import { localHour } from "../utils/time.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Most questions are answered by then without anyone being asked. */
const MIN_WAIT_MS = HOUR_MS;
const MAX_WAIT_MS = 2 * DAY_MS;
/** Someone who offered help and then went quiet should not be called back. */
const RECENTLY_ACTIVE_MS = 14 * DAY_MS;

const DAY_STARTS_AT = 9;
const DAY_ENDS_AT = 22;

export function topicLabel(topic: HelpTopic, lang: Lang): string {
  return `${TOPIC_EMOJI[topic]} ${tHelpers(lang, `topic_${topic}`)}`;
}

type Question = Prisma.WaitingMessageGetPayload<{
  include: { user: { select: { discordId: true } } };
}>;

/** Null when nobody can or should write there any more. */
async function findChannel(
  client: Client,
  channelId: string,
): Promise<GuildTextBasedChannel | null> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return null;
  if (channel.isThread() && (channel.archived || channel.locked)) return null;
  return channel;
}

/** Members who offered help, were not asked today and can read the channel. */
async function availableHelpers(
  channel: GuildTextBasedChannel,
  authorId: string,
): Promise<(Helper & { discordId: string })[]> {
  const now = Date.now();
  const users = await db.user.findMany({
    where: {
      id: { not: authorId },
      helpTopics: { not: null },
      trackingOptOut: false,
      leftAt: null,
      lastActive: { gte: new Date(now - RECENTLY_ACTIVE_MS) },
      OR: [
        { helpAskedAt: null },
        { helpAskedAt: { lte: new Date(now - DAY_MS) } },
      ],
    },
    select: { id: true, discordId: true, helpTopics: true, helpAskedAt: true },
  });
  return users
    .filter(({ discordId }) => {
      const member = channel.guild.members.cache.get(discordId);
      return (
        member &&
        channel.permissionsFor(member).has(PermissionFlagsBits.ViewChannel)
      );
    })
    .map(({ helpTopics, helpAskedAt, ...user }) => ({
      ...user,
      topics: parseTopics(helpTopics),
      askedAt: helpAskedAt,
    }));
}

async function askHelpers(client: Client, question: Question): Promise<void> {
  const channel = await findChannel(client, question.channelId);
  if (!channel) return;
  const topics = parseTopics(question.topics);
  const helpers = chooseHelpers(
    topics,
    await availableHelpers(channel, question.userId),
  );
  // Tried again later: someone may offer help or be free tomorrow.
  if (helpers.length === 0) return;

  const askedAt = new Date();
  const { messageId, channelId, userId, user } = question;
  // With the earlier parts of a question that was split over several messages.
  const claimed = await db.waitingMessage.updateMany({
    where: { channelId, userId, askedAt: null },
    data: { askedAt },
  });
  if (claimed.count === 0) return;

  const lang = await getLang();
  const joinButton = new ButtonBuilder()
    .setCustomId("prefs:open")
    .setLabel(tHelpers(lang, "join"))
    .setStyle(ButtonStyle.Secondary);
  const isIntro = (await findMemberPost(messageId))?.kind === "intro";
  const { id } = await channel.send({
    content: tHelpers(lang, isIntro ? "ask_intro" : "ask", {
      user: `<@${user.discordId}>`,
      helpers: helpers.map(({ discordId }) => `<@${discordId}>`).join(", "),
      topics: topics.map((topic) => topicLabel(topic, lang)).join(", "),
    }),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(joinButton),
    ],
    reply: { messageReference: messageId, failIfNotExists: true },
    allowedMentions: {
      users: helpers.map(({ discordId }) => discordId),
      repliedUser: false,
    },
  });
  // Helpers may reply to this message instead of the question.
  await noteMemberPost(user.discordId, id, "question");
  await db.user.updateMany({
    where: { id: { in: helpers.map(({ id }) => id) } },
    data: { helpAskedAt: askedAt },
  });
}

/** The latest question of each member in each channel, once it is due. */
async function dueQuestions(): Promise<Question[]> {
  const now = Date.now();
  const questions = await db.waitingMessage.findMany({
    where: {
      topics: { not: null },
      askedAt: null,
      createdAt: { gte: new Date(now - MAX_WAIT_MS) },
      user: { trackingOptOut: false, leftAt: null },
    },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { discordId: true } } },
  });
  const latest = new Map(
    questions.map((question) => [
      `${question.userId}:${question.channelId}`,
      question,
    ]),
  );
  return [...latest.values()].filter(
    ({ createdAt }) => now - createdAt.getTime() >= MIN_WAIT_MS,
  );
}

/** Passes unanswered questions on to members who offered to help. */
export async function askAboutWaitingQuestions(client: Client): Promise<void> {
  const hour = localHour();
  if (hour < DAY_STARTS_AT || hour >= DAY_ENDS_AT) return;
  for (const question of await dueQuestions()) {
    try {
      await askHelpers(client, question);
    } catch (error) {
      logger.warn("Could not ask helpers", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
