import { SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction, Guild, Message, User } from "discord.js";
import type { PrefixCommand, SlashCommand } from "../types";
import { giveThanks } from "../services/thanks";
import { nextRoleMilestone } from "../services/gamification";
import { levelUpEmbed, roleName, successEmbed, warningEmbed } from "../utils/embedBuilder";
import { handleError, replyWithError } from "../utils/errorHandler";
import {
  THANKS_DAILY_LIMIT,
  THANKS_POINTS,
  THANKS_REASON_MAX_LENGTH,
  USER_FACING_ERRORS,
} from "../utils/constants";
import type { EmbedBuilder } from "discord.js";

async function runThanks(
  guild: Guild,
  giver: User,
  receiver: User,
  rawReason: string | null,
): Promise<{ ok: boolean; embeds: EmbedBuilder[] }> {
  const reason = rawReason?.trim().slice(0, THANKS_REASON_MAX_LENGTH) || null;
  const outcome = await giveThanks(guild, giver, receiver, reason);

  if (!outcome.ok) {
    return { ok: false, embeds: [warningEmbed("Təşəkkür qeydə alınmadı", outcome.reason)] };
  }

  // Public, specific recognition: the "why" matters more to people than the points.
  const lines = [`${giver} → ${receiver}: **təşəkkür!** 🙏`];
  if (reason) lines.push(`> ${reason}`);
  lines.push(`${receiver} **+${THANKS_POINTS} AzC** qazandı.`);
  const embed = successEmbed("Təşəkkür", lines.join("\n")).setFooter({
    text: `Azedev OS · ${giver.username}: bu gün ${outcome.givenToday}/${THANKS_DAILY_LIMIT} təşəkkür`,
  });

  const embeds = [embed];
  if (outcome.leveledUp) {
    const milestone = nextRoleMilestone(outcome.newLevel);
    embeds.push(
      levelUpEmbed({
        userId: receiver.id,
        level: outcome.newLevel,
        newRoleId: outcome.newRoleId,
        nextMilestone: milestone ? { name: roleName(milestone.key), level: milestone.level } : null,
      }),
    );
  }
  return { ok: true, embeds };
}

export const thanksSlashCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("thanks")
    .setDescription("Sənə kömək edən birinə təşəkkür et / Thank someone who helped you")
    .addUserOption((opt) =>
      opt.setName("user").setDescription("Kimə təşəkkür edirsən?").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("Nəyə görə? (istəyə bağlı, amma çox dəyərlidir)")
        .setMaxLength(THANKS_REASON_MAX_LENGTH)
        .setRequired(false),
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
      const receiver = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("reason");
      const result = await runThanks(interaction.guild, interaction.user, receiver, reason);

      await interaction.reply({
        embeds: result.embeds,
        // Failures are private — nobody should be corrected in public.
        ephemeral: !result.ok,
        allowedMentions: { users: result.ok ? [receiver.id] : [] },
      });
    } catch (error) {
      await replyWithError(interaction, "thanksSlashCommand", error);
    }
  },
};

/** `!thanks @user [reason]`, or reply to someone's message with `!thanks [reason]`. */
export const thanksCommand: PrefixCommand = {
  name: "thanks",
  aliases: ["təşəkkür", "tesekkur", "sağol", "sagol", "thx"],
  description: "Kömək edən birinə təşəkkür et",
  async execute(message: Message, args: string[]): Promise<void> {
    try {
      if (message.guild === null) return;

      let repliedAuthor: User | undefined;
      if (message.reference?.messageId) {
        const replied = await message.fetchReference().catch(() => null);
        repliedAuthor = replied?.author;
      }
      // An explicit mention wins; otherwise thank the author of the message being replied to.
      // (Discord adds the replied-to user to mentions automatically — skip that implicit one.)
      const implicitId = message.mentions.repliedUser?.id;
      const explicit = message.mentions.users.find((u) => u.id !== implicitId);
      const receiver = explicit ?? repliedAuthor;

      if (!receiver) {
        await message.reply({
          embeds: [warningEmbed("Kimə?", USER_FACING_ERRORS.noMention)],
          allowedMentions: { repliedUser: false },
        });
        return;
      }

      const reason = args.filter((a) => !/^<@!?\d+>$/.test(a)).join(" ") || null;
      const result = await runThanks(message.guild, message.author, receiver, reason);

      await message.reply({
        embeds: result.embeds,
        allowedMentions: { users: result.ok ? [receiver.id] : [], repliedUser: false },
      });
    } catch (error) {
      handleError("thanksCommand", error);
      await message
        .reply({ content: USER_FACING_ERRORS.generic, allowedMentions: { repliedUser: false } })
        .catch(() => {});
    }
  },
};
