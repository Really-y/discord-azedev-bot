import { Collection } from "discord.js";
import type { Message, TextBasedChannel } from "discord.js";

/**
 * When someone first answered this message in a way the bot did not count: while
 * it was offline, by naming the author, or with a reply as short as "👋".
 */
export async function findAnswer(
  channel: TextBasedChannel,
  asked: { messageId: string; discordId: string },
): Promise<Date | null> {
  const later = await channel.messages
    .fetch({ after: asked.messageId, limit: 100 })
    .catch(() => null);
  const answers = (later ?? new Collection<string, Message>()).filter(
    (message) =>
      !message.author.bot &&
      message.author.id !== asked.discordId &&
      (message.reference?.messageId === asked.messageId ||
        message.mentions.users.has(asked.discordId)),
  );
  if (answers.size === 0) return null;
  return new Date(
    Math.min(...answers.map((message) => message.createdTimestamp)),
  );
}
