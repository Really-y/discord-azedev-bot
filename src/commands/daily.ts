import { SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import type { SlashCommand } from "../types";
import { createAndPostDailyQuestion, getTodayQuestion } from "../services/dailyQuestion";
import { getChannelIds } from "../services/settings";
import {
  dailyQuestionEmbed,
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { isAdmin } from "../utils/permissions";
import { USER_FACING_ERRORS } from "../utils/constants";

export const dailyCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Günün sualı / Daily question")
    .addStringOption((opt) =>
      opt
        .setName("action")
        .setDescription("Nə etmək istəyirsən?")
        .setRequired(false)
        .addChoices(
          { name: "Bax / View", value: "view" },
          { name: "İndi paylaş (admin) / Post now", value: "trigger" },
          { name: "Yeni sualla əvəz et (admin) / Replace", value: "replace" },
        ),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      const action = interaction.options.getString("action") ?? "view";

      if (action === "trigger" || action === "replace") {
        if (!(await isAdmin(interaction))) {
          await interaction.reply({
            embeds: [errorEmbed("İcazə yoxdur", USER_FACING_ERRORS.noPermission)],
            ephemeral: true,
          });
          return;
        }

        await interaction.deferReply({ ephemeral: true });
        const result = await createAndPostDailyQuestion(interaction.client, {
          replace: action === "replace",
          createdBy: interaction.user.id,
        });

        if (result.status === "exists") {
          await interaction.editReply({
            embeds: [
              warningEmbed(
                "Bugünkü sual artıq var",
                `> ${result.question}\n\nƏvəz etmək istəyirsənsə, \`/daily action:replace\` istifadə et. ` +
                  "Diqqət: bu zaman bugünkü cavabların qeydi silinir.",
              ),
            ],
          });
          return;
        }

        await interaction.editReply({
          embeds: [
            successEmbed(
              "Sual paylaşıldı",
              result.channelId
                ? `<#${result.channelId}> kanalında paylaşıldı:\n> ${result.question}`
                : `Sual yadda saxlanıldı, amma kanal təyin olunmayıb. \`/ayar channel\` ilə təyin et.\n> ${result.question}`,
            ),
          ],
        });
        return;
      }

      const question = await getTodayQuestion();
      if (!question) {
        await interaction.reply({
          embeds: [infoEmbed("📅 Günün sualı", USER_FACING_ERRORS.noQuestionToday)],
          ephemeral: true,
        });
        return;
      }

      const { dailyQuestion: channelId } = await getChannelIds();
      const embed = dailyQuestionEmbed(question.question, question.date);
      if (channelId) {
        embed.addFields({ name: "Harada cavab verim?", value: `<#${channelId}>`, inline: false });
      }
      await interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      await replyWithError(interaction, "dailyCommand", error);
    }
  },
};
