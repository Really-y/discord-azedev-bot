import {
  AttachmentBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import { deletionPrompt } from "../components/mydata.js";
import { tMyData } from "../i18n/mydata.js";
import type { Lang } from "../i18n/translate.js";
import { exportMemberData, resumeTracking } from "../services/memberData.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";
import { infoEmbed, successEmbed } from "../utils/embedBuilder.js";

async function sendExport(
  interaction: ChatInputCommandInteraction,
  lang: Lang,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const data = await exportMemberData(interaction.user.id);
  if (!data) {
    await interaction.editReply({
      embeds: [
        infoEmbed(tMyData(lang, "export_title"), tMyData(lang, "export_empty")),
      ],
    });
    return;
  }
  const file = Buffer.from(JSON.stringify(data, null, 2), "utf8");
  await interaction.editReply({
    embeds: [
      infoEmbed(tMyData(lang, "export_title"), tMyData(lang, "export_body")),
    ],
    files: [new AttachmentBuilder(file, { name: "azedev-mydata.json" })],
  });
}

async function resume(
  interaction: ChatInputCommandInteraction,
  lang: Lang,
): Promise<void> {
  const { id, username } = interaction.user;
  const embed = (await resumeTracking(id, username))
    ? successEmbed(
        tMyData(lang, "resumed_title"),
        tMyData(lang, "resumed_body"),
      )
    : infoEmbed(
        tMyData(lang, "export_title"),
        tMyData(lang, "resume_not_needed"),
      );
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

export const myDataCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("mydata")
    .setDescription(
      "Bot sənin haqqında nə saxlayır? / What the bot stores about you",
    )
    .addSubcommand((sub) =>
      sub
        .setName("export")
        .setDescription("Məlumatlarını fayl kimi al / Get your data as a file"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("delete")
        .setDescription(
          "Hamısını sil və qeydi dayandır / Delete it all and stop recording",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("resume")
        .setDescription(
          "Fəaliyyətinin qeydini yenidən aç / Turn activity recording back on",
        ),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const lang = await getLang();
    switch (interaction.options.getSubcommand()) {
      case "export":
        return sendExport(interaction, lang);
      case "resume":
        return resume(interaction, lang);
      case "delete":
        await interaction.reply({
          ...deletionPrompt(lang),
          flags: MessageFlags.Ephemeral,
        });
    }
  },
};
