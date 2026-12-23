import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { renderLeaderboard } from "../components/leaderboard.js";
import type {
  LeaderboardCategory,
  LeaderboardPeriod,
} from "../domain/leaderboard.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";

export const leaderboardCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Həftənin liderləri / This week's leaderboard")
    .addStringOption((opt) =>
      opt
        .setName("period")
        .setDescription("Dövr / Period")
        .addChoices(
          { name: "Bu həftə / This week", value: "week" },
          { name: "Bütün dövr / All time", value: "all" },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName("category")
        .setDescription("Kateqoriya / Category")
        .addChoices(
          { name: "Xallar / Points", value: "points" },
          { name: "Kömək edənlər / Helpers", value: "helpers" },
          { name: "Seriyalar / Streaks", value: "streak" },
        ),
    ) as SlashCommandBuilder,
  async execute(interaction) {
    // Discord only accepts the choices above.
    const period = interaction.options.getString("period");
    const category = interaction.options.getString("category");
    const view = {
      period: (period ?? "week") as LeaderboardPeriod,
      category: (category ?? "points") as LeaderboardCategory,
      page: 0,
      viewerId: interaction.user.id,
    };
    await interaction.reply({
      ...(await renderLeaderboard(view, await getLang())),
      flags: MessageFlags.Ephemeral,
    });
  },
};
