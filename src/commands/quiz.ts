import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { introView } from "../components/quiz.js";
import { getMotivation } from "../services/quiz.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";

export const quizCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("quiz")
    .setDescription(
      "Sənə uyğun iştirak üsulunu tap (1 dəqiqə) / Find how you like to take part",
    ),
  async execute(interaction) {
    const [lang, saved] = await Promise.all([
      getLang(),
      getMotivation(interaction.user.id),
    ]);
    await interaction.reply({
      ...introView(lang, saved),
      flags: MessageFlags.Ephemeral,
    });
  },
};
