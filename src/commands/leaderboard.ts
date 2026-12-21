import {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from "discord.js";
import type { ChatInputCommandInteraction, ButtonInteraction } from "discord.js";
import type { SlashCommand } from "../types";
import { getRanking, viewerPosition, type Period } from "../services/leaderboard";
import { leaderboardEmbed } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { LEADERBOARD_PAGE_SIZE } from "../utils/constants";

const COLLECTOR_TIME_MS = 3 * 60_000;

export const leaderboardCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Liderlər: həftəlik və ya ümumi / Weekly or all-time leaders")
    .addStringOption((opt) =>
      opt
        .setName("period")
        .setDescription("Hansı dövr? (default: bu həftə)")
        .setRequired(false)
        .addChoices(
          { name: "Bu həftə / This week", value: "week" },
          { name: "Ümumi / All-time", value: "all" },
        ),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      // Weekly by default: an all-time board is frozen for newcomers ("I can never catch up"),
      // a weekly board resets and gives everyone a realistic chance.
      let period = (interaction.options.getString("period") ?? "week") as Period;
      let ranking = await getRanking(period);
      let page = 0;

      const totalPages = (): number => Math.max(1, Math.ceil(ranking.length / LEADERBOARD_PAGE_SIZE));

      const render = (viewerId: string) => ({
        embeds: [
          leaderboardEmbed({
            period,
            entries: ranking.slice(page * LEADERBOARD_PAGE_SIZE, (page + 1) * LEADERBOARD_PAGE_SIZE),
            page: page + 1,
            totalPages: totalPages(),
            viewer: viewerPosition(ranking, viewerId),
          }),
        ],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId("lb_prev")
              .setLabel("◀")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(page === 0),
            new ButtonBuilder()
              .setCustomId("lb_next")
              .setLabel("▶")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(page >= totalPages() - 1),
            new ButtonBuilder()
              .setCustomId("lb_toggle")
              .setLabel(period === "week" ? "Ümumi siyahı" : "Bu həftə")
              .setStyle(ButtonStyle.Primary),
          ),
        ],
        // Show names as mentions without pinging anyone.
        allowedMentions: { parse: [] as never[] },
      });

      const reply = await interaction.reply({ ...render(interaction.user.id), fetchReply: true });

      const collector = reply.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: COLLECTOR_TIME_MS,
      });

      collector.on("collect", async (btn: ButtonInteraction) => {
        try {
          if (btn.user.id !== interaction.user.id) {
            await btn.reply({
              content: "Bu düymələr əmri yazan şəxs üçündür. Öz siyahın üçün `/leaderboard` yaz.",
              ephemeral: true,
            });
            return;
          }
          if (btn.customId === "lb_prev" && page > 0) page--;
          else if (btn.customId === "lb_next" && page < totalPages() - 1) page++;
          else if (btn.customId === "lb_toggle") {
            period = period === "week" ? "all" : "week";
            ranking = await getRanking(period);
            page = 0;
          }
          await btn.update(render(interaction.user.id));
        } catch (error) {
          await replyWithError(btn, "leaderboardButton", error);
        }
      });

      collector.on("end", async () => {
        await interaction.editReply({ components: [] }).catch(() => {});
      });
    } catch (error) {
      await replyWithError(interaction, "leaderboardCommand", error);
    }
  },
};
