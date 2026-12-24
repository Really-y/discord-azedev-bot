import type { Client } from "discord.js";
import { db } from "./database.js";
import { getLang } from "./settings.js";
import { tHelpers } from "../i18n/helpers.js";
import { logger } from "../utils/logger.js";

/**
 * Marks the bot's calls about these messages as answered, so that nobody comes
 * too late for nothing and the channel does not look full of open questions.
 */
export async function closeCalls(
  client: Client,
  messageIds: string[],
): Promise<void> {
  const calls = await db.memberPost.findMany({
    where: { callFor: { in: messageIds } },
  });
  if (calls.length === 0) return;
  // Replies to the call still reach the member; it only needs no more edits.
  await db.memberPost.updateMany({
    where: { messageId: { in: calls.map(({ messageId }) => messageId) } },
    data: { callFor: null },
  });
  const note = tHelpers(await getLang(), "answered");
  for (const { channelId, messageId } of calls) {
    if (!channelId) continue;
    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased()) continue;
      const call = await channel.messages.fetch(messageId);
      await call.edit({
        content: `${call.content}\n${note}`,
        components: [],
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      logger.warn("Could not mark a call as answered", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
