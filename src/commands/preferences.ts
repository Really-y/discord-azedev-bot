import { SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction, GuildMember } from "discord.js";
import type { SlashCommand } from "../types";
import { getPreferences, setPreferences } from "../services/preferences";
import { getPingRoleId } from "../services/settings";
import { brandEmbed } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { logger } from "../utils/logger";

const on = (v: boolean): string => (v ? "✅ Aktiv" : "⛔ Söndürülüb");

/**
 * One place to control everything the bot does *to* you.
 * Autonomy matters: people tolerate notifications they chose, and resent the ones they can't stop.
 */
export const preferencesCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("preferences")
    .setDescription("Bildirişlər və Coffee Roulette tənzimləmələri / Your notification settings")
    .addBooleanOption((opt) =>
      opt
        .setName("coffee_roulette")
        .setDescription("Həftəlik Coffee Roulette cütləşməsində iştirak edim?")
        .setRequired(false),
    )
    .addBooleanOption((opt) =>
      opt
        .setName("reminders")
        .setDescription("Uzun müddət yoxa çıxanda mənə DM xatırlatma göndərilsin?")
        .setRequired(false),
    )
    .addBooleanOption((opt) =>
      opt
        .setName("daily_ping")
        .setDescription("Günün sualı paylaşılanda məni ping etsin?")
        .setRequired(false),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      const roulette = interaction.options.getBoolean("coffee_roulette");
      const reminders = interaction.options.getBoolean("reminders");
      const dailyPing = interaction.options.getBoolean("daily_ping");
      const notes: string[] = [];

      const prefs =
        roulette === null && reminders === null
          ? await getPreferences(interaction.user.id)
          : await setPreferences(interaction.user.id, interaction.user.username, {
              ...(roulette !== null ? { rouletteOptOut: !roulette } : {}),
              ...(reminders !== null ? { remindersOptOut: !reminders } : {}),
            });

      // Daily ping is a Discord role, not a DB flag.
      const pingRoleId = await getPingRoleId();
      const member = interaction.member as GuildMember | null;
      let hasPing: boolean | null = null;
      if (pingRoleId && member && "roles" in member && !Array.isArray(member.roles)) {
        hasPing = member.roles.cache.has(pingRoleId);
        if (dailyPing !== null && dailyPing !== hasPing) {
          try {
            if (dailyPing) await member.roles.add(pingRoleId);
            else await member.roles.remove(pingRoleId);
            hasPing = dailyPing;
          } catch (error) {
            logger.warn("preferences: could not change ping role", {
              error: error instanceof Error ? error.message : String(error),
            });
            notes.push("⚠️ Ping rolunu dəyişə bilmədim — botun rol icazəsini adminə xəbər ver.");
          }
        }
      } else if (dailyPing !== null) {
        notes.push("ℹ️ Serverdə gündəlik ping rolu hələ qurulmayıb.");
      }

      const embed = brandEmbed("⚙️ Tənzimləmələrin")
        .setDescription(
          "Dəyişmək üçün: `/preferences coffee_roulette:False` kimi yaz. İstənilən vaxt geri qaytara bilərsən.",
        )
        .addFields(
          { name: "☕ Coffee Roulette", value: on(!prefs.rouletteOptOut), inline: true },
          { name: "📩 DM xatırlatmalar", value: on(!prefs.remindersOptOut), inline: true },
          {
            name: "🔔 Gündəlik ping",
            value: hasPing === null ? "— (qurulmayıb)" : on(hasPing),
            inline: true,
          },
        );
      if (notes.length > 0) embed.addFields({ name: "Qeyd", value: notes.join("\n"), inline: false });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      await replyWithError(interaction, "preferencesCommand", error);
    }
  },
};
