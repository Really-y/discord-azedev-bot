import { SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction } from "discord.js";
import type { SlashCommand } from "../types";
import { db } from "../services/database";
import { getRank } from "../services/points";
import { levelProgress, nextRoleMilestone, progressBar } from "../services/gamification";
import { getContributionStats, getWeeklyPoints } from "../services/leaderboard";
import { profileEmbed, roleName } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";

export const profileCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("profile")
    .setDescription("Profil: AzC Points, səviyyə, irəliləyiş / Profile & progress")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("Kimin profilinə baxmaq istəyirsən? (boş = özün)")
        .setRequired(false),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      const targetUser = interaction.options.getUser("user") ?? interaction.user;
      const isSelf = targetUser.id === interaction.user.id;
      const discordId = targetUser.id;

      const dbUser = await db.user.findUnique({ where: { discordId } });
      const xp = dbUser?.xp ?? 0;
      const progress = levelProgress(xp);
      const milestone = nextRoleMilestone(progress.level);

      const [rank, weeklyPoints, stats] = dbUser
        ? await Promise.all([
            dbUser.azcPoints > 0 ? getRank(discordId) : Promise.resolve(null),
            getWeeklyPoints(discordId),
            getContributionStats(discordId),
          ])
        : [null, 0, { thanksReceived: 0, dailyAnswers: 0, coffeeMeetings: 0 }];

      const isNew = !dbUser || (dbUser.azcPoints === 0 && dbUser.xp < 25);

      const embed = profileEmbed({
        username: targetUser.displayName ?? targetUser.username,
        isSelf,
        azcPoints: dbUser?.azcPoints ?? 0,
        level: progress.level,
        progressCurrent: progress.current,
        progressNeeded: progress.needed,
        progressBar: progressBar(progress.current, progress.needed),
        nextMilestone: milestone ? { name: roleName(milestone.key), level: milestone.level } : null,
        rank,
        weeklyPoints,
        ...stats,
        lastActive: dbUser?.lastActive ?? null,
        avatarURL: targetUser.displayAvatarURL(),
        isNew,
      });

      // Looking at your own numbers is private; looking someone up is fine to share.
      await interaction.reply({ embeds: [embed], ephemeral: isSelf });
    } catch (error) {
      await replyWithError(interaction, "profileCommand", error);
    }
  },
};
