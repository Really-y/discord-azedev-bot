import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import type { ChatInputCommandInteraction, User } from "discord.js";
import type { User as MemberRow } from "@prisma/client";
import { ACHIEVEMENTS, closestAchievements } from "../domain/achievements.js";
import type {
  AchievementKey,
  AchievementStats,
} from "../domain/achievements.js";
import { nearestGoal, progressBar } from "../domain/bars.js";
import { standingOf } from "../domain/leaderboard.js";
import { nextMilestone, visibleStreak } from "../domain/streak.js";
import { tAchievement } from "../i18n/achievements.js";
import { tProfile } from "../i18n/profile.js";
import type { Lang } from "../i18n/translate.js";
import { db } from "../services/database.js";
import { levelFromXp, xpForNextLevel } from "../services/gamification.js";
import { getBoard } from "../services/leaderboard.js";
import { getAchievementStats } from "../services/progress.js";
import { getLang } from "../services/settings.js";
import { plainText } from "../utils/text.js";
import type { ComponentHandler, SlashCommand } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { shareInChannel } from "../utils/share.js";
import { dayKey } from "../utils/time.js";

/** XP inside the current level: a total like 5030/5200 would hide progress. */
function levelProgress(xp: number) {
  const level = levelFromXp(xp);
  const base = xpForNextLevel(level - 1);
  return { level, current: xp - base, target: xpForNextLevel(level) - base };
}

function nearestGoalText(
  member: MemberRow,
  stats: AchievementStats,
  owned: ReadonlySet<string>,
  lang: Lang,
): string | null {
  const level = levelProgress(member.xp);
  const streak = visibleStreak(member, dayKey());
  const milestone = nextMilestone(streak);
  const achievements = closestAchievements(
    stats,
    streak,
    owned,
    ACHIEVEMENTS.length,
  );
  const started = achievements.filter(({ isStarted }) => isStarted);
  const goals = [
    // At the very start, the easiest one.
    ...(started.length > 0 ? started : achievements.slice(0, 1)).map(
      ({ achievement, current }) => ({
        label: `${achievement.emoji} ${tAchievement(lang, achievement.key as AchievementKey)}`,
        current,
        target: achievement.target,
      }),
    ),
    {
      label: tProfile(lang, "nearest_level", { level: level.level + 1 }),
      current: level.current,
      target: level.target,
    },
    ...(milestone
      ? [
          {
            label: tProfile(lang, "nearest_streak", { weeks: milestone }),
            current: streak,
            target: milestone,
          },
        ]
      : []),
  ];
  const nearest = nearestGoal(goals);
  return (
    nearest &&
    tProfile(lang, "nearest_value", {
      ...nearest,
      bar: progressBar(nearest.current, nearest.target),
    })
  );
}

async function profileEmbed(
  target: User,
  member: MemberRow,
  isOwn: boolean,
  lang: Lang,
) {
  const [stats, earned, board] = await Promise.all([
    getAchievementStats(member.id),
    db.userAchievement.findMany({ where: { userId: member.id } }),
    getBoard("all", "points"),
  ]);
  const owned = new Set(earned.map(({ key }) => key));
  const emojis = ACHIEVEMENTS.filter(({ key }) => owned.has(key)).map(
    ({ emoji }) => emoji,
  );
  const level = levelProgress(member.xp);
  const standing = standingOf(board, member.discordId);

  const embed = brandEmbed(
    tProfile(lang, "profile_title", { name: plainText(target.displayName) }),
  )
    .setThumbnail(target.displayAvatarURL())
    .addFields(
      {
        name: tProfile(lang, "level", { level: level.level }),
        value: tProfile(lang, "level_value", {
          bar: progressBar(level.current, level.target),
          current: level.current,
          target: level.target,
        }),
      },
      {
        name: tProfile(lang, "points"),
        value: `**${member.azcPoints}**`,
        inline: true,
      },
      {
        name: tProfile(lang, "rank"),
        value: standing ? `#${standing.rank}` : tProfile(lang, "rank_none"),
        inline: true,
      },
      {
        name: tProfile(lang, "coffee"),
        value: `☕ ${stats.coffeeChats}`,
        inline: true,
      },
      {
        name: tProfile(lang, "streak"),
        value: tProfile(lang, "streak_value", {
          weeks: visibleStreak(member, dayKey()),
        }),
      },
      {
        name: tProfile(lang, "achievements", {
          earned: emojis.length,
          total: ACHIEVEMENTS.length,
        }),
        value: emojis.join(" ") || tProfile(lang, "achievements_none"),
      },
    );
  const nearest = isOwn ? nearestGoalText(member, stats, owned, lang) : null;
  if (nearest) {
    embed.addFields({ name: tProfile(lang, "nearest"), value: nearest });
  }
  return embed;
}

export type MemberLookup =
  | { status: "ok"; member: MemberRow }
  | { status: "start" | "paused" | "other" };

/**
 * The member whose progress may be shown. For anyone else, "never wrote",
 * "left" and "opted out" look the same, so opting out stays private.
 */
export async function lookUpMember(
  target: User,
  viewerId: string,
): Promise<MemberLookup> {
  const member = await db.user.findUnique({ where: { discordId: target.id } });
  if (target.id === viewerId) {
    if (member?.trackingOptOut) return { status: "paused" };
    return member ? { status: "ok", member } : { status: "start" };
  }
  return member && !member.trackingOptOut && !member.leftAt && !target.bot
    ? { status: "ok", member }
    : { status: "other" };
}

export async function replyWithoutMember(
  interaction: ChatInputCommandInteraction,
  status: "start" | "paused" | "other",
  target: User,
  lang: Lang,
): Promise<void> {
  await interaction.reply({
    embeds: [
      infoEmbed(
        tProfile(lang, `${status}_title`),
        tProfile(lang, `${status}_body`, { user: `<@${target.id}>` }),
      ),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export const profileCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("profile")
    .setDescription("Səviyyə, xal və seriya / Level, points and streak")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription(
          "Kimin profili? (boş: sənin) / Whose profile? (empty: yours)",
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
    await interaction.reply({
      embeds: [await profileEmbed(target, found.member, isOwn, lang)],
      components: isOwn && found.member.xp > 0 ? [shareRow(lang)] : [],
      flags: MessageFlags.Ephemeral,
    });
  },
};

function shareRow(lang: Lang): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("profile:share")
      .setLabel(tProfile(lang, "share"))
      .setStyle(ButtonStyle.Secondary),
  );
}

export const profileComponents: ComponentHandler = {
  prefix: "profile",
  async execute(interaction) {
    if (!interaction.isButton()) return;
    const { user } = interaction;
    const lang = await getLang();
    const found = await lookUpMember(user, user.id);
    // The profile was erased after it was opened.
    if (found.status !== "ok") {
      await interaction.update({ components: [] });
      return;
    }
    // As others would see it, without the personal next goal.
    const embed = await profileEmbed(user, found.member, false, lang);
    await shareInChannel(interaction, { embeds: [embed] }, lang);
  },
};
