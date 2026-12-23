import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { showInsights } from "../components/insights.js";
import type { SlashCommand } from "../types/index.js";

export const insightsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("insights")
    .setDescription(
      "Son 28 günün icmalı, yalnız sən görürsən / Your last 28 days, visible only to you",
    ),
  async execute(interaction) {
    await interaction.reply({
      ...(await showInsights(interaction)),
      flags: MessageFlags.Ephemeral,
    });
  },
};
