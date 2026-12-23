import type { ButtonInteraction, EmbedBuilder } from "discord.js";

/**
 * Posts a private reply for everyone. The buttons go first, so a second press
 * cannot post it again.
 */
export async function shareInChannel(
  interaction: ButtonInteraction,
  { embeds }: { embeds: EmbedBuilder[] },
): Promise<void> {
  await interaction.update({ components: [] });
  await interaction.followUp({ embeds, allowedMentions: { parse: [] } });
}
