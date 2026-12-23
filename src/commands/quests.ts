import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { renderQuests } from "../components/quests.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";

export const questsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("quests")
    .setDescription(
      "Bugünkü tapşırıqların və seriyan / Your quests and streak today",
    ),
  async execute(interaction) {
    await interaction.reply({
      ...(await renderQuests(interaction.user, await getLang())),
      flags: MessageFlags.Ephemeral,
    });
  },
};
