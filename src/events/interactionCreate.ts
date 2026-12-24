import { Events, MessageFlags } from "discord.js";
import type {
  ChatInputCommandInteraction,
  Interaction,
  RepliableInteraction,
} from "discord.js";
import { getSlashCommand } from "../commands/index.js";
import { findComponentHandler } from "../components/index.js";
import { tCommon } from "../i18n/common.js";
import { getLang } from "../services/settings.js";
import type { ComponentInteraction } from "../types/index.js";
import { errorEmbed, warningEmbed } from "../utils/embedBuilder.js";
import { handleError } from "../utils/errorHandler.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

export const interactionCreateEvent = {
  name: Events.InteractionCreate,
  async execute(interaction: Interaction): Promise<void> {
    try {
      if (interaction.isChatInputCommand()) {
        await handleSlashCommand(interaction);
      } else if (interaction.isAutocomplete()) {
        await getSlashCommand(interaction.commandName)?.autocomplete?.(
          interaction,
        );
      } else if (
        interaction.isButton() ||
        interaction.isStringSelectMenu() ||
        interaction.isModalSubmit()
      ) {
        await handleComponent(interaction);
      }
    } catch (error) {
      handleError("interactionCreate", error);
      if (interaction.isRepliable()) await replyWithError(interaction);
    }
  },
};

async function handleSlashCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const command = getSlashCommand(interaction.commandName);
  if (!command) {
    logger.warn(`Unknown slash command: ${interaction.commandName}`);
    await replyWithError(interaction);
    return;
  }
  if (!interaction.inGuild()) {
    const lang = await getLang();
    await interaction.reply({
      embeds: [
        warningEmbed(
          tCommon(lang, "server_only_title"),
          tCommon(lang, "server_only_body"),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await command.execute(interaction);
}

async function handleComponent(
  interaction: ComponentInteraction,
): Promise<void> {
  const match = findComponentHandler(interaction.customId);
  if (!match) {
    // From an earlier version of the bot.
    const lang = await getLang();
    await interaction.reply({
      embeds: [
        warningEmbed(tCommon(lang, "stale_title"), tCommon(lang, "stale_body")),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await match.handler.execute(interaction, match.args);
}

async function replyWithError(
  interaction: RepliableInteraction,
): Promise<void> {
  const lang = await getLang();
  const payload = {
    embeds: [
      errorEmbed(tCommon(lang, "error_title"), tCommon(lang, "error_generic")),
    ],
    flags: MessageFlags.Ephemeral,
  } as const;
  const { deferred, replied, ephemeral } = interaction;
  // "Thinking…" would stay under another message. After `deferUpdate` there is
  // none, and `ephemeral` is still null.
  const isThinking = deferred && !replied && ephemeral !== null;
  try {
    if (isThinking) await interaction.editReply({ embeds: payload.embeds });
    else if (deferred || replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
  } catch (error) {
    // The interaction expired or was already answered; nothing left to do.
    logger.debug("Could not report interaction error", {
      error: errorText(error),
    });
  }
}
