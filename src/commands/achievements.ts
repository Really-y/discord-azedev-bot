import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { lookUpMember, replyWithoutMember } from "./profile.js";
import { ACHIEVEMENTS, closestAchievements } from "../domain/achievements.js";
import type { AchievementKey } from "../domain/achievements.js";
import type { User } from "@prisma/client";
import { progressBar } from "../domain/bars.js";
import { visibleStreak } from "../domain/streak.js";
import { tAchievement, tAchievementHint } from "../i18n/achievements.js";
import { tProfile } from "../i18n/profile.js";
import type { Lang } from "../i18n/translate.js";
import { db } from "../services/database.js";
import { getAchievementStats } from "../services/progress.js";
import { getLang } from "../services/settings.js";
import { plainText } from "../utils/text.js";
import { dayKey } from "../utils/time.js";
import type { SlashCommand } from "../types/index.js";
import { brandEmbed } from "../utils/embedBuilder.js";

const CLOSEST_COUNT = 3;

async function closestText(
  member: User,
  owned: ReadonlySet<string>,
  lang: Lang,
): Promise<string> {
  const stats = await getAchievementStats(member.id);
  const closest = closestAchievements(
    stats,
    visibleStreak(member, dayKey()),
    owned,
    CLOSEST_COUNT,
  );
  if (closest.length === 0) return tProfile(lang, "all_earned");
  return closest
    .map(({ achievement, current }) => {
      const key = achievement.key as AchievementKey;
      return tProfile(lang, "closest_line", {
        emoji: achievement.emoji,
        name: tAchievement(lang, key),
        points: achievement.points,
        hint: tAchievementHint(lang, key),
        bar: progressBar(current, achievement.target),
        current,
        target: achievement.target,
      });
    })
    .join("\n\n");
}

export const achievementsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("achievements")
    .setDescription(
      "Nailiyyətlər və ən yaxın hədəflər / Achievements and what's next",
    )
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription(
          "Kimin nailiyyətləri? (boş: sənin) / Whose? (empty: yours)",
        ),
    ) as SlashCommandBuilder,
  async execute(interaction) {
    const target = interaction.options.getUser("user") ?? interaction.user;
    const lang = await getLang();
    const found = await lookUpMember(target, interaction.user.id);
    if (found.status !== "ok") {
      await replyWithoutMember(interaction, found.status, target, lang);
      return;
    }

    const isOwn = target.id === interaction.user.id;
    const rows = await db.userAchievement.findMany({
      where: { userId: found.member.id },
    });
    const owned = new Set(rows.map(({ key }) => key));
    const earned = ACHIEVEMENTS.filter(({ key }) => owned.has(key));
    const embed = brandEmbed(
      tProfile(lang, "earned_title", { name: plainText(target.displayName) }),
      [
        tProfile(lang, "earned_count", {
          earned: earned.length,
          total: ACHIEVEMENTS.length,
        }),
        "",
        ...(earned.length > 0
          ? earned.map(
              ({ emoji, key }) => `${emoji} ${tAchievement(lang, key)}`,
            )
          : [tProfile(lang, isOwn ? "earned_none" : "earned_none_other")]),
      ].join("\n"),
    );
    if (isOwn) {
      embed.addFields({
        name: tProfile(lang, "closest"),
        value: await closestText(found.member, owned, lang),
      });
    }
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
