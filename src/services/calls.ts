import type { Client } from "discord.js";
import { db } from "./database.js";
import { forgetCalls } from "./memberPosts.js";
import { getLang } from "./settings.js";
import { tHelpers } from "../i18n/helpers.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

/**
 * Marks the bot's calls about these messages, or with these IDs, as answered.
 * Otherwise people come too late for nothing and the channel looks full of open
 * questions. `greeted` are newcomers' messages: being greeted ends the alert to
 * the greeters, but not a call for help with a question.
 */
export async function closeCalls(
  client: Client,
  messageIds: string[],
  greeted: string[] = [],
): Promise<void> {
  if (messageIds.length + greeted.length === 0) return;
  const ids = { in: messageIds };
  const calls = await db.memberPost.findMany({
    where: {
      OR: [
        { callFor: ids },
        { messageId: ids, NOT: { callFor: null } },
        { callFor: { in: greeted }, kind: "alert" },
      ],
    },
  });
  if (calls.length === 0) return;
  await forgetCalls({
    messageId: { in: calls.map(({ messageId }) => messageId) },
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
        error: errorText(error),
      });
    }
  }
}
