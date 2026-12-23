import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { EmbedBuilder } from "discord.js";
import { tMyData } from "../i18n/mydata.js";
import type { Lang } from "../i18n/translate.js";
import { deleteMemberData } from "../services/memberData.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import {
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";

export function deletionPrompt(lang: Lang): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("mydata:delete")
      .setLabel(tMyData(lang, "confirm_button"))
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("mydata:cancel")
      .setLabel(tMyData(lang, "cancel_button"))
      .setStyle(ButtonStyle.Secondary),
  );
  const embed = warningEmbed(
    tMyData(lang, "confirm_title"),
    tMyData(lang, "confirm_body"),
  );
  return { embeds: [embed], components: [row] };
}

/** The prompt is ephemeral, so only the member it concerns can press these. */
export const myDataComponents: ComponentHandler = {
  prefix: "mydata",
  async execute(interaction, [action]): Promise<void> {
    if (!interaction.isButton()) return;
    const lang = await getLang();
    if (action === "cancel") {
      const embed = infoEmbed(
        tMyData(lang, "export_title"),
        tMyData(lang, "cancelled"),
      );
      await interaction.update({ embeds: [embed], components: [] });
      return;
    }
    if (action !== "delete") return;

    await interaction.deferUpdate();
    const deleted = await deleteMemberData(interaction.user.id);
    const embed = successEmbed(
      tMyData(lang, "deleted_title"),
      tMyData(lang, deleted ? "deleted_body" : "already_deleted"),
    );
    await interaction.editReply({ embeds: [embed], components: [] });
  },
};
