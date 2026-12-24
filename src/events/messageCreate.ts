import { Events } from "discord.js";
import type { Message } from "discord.js";
import { getPrefixCommand } from "../commands/index.js";
import { celebrate } from "../services/celebrations.js";
import { processMessage } from "../services/messageActivity.js";
import { getLang } from "../services/settings.js";
import { PREFIX } from "../utils/constants.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

/** "!play" is for some other bot, while "!!! Salam" is just a message. */
const LOOKS_LIKE_COMMAND = new RegExp(`^${PREFIX}[\\p{L}\\p{N}]`, "u");

function parsePrefixCommand(
  content: string,
): { name: string; args: string[] } | null {
  if (!content.startsWith(PREFIX)) return null;
  const parts = content.slice(PREFIX.length).trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === "") return null;
  return { name: parts[0].toLowerCase(), args: parts.slice(1) };
}

export const messageCreateEvent = {
  name: Events.MessageCreate,
  async execute(message: Message): Promise<void> {
    try {
      if (message.author.bot || message.system) return;
      if (!message.inGuild()) return;

      const parsed = parsePrefixCommand(message.content);
      const command = parsed && getPrefixCommand(parsed.name);
      if (command) {
        await command.execute(message, parsed.args);
        return;
      }
      if (LOOKS_LIKE_COMMAND.test(message.content)) return;

      const events = await processMessage(message);
      if (events.length > 0) {
        await celebrate(
          message.guild,
          message.channel,
          message.author.id,
          events,
          await getLang(),
        );
      }
    } catch (error) {
      logger.error(`[messageCreate] ${errorText(error)}`, {
        stack: error instanceof Error ? error.stack : undefined,
      });
    }
  },
};
