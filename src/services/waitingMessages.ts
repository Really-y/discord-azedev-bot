import { ChannelType, PermissionFlagsBits } from "discord.js";
import type { GuildMember, Message } from "discord.js";
import type { Prisma } from "@prisma/client";
import { db } from "./database.js";
import { repliedMessageId } from "./replies.js";
import { joinTopics } from "../domain/helpTopics.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import {
  endsWithQuestion,
  looksLikeQuestion,
  saysSolved,
} from "../domain/messageQuality.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Before that, a message is not overlooked yet. */
const MIN_WAIT_MS = 30 * MINUTE_MS;
const MAX_AGE_MS = 7 * DAY_MS;
const MAX_LINKS = 2;

export interface WaitingEntry {
  channelId: string;
  messageId: string;
  createdAt: Date;
}

/** Lists a message as waiting. Does nothing for members who opted out. */
export async function addWaiting(
  discordId: string,
  message: Pick<WaitingEntry, "channelId" | "messageId"> & {
    topics?: HelpTopic[];
  },
): Promise<void> {
  const user = await db.user.findFirst({
    where: { discordId, trackingOptOut: false },
    select: { id: true },
  });
  if (!user) return;
  const { channelId, messageId, topics = [] } = message;
  await db.waitingMessage.upsert({
    where: { messageId },
    update: {},
    create: {
      messageId,
      channelId,
      userId: user.id,
      createdAt: new Date(),
      topics: joinTopics(topics),
    },
  });
}

/** Whether the message asks everyone, not someone in particular. */
export function asksEveryone(message: Message): boolean {
  const { channel } = message;
  // People who are replied to or named are notified by Discord.
  if (message.reference || message.mentions.users.size > 0) return false;
  // In a thread only the post that opened it, as in a forum.
  if (channel.isThread() && channel.id !== message.id) return false;
  return looksLikeQuestion(message.content);
}

/**
 * Takes messages off the list that this one answers. Any message by someone
 * else in the channel counts: people often answer without using "reply", and
 * pointing to an answered message is worse than missing one. `repliedMember` is
 * set when the bot stood in between, as with its call for help. Returns whether
 * there was anything to take off.
 */
export async function closeWaiting(
  message: Message,
  repliedMember: string | null,
): Promise<boolean> {
  const { channelId, author, content } = message;
  const others = { user: { discordId: { not: author.id } } };
  const messageIds = [channelId, repliedMessageId(message) ?? channelId];
  const closed: Prisma.WaitingMessageWhereInput[] = [
    // A thread has the ID of the message it was started from.
    { ...others, messageId: { in: messageIds } },
  ];
  if (repliedMember && repliedMember !== author.id) {
    closed.push({ channelId, user: { discordId: repliedMember } });
  }
  // Two people asking one after the other are not answering each other.
  if (!endsWithQuestion(content)) closed.push({ ...others, channelId });
  if (saysSolved(content)) {
    closed.push({ channelId, user: { discordId: author.id } });
  }
  const { count } = await db.waitingMessage.deleteMany({
    where: { OR: closed },
  });
  return count > 0;
}

/** Forgets deleted messages, so that nobody is sent to them. */
export async function forgetWaiting(messageIds: string[]): Promise<void> {
  await db.waitingMessage.deleteMany({
    where: { messageId: { in: messageIds } },
  });
}

export async function forgetOldWaiting(): Promise<void> {
  await db.waitingMessage.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - MAX_AGE_MS) } },
  });
}

function canAnswer(member: GuildMember, channelId: string): boolean {
  const channel = member.guild.channels.cache.get(channelId);
  if (!channel || channel.type === ChannelType.PrivateThread) return false;
  return channel
    .permissionsFor(member)
    .has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ReadMessageHistory,
      channel.isThread()
        ? PermissionFlagsBits.SendMessagesInThreads
        : PermissionFlagsBits.SendMessages,
    ]);
}

/** Messages this member could answer: newcomers first, then the latest. */
export async function findWaiting(
  member: GuildMember,
): Promise<WaitingEntry[]> {
  const now = Date.now();
  const entries = await db.waitingMessage.findMany({
    where: {
      createdAt: {
        gte: new Date(now - MAX_AGE_MS),
        lte: new Date(now - MIN_WAIT_MS),
      },
      user: {
        discordId: { not: member.id },
        trackingOptOut: false,
        leftAt: null,
      },
    },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { joinedAt: true } } },
  });
  const newcomerSince = now - NEWCOMER_DAYS * DAY_MS;
  const isNew = ({ user }: (typeof entries)[number]) =>
    (user.joinedAt?.getTime() ?? 0) >= newcomerSince;
  return [...entries.filter(isNew), ...entries.filter((e) => !isNew(e))]
    .filter(({ channelId }) => canAnswer(member, channelId))
    .slice(0, MAX_LINKS);
}
