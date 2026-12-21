import { Events } from "discord.js";
import type { Message } from "discord.js";
import { getPrefixCommand } from "../commands";
import { nextRoleMilestone, recordMessageActivity, syncRoles } from "../services/gamification";
import { recordDailyAnswer } from "../services/dailyQuestion";
import { levelUpEmbed, roleName } from "../utils/embedBuilder";
import { PREFIX } from "../utils/constants";
import { logger } from "../utils/logger";

function parsePrefixCommand(content: string): { name: string; args: string[] } | null {
  if (!content.startsWith(PREFIX)) return null;
  const parts = content.slice(PREFIX.length).trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === "") return null;
  return { name: parts[0].toLowerCase(), args: parts.slice(1) };
}

async function celebrateLevelUp(message: Message, level: number, newRoleId: string | null): Promise<void> {
  const milestone = nextRoleMilestone(level);
  // Reply without pinging: visible recognition, no notification noise.
  await message
    .reply({
      embeds: [
        levelUpEmbed({
          userId: message.author.id,
          level,
          newRoleId,
          nextMilestone: milestone ? { name: roleName(milestone.key), level: milestone.level } : null,
        }),
      ],
      allowedMentions: { parse: [], repliedUser: false },
    })
    .catch(() => {});
}

export const messageCreateEvent = {
  name: Events.MessageCreate,
  async execute(message: Message): Promise<void> {
    try {
      if (message.author.bot) return;
      if (message.guild === null) return;

      const parsed = parsePrefixCommand(message.content);
      if (parsed) {
        const command = getPrefixCommand(parsed.name);
        if (command) {
          await command.execute(message, parsed.args);
          return;
        }
      }

      // Daily question answers: reward and acknowledge right away (immediate feedback).
      const daily = await recordDailyAnswer(message);
      if (daily) {
        await message.react("✅").catch(() => {});
        if (daily.leveledUp) await celebrateLevelUp(message, daily.newLevel, daily.newRoleId);
      }

      const xpResult = await recordMessageActivity(message.author.id, message.author.username);
      if (xpResult?.leveledUp && !(daily?.leveledUp)) {
        const newRoleId = await syncRoles(message.guild, message.author.id, xpResult.newLevel);
        await celebrateLevelUp(message, xpResult.newLevel, newRoleId);
      }
    } catch (error) {
      logger.error(`[messageCreate] ${error instanceof Error ? error.message : String(error)}`, {
        stack: error instanceof Error ? error.stack : undefined,
      });
    }
  },
};
