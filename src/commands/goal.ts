import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { tGoal } from "../i18n/goal.js";
import { tProfile } from "../i18n/profile.js";
import { getGoalStatus, goalEmbed } from "../services/communityGoal.js";
import { isOptedOut } from "../services/progress.js";
import { getChannelIds, getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";
import { infoEmbed } from "../utils/embedBuilder.js";

export const goalCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("goal")
    .setDescription(
      "Həftənin birgə hədəfi və sənin töhfən / This week's shared goal and your part",
    ),
  async execute(interaction) {
    const [lang, status, optedOut] = await Promise.all([
      getLang(),
      getGoalStatus(),
      isOptedOut(interaction.user.id),
    ]);
    if (!status) {
      const { community } = await getChannelIds();
      await interaction.reply({
        embeds: [
          infoEmbed(
            tGoal(lang, "none_title"),
            tGoal(lang, community ? "none_body" : "none_channel"),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const own = status.contributions.find(
      ({ discordId }) => discordId === interaction.user.id,
    );
    const contribution = own
      ? tGoal(lang, "yours_value", { amount: own.amount })
      : optedOut
        ? tProfile(lang, "paused_body")
        : tGoal(
            lang,
            status.goal.completedAt ? "yours_none_done" : "yours_none",
          );
    await interaction.reply({
      embeds: [
        goalEmbed(status, lang).addFields({
          name: tGoal(lang, "yours"),
          value: contribution,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
