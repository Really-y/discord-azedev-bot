import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import { preferencesPanel } from "../components/preferences.js";
import { getPreferences } from "../services/memberData.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";

export const preferencesCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("preferences")
    .setDescription(
      "Xatırlatma, Coffee Roulette, təbrik və kömək seçimlərin / Your preferences",
    ),
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const preferences = await getPreferences(interaction.user.id);
    await interaction.reply({
      ...preferencesPanel(preferences, await getLang()),
      flags: MessageFlags.Ephemeral,
    });
  },
};
