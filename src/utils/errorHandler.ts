import type { ChatInputCommandInteraction, ButtonInteraction } from "discord.js";
import { logger } from "./logger";
import { USER_FACING_ERRORS } from "./constants";
import { errorEmbed } from "./embedBuilder";

export function handleError(context: string, error: unknown, userFacingMessage?: string): string {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  logger.error(`[${context}] ${message}`, { stack });

  return userFacingMessage ?? USER_FACING_ERRORS.generic;
}

/** Logs the error and tells the user — privately — that something went wrong. */
export async function replyWithError(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  context: string,
  error: unknown,
): Promise<void> {
  const msg = handleError(context, error);
  const payload = { embeds: [errorEmbed("Xəta", msg)], ephemeral: true };
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch {
    /* interaction expired — nothing more we can do */
  }
}
