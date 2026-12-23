import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { insightsView } from "../components/insights.js";
import { loadInsights } from "../services/insights.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";

export const insightsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("insights")
    .setDescription(
      "Son 28 günün icmalı, yalnız sən görürsən / Your last 28 days, visible only to you",
    ),
  async execute(interaction) {
    const [lang, result] = await Promise.all([
      getLang(),
      loadInsights(interaction.user.id),
    ]);
    await interaction.reply({
      ...insightsView(lang, result),
      flags: MessageFlags.Ephemeral,
    });
  },
};
