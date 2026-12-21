import { SlashCommandBuilder, ChannelType, TextChannel } from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import type { SlashCommand } from "../types";
import { errorEmbed, successEmbed, warningEmbed } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { isAdmin } from "../utils/permissions";
import {
  COFFEE_ROULETTE_POINTS,
  DAILY_PARTICIPATION_POINTS,
  DAILY_QUESTION_HOUR_LABEL,
  ROLE_DEFAULT_NAMES,
  ROLE_THRESHOLDS,
  THANKS_POINTS,
  USER_FACING_ERRORS,
} from "../utils/constants";

const DEFAULT_ANNOUNCEMENT = [
  "📢 **Azedev OS — Bot Funksiyaları / Bot Features**",
  "",
  "**🙏 Təşəkkür / Thanks**",
  `Kimsə sənə kömək etdi? \`/thanks @user\` yaz və ya onun mesajına reply edib \`!thanks\` yaz — o, **+${THANKS_POINTS} AzC** qazanır.`,
  "Someone helped you? Use `/thanks @user` or reply to their message with `!thanks`.",
  "",
  `**📅 Günün sualı / Daily question** — hər gün ${DAILY_QUESTION_HOUR_LABEL}`,
  `Thread-də cavab yaz, **+${DAILY_PARTICIPATION_POINTS} AzC** qazan. Düzgün/yanlış cavab yoxdur.`,
  "Answer in the thread. There are no wrong answers.",
  "",
  "**☕ Coffee Roulette** — hər cümə / every Friday",
  `Təsadüfi cütlər. Görüşdükdən sonra "Görüşdük" düyməsi — hər ikinizə **+${COFFEE_ROULETTE_POINTS} AzC**.`,
  "Random pairs. Press \"Görüşdük\" after you meet. Opt out any time with `/preferences`.",
  "",
  "**🎖️ Səviyyələr / Levels**",
  `Səviyyə ${ROLE_THRESHOLDS.activ} → ${ROLE_DEFAULT_NAMES.activ} · ${ROLE_THRESHOLDS.veteran} → ${ROLE_DEFAULT_NAMES.veteran} · ${ROLE_THRESHOLDS.elit} → ${ROLE_DEFAULT_NAMES.elit}`,
  "",
  "**Başlamaq üçün / To start:** `/profile` · `/leaderboard` · `/help`",
  "Bildirişləri `/preferences` ilə idarə et / Manage notifications with `/preferences`.",
].join("\n");

export const notifyCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("notify")
    .setDescription("Duyuru göndər (admin) / Send an announcement (admin)")
    .addStringOption((opt) =>
      opt
        .setName("message")
        .setDescription("Mətn (boş = bot funksiyaları). Yeni sətir üçün \\n yaz.")
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName("ping")
        .setDescription("Kim ping olunsun? (default: @everyone)")
        .setRequired(false)
        .addChoices(
          { name: "@everyone", value: "everyone" },
          { name: "@here (yalnız onlayn olanlar)", value: "here" },
          { name: "Heç kim / Nobody", value: "none" },
        ),
    )
    .addChannelOption((opt) =>
      opt
        .setName("channel")
        .setDescription("Hədəf kanal / Target channel (default: bu kanal)")
        .setRequired(false)
        .addChannelTypes(ChannelType.GuildText),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      if (!interaction.guild) {
        await interaction.reply({
          embeds: [warningEmbed("Yalnız serverdə", USER_FACING_ERRORS.serverOnly)],
          ephemeral: true,
        });
        return;
      }

      if (!(await isAdmin(interaction))) {
        await interaction.reply({
          embeds: [errorEmbed("İcazə yoxdur", USER_FACING_ERRORS.noPermission)],
          ephemeral: true,
        });
        return;
      }

      // Slash command inputs can't contain line breaks, so support a literal "\n".
      const customMessage = interaction.options.getString("message")?.replace(/\\n/g, "\n");
      const message = customMessage ?? DEFAULT_ANNOUNCEMENT;
      const ping = interaction.options.getString("ping") ?? "everyone";

      const targetChannel =
        (interaction.options.getChannel("channel") as TextChannel | null) ??
        (interaction.channel as TextChannel | null);

      if (!targetChannel || !(targetChannel instanceof TextChannel)) {
        await interaction.reply({
          embeds: [errorEmbed("Kanal tapılmadı", "Hədəf kanal tapılmadı və ya mətn kanalı deyil.")],
          ephemeral: true,
        });
        return;
      }

      const prefix = ping === "everyone" ? "@everyone\n\n" : ping === "here" ? "@here\n\n" : "";
      const content = `${prefix}${message}\n\n— ${interaction.user}`;
      if (content.length > 2000) {
        await interaction.reply({
          embeds: [errorEmbed("Mətn çox uzundur", "Discord mesaj limiti 2000 simvoldur.")],
          ephemeral: true,
        });
        return;
      }

      await targetChannel.send({
        content,
        allowedMentions: { parse: ping === "none" ? [] : ["everyone"] },
      });

      await interaction.reply({
        embeds: [successEmbed("Göndərildi", `Duyuru ${targetChannel} kanalında paylaşıldı.`)],
        ephemeral: true,
      });
    } catch (error) {
      await replyWithError(interaction, "notifyCommand", error);
    }
  },
};
