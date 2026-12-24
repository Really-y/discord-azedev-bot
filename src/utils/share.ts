import { MessageFlags, PermissionFlagsBits } from "discord.js";
import type { ButtonInteraction, EmbedBuilder } from "discord.js";
import { tCommon } from "../i18n/common.js";
import type { Lang } from "../i18n/translate.js";
import type { ComponentInteraction } from "../types/index.js";
import { isTimedOut } from "./timeout.js";

/** The bot must not write where the member could not. */
export function mayPostHere(interaction: ComponentInteraction): boolean {
  const needed = interaction.channel?.isThread()
    ? PermissionFlagsBits.SendMessagesInThreads
    : PermissionFlagsBits.SendMessages;
  return (
    !isTimedOut(interaction) &&
    (interaction.memberPermissions?.has(needed) ?? false)
  );
}

export async function refuseShare(
  interaction: ComponentInteraction,
  lang: Lang,
): Promise<void> {
  await interaction.reply({
    content: tCommon(lang, "share_not_allowed"),
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Posts a private reply for everyone. The buttons go first, so a second press
 * cannot post it again.
 */
export async function shareInChannel(
  interaction: ButtonInteraction,
  { embeds }: { embeds: EmbedBuilder[] },
  lang: Lang,
): Promise<void> {
  if (!mayPostHere(interaction)) return refuseShare(interaction, lang);
  await interaction.update({ components: [] });
  await interaction.followUp({ embeds, allowedMentions: { parse: [] } });
}
