import {
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import type { ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import {
  getOpenQuestion,
  postDailyQuestion,
  questionButtons,
  questionEmbed,
} from "../services/dailyQuestion.js";
import type { PostResult } from "../services/dailyQuestion.js";
import { isBotAdmin } from "../services/permissions.js";
import { getChannelIds, getDailyHour, getLang } from "../services/settings.js";
import { tDaily } from "../i18n/daily.js";
import type { Lang } from "../i18n/translate.js";
import type { SlashCommand } from "../types/index.js";
import {
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { messageUrl } from "../utils/text.js";
import { clock } from "../utils/time.js";

async function view(interaction: ChatInputCommandInteraction): Promise<void> {
  const [lang, question] = await Promise.all([getLang(), getOpenQuestion()]);
  if (!question) {
    const { dailyQuestion } = await getChannelIds();
    await interaction.reply({
      embeds: [
        infoEmbed(
          tDaily(lang, "none_title"),
          tDaily(lang, dailyQuestion ? "none_body" : "none_channel", {
            time: clock(await getDailyHour()),
          }),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const buttons = questionButtons(question.id, lang, false).addComponents(
    new ButtonBuilder()
      .setLabel(tDaily(lang, "button_open"))
      .setStyle(ButtonStyle.Link)
      .setURL(
        messageUrl(
          interaction.guildId ?? "",
          question.channelId ?? "",
          question.messageId ?? "",
        ),
      ),
  );
  await interaction.reply({
    embeds: [questionEmbed(question.question, lang, "how_view")],
    components: [buttons],
    flags: MessageFlags.Ephemeral,
  });
}

async function trigger(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const lang = await getLang();
  if (!(await isBotAdmin(interaction))) {
    await interaction.reply({
      embeds: [
        errorEmbed(
          tDaily(lang, "no_permission_title"),
          tDaily(lang, "no_permission_body"),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await postDailyQuestion(interaction.client, { replace: true });
  await interaction.editReply({ embeds: [resultEmbed(result, lang)] });
}

function resultEmbed(result: PostResult, lang: Lang): EmbedBuilder {
  switch (result.status) {
    case "posted":
      return successEmbed(
        tDaily(lang, "trigger_posted_title"),
        `${result.question.question}\n\n<#${result.question.channelId}>`,
      );
    case "failed":
      return errorEmbed(
        tDaily(lang, "trigger_failed_title"),
        tDaily(lang, "trigger_failed_body", {
          channel: `<#${result.channelId}>`,
        }),
      );
    case "no_channel":
      return warningEmbed(
        tDaily(lang, "trigger_no_channel_title"),
        tDaily(lang, "trigger_no_channel_body"),
      );
    case "already_posted":
    case "still_open":
    case "has_answers":
      return warningEmbed(
        tDaily(lang, "trigger_has_answers_title"),
        tDaily(lang, "trigger_has_answers_body"),
      );
  }
}

export const dailyCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Günün sualı / Question of the day")
    .addSubcommand((sub) =>
      sub
        .setName("view")
        .setDescription(
          "Bugünkü suala bax və cavab yaz / See and answer today's question",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("trigger")
        .setDescription(
          "Bugünkü sualı paylaş və ya dəyiş / Post or replace today's question (admin)",
        ),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (interaction.options.getSubcommand() === "trigger") {
      await trigger(interaction);
    } else {
      await view(interaction);
    }
  },
};
