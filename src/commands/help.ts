import { SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import type { SlashCommand } from "../types";
import { helpEmbed } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { isAdmin } from "../utils/permissions";

export const helpCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Bot istifadə qaydası / Bot usage guide") as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      // Only show admin commands to admins — fewer irrelevant options, less confusion.
      const admin = interaction.guild ? await isAdmin(interaction) : false;
      await interaction.reply({ embeds: [helpEmbed(admin)], ephemeral: true });
    } catch (error) {
      await replyWithError(interaction, "helpCommand", error);
    }
  },
};
