import type { GuildTextBasedChannel, Message } from "discord.js";
import { endsWithQuestion, isMeaningful } from "../domain/messageQuality.js";

interface Asked {
  messageId: string;
  discordId: string;
}

/** "Someone pinned a message" also names the message, but says nothing. */
const isFromSomeoneElse = (message: Message, { discordId }: Asked) =>
  !message.system && !message.author.bot && message.author.id !== discordId;

/**
 * Whether someone spoke to a newcomer, in any way: a greeting may name them, or
 * be a reply as short as "👋".
 */
export const greets = (message: Message, asked: Asked): boolean =>
  isFromSomeoneElse(message, asked) &&
  (message.channelId === asked.messageId ||
    message.reference?.messageId === asked.messageId ||
    message.mentions.users.has(asked.discordId));

/**
 * Whether this answers a question. As in `closeWaiting`, talking to its author
 * about something else does not.
 */
export function answers(message: Message, asked: Asked): boolean {
  if (!isFromSomeoneElse(message, asked)) return false;
  const { content, attachments, mentions } = message;
  if (!isMeaningful(content) && attachments.size === 0) return false;
  const repliedTo = message.reference?.messageId;
  if (repliedTo) return repliedTo === asked.messageId;
  // A thread has the ID of the message it was started from.
  if (message.channelId === asked.messageId) return true;
  return mentions.users.has(asked.discordId) && !endsWithQuestion(content);
}

/**
 * When someone first answered this message without the bot noticing, for example
 * while it was offline. Looks in the channel and in the thread of the message.
 */
export async function findAnswer(
  channel: GuildTextBasedChannel,
  asked: Asked,
  isAnswer: typeof answers,
): Promise<Date | null> {
  const thread =
    "threads" in channel ? channel.threads.cache.get(asked.messageId) : null;
  const pages = await Promise.all(
    [channel, ...(thread ? [thread] : [])].map((place) =>
      place.messages
        .fetch({ after: asked.messageId, limit: 100 })
        .catch(() => null),
    ),
  );
  const times = pages
    .flatMap((page) => [...(page?.values() ?? [])])
    .filter((message) => isAnswer(message, asked))
    .map(({ createdTimestamp }) => createdTimestamp);
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}
