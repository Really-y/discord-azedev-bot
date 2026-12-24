import type { GuildTextBasedChannel, Message } from "discord.js";
import {
  endsWithQuestion,
  isMeaningful,
  onlyGreets,
} from "../domain/messageQuality.js";

interface Asked {
  messageId: string;
  discordId: string;
}

/** "Someone pinned a message" also names the message, but says nothing. */
const isFromSomeoneElse = (message: Message, { discordId }: Asked) =>
  !message.system && !message.author.bot && message.author.id !== discordId;

/** Whether the message is kind and nothing more. */
export const isGreeting = ({ content, attachments }: Message): boolean =>
  attachments.size === 0 && onlyGreets(content);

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
  if (isGreeting(message)) return false;
  const repliedTo = message.reference?.messageId;
  if (repliedTo) return repliedTo === asked.messageId;
  // A thread has the ID of the message it was started from.
  if (message.channelId === asked.messageId) return true;
  return mentions.users.has(asked.discordId) && !endsWithQuestion(content);
}

/** What was written after a message, in the channel and in its own thread. */
async function messagesSince(
  channel: GuildTextBasedChannel,
  asked: Asked,
): Promise<Message[]> {
  const thread =
    "threads" in channel ? channel.threads.cache.get(asked.messageId) : null;
  const pages = await Promise.all(
    [channel, ...(thread ? [thread] : [])].map((place) =>
      place.messages
        .fetch({ after: asked.messageId, limit: 100 })
        .catch(() => null),
    ),
  );
  return pages.flatMap((page) => [...(page?.values() ?? [])]);
}

/**
 * What others wrote there since that may be an answer or a question of their
 * own: many people do not use "reply". The earliest comes first.
 */
async function talkSince(
  channel: GuildTextBasedChannel,
  asked: Asked,
): Promise<Message[]> {
  return (await messagesSince(channel, asked))
    .filter(
      (message) =>
        isFromSomeoneElse(message, asked) &&
        !isGreeting(message) &&
        (!message.reference || answers(message, asked)) &&
        (isMeaningful(message.content) || message.attachments.size > 0),
    )
    .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

/** Members who may have answered already: better to ask someone else. */
export async function whoMayHaveAnswered(
  channel: GuildTextBasedChannel,
  asked: Asked,
): Promise<Set<string>> {
  const talk = await talkSince(channel, asked);
  return new Set(
    talk
      .filter(({ content }) => !endsWithQuestion(content))
      .map(({ author }) => author.id),
  );
}

/**
 * Whether the next thing someone else said may be the answer. Good enough for
 * not calling a question unanswered in public, too vague for taking it off the
 * list.
 */
export async function mayBeAnswered(
  channel: GuildTextBasedChannel,
  asked: Asked,
): Promise<boolean> {
  const [next] = await talkSince(channel, asked);
  return next !== undefined && !endsWithQuestion(next.content);
}

/**
 * When someone first answered this message without the bot noticing, for example
 * while it was offline.
 */
export async function findAnswer(
  channel: GuildTextBasedChannel,
  asked: Asked,
  isAnswer: typeof answers,
): Promise<Date | null> {
  const times = (await messagesSince(channel, asked))
    .filter((message) => isAnswer(message, asked))
    .map(({ createdTimestamp }) => createdTimestamp);
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}
