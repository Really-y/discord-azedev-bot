import type { GuildMember, Message } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { db } from "./database.js";
import { looksLikeQuestion } from "../domain/messageQuality.js";

const MINUTE_MS = 60_000;
/** Someone else writing this soon after a question is probably answering it. */
const NEARBY_MS = 30 * MINUTE_MS;
/** Before that, a question is not overlooked yet. */
const MIN_WAIT_MS = 30 * MINUTE_MS;
const MAX_AGE_MS = 7 * 24 * 60 * MINUTE_MS;

const MAX_LINKS = 2;
/** Some may be in channels the member cannot see. */
const CANDIDATES = 20;

export interface WaitingMessage {
  channelId: string;
  messageId: string;
  createdAt: Date;
}

/** Remembers a question put to everyone. The author must have a row already. */
export async function noteQuestion(message: Message): Promise<void> {
  const { id: messageId, channelId, channel, author } = message;
  // Replies and mentions address someone in particular, who is notified.
  if (message.reference || message.mentions.users.size > 0) return;
  if (!looksLikeQuestion(message.content)) return;
  // In a thread only the post that opened it, as in a forum.
  if (channel.isThread() && channel.id !== messageId) return;
  const user = await db.user.findUnique({
    where: { discordId: author.id },
    select: { id: true },
  });
  if (!user) return;
  await db.openQuestion.upsert({
    where: { messageId },
    update: {},
    create: { messageId, channelId, userId: user.id, createdAt: new Date() },
  });
}

/** Closes the questions that this message answers, or probably answers. */
export async function closeQuestions(message: Message): Promise<void> {
  const { channelId, reference, author } = message;
  // Two people asking one after the other are not answering each other.
  const mayAnswer = !looksLikeQuestion(message.content);
  await db.openQuestion.deleteMany({
    where: {
      user: { discordId: { not: author.id } },
      OR: [
        // A thread has the ID of the message it was started from.
        { messageId: channelId },
        { messageId: reference?.messageId ?? "" },
        ...(mayAnswer
          ? [{ channelId, createdAt: { gte: new Date(Date.now() - NEARBY_MS) } }]
          : []),
      ],
    },
  });
}

/** Forgets deleted messages, so that nobody is sent to them. */
export async function forgetMessages(messageIds: string[]): Promise<void> {
  const where = { messageId: { in: messageIds } };
  await db.openQuestion.deleteMany({ where });
  await db.newcomerWatch.deleteMany({ where: { ...where, repliedAt: null } });
}

export async function forgetOldQuestions(): Promise<void> {
  await db.openQuestion.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - MAX_AGE_MS) } },
  });
}

/** Messages this member could answer: newcomers first, then open questions. */
export async function findWaitingMessages(
  member: GuildMember,
): Promise<WaitingMessage[]> {
  const now = Date.now();
  const query = {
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
    orderBy: { createdAt: "desc" as const },
    take: CANDIDATES,
  };
  const [newcomers, questions] = await Promise.all([
    db.newcomerWatch.findMany({
      ...query,
      where: { ...query.where, repliedAt: null },
    }),
    db.openQuestion.findMany(query),
  ]);
  const waiting = new Map<string, WaitingMessage>();
  for (const { channelId, messageId, createdAt } of [
    ...newcomers,
    ...questions,
  ]) {
    const visible = member.guild.channels.cache
      .get(channelId)
      ?.permissionsFor(member)
      ?.has(PermissionFlagsBits.ViewChannel);
    if (visible) waiting.set(messageId, { channelId, messageId, createdAt });
  }
  return [...waiting.values()].slice(0, MAX_LINKS);
}
