import {
  MessageFlags,
  RESTJSONErrorCodes,
  SlashCommandBuilder,
} from "discord.js";
import type {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Guild,
  Message,
  User,
} from "discord.js";
import {
  THANKS_PER_DAY,
  THANKS_REASON_MAX,
  isThanksCategory,
} from "../domain/kudos.js";
import type { ThanksCategory, ThanksRefusal } from "../domain/kudos.js";
import { tKudos } from "../i18n/kudos.js";
import type { Lang } from "../i18n/translate.js";
import {
  applyLevelRoles,
  celebrate,
  progressLines,
  publicEvents,
} from "../services/celebrations.js";
import { db } from "../services/database.js";
import { giveThanks } from "../services/kudos.js";
import type { ThanksResult } from "../services/kudos.js";
import type { ProgressEvent } from "../services/progress.js";
import { getLang } from "../services/settings.js";
import type { PrefixCommand, SlashCommand } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { plainText } from "../utils/text.js";

type Accepted = Extract<ThanksResult, { status: "ok" }>;

async function thank(
  guild: Guild,
  giver: User,
  target: User,
): Promise<ThanksResult> {
  const member = await guild.members.fetch(target.id).catch(() => null);
  return giveThanks({
    giver: { id: giver.id, username: giver.username },
    receiver: {
      id: target.id,
      username: target.username,
      bot: target.bot,
      isMember: member !== null,
    },
  });
}

function refusalEmbed(
  lang: Lang,
  reason: ThanksRefusal | "no_target",
): EmbedBuilder {
  return infoEmbed(
    tKudos(lang, "refused_title"),
    tKudos(lang, reason, { limit: THANKS_PER_DAY }),
  );
}

/** Milestones of the receiver, unless they keep theirs private. */
async function milestoneLines(
  receiverId: string,
  events: ProgressEvent[],
  lang: Lang,
): Promise<string[]> {
  const visible = publicEvents(events);
  if (visible.length === 0) return [];
  const user = await db.user.findUnique({
    where: { discordId: receiverId },
    select: { levelUpNotices: true },
  });
  return user?.levelUpNotices ? progressLines(visible, lang) : [];
}

async function thanksEmbed(input: {
  lang: Lang;
  giver: User;
  target: User;
  result: Accepted;
  category?: ThanksCategory;
  reason?: string;
}): Promise<EmbedBuilder> {
  const { lang, giver, target, result, category, reason } = input;
  const lines = [
    tKudos(lang, "body", {
      giver: `<@${giver.id}>`,
      receiver: `<@${target.id}>`,
    }),
  ];
  if (category) lines.push(tKudos(lang, category));
  if (reason) {
    lines.push(`> ${plainText(reason)}`);
  }
  // No reward line: it would be missing for members who opted out, which would
  // tell everyone about their choice. It also keeps the thanks about the help.
  const milestones = await milestoneLines(
    target.id,
    result.receiverEvents,
    lang,
  );
  if (milestones.length > 0) lines.push("", ...milestones);
  return brandEmbed(tKudos(lang, "title"), lines.join("\n"));
}

async function celebrateBoth(
  guild: Guild,
  channel: ChatInputCommandInteraction["channel"],
  giver: User,
  target: User,
  result: Accepted,
  lang: Lang,
): Promise<void> {
  await applyLevelRoles(guild, target.id, result.receiverEvents);
  if (channel?.isSendable()) {
    await celebrate(guild, channel, giver.id, result.giverEvents, lang);
  } else {
    await applyLevelRoles(guild, giver.id, result.giverEvents);
  }
}

/**
 * An explicitly written mention wins over the author of the replied message:
 * Discord lists both under `mentions`.
 */
async function findTarget(
  message: Message,
  args: string[],
): Promise<User | null> {
  const mentioned = args
    .map((arg) => /<@!?(\d+)>/.exec(arg)?.[1])
    .find((id) => id !== undefined);
  if (mentioned) {
    const users = [...message.mentions.users.values()];
    return users.find((user) => user.id === mentioned) ?? null;
  }
  if (!message.reference?.messageId) return null;
  if (message.mentions.repliedUser) return message.mentions.repliedUser;
  const original = await message.fetchReference().catch(() => null);
  return original?.author ?? null;
}

/** When each member was last told why their thanks did not count. */
const lastRefusal = new Map<string, number>();
const REFUSAL_COOLDOWN_MS = 60_000;

function mayExplain(memberId: string): boolean {
  const now = Date.now();
  if (now - (lastRefusal.get(memberId) ?? 0) < REFUSAL_COOLDOWN_MS)
    return false;
  lastRefusal.set(memberId, now);
  return true;
}

export const thanksCommand: PrefixCommand = {
  name: "thanks",
  aliases: ["təşəkkür", "tesekkur", "sağol", "sagol"],
  async execute(message: Message, args: string[]): Promise<void> {
    if (!message.guild) return;
    const lang = await getLang();
    const quiet = { parse: [], repliedUser: false };

    const target = await findTarget(message, args);
    const result = target
      ? await thank(message.guild, message.author, target)
      : null;
    if (!target || !result || result.status === "refused") {
      if (!mayExplain(message.author.id)) return;
      const reason = result?.status === "refused" ? result.reason : "no_target";
      await message.reply({
        embeds: [refusalEmbed(lang, reason)],
        allowedMentions: quiet,
      });
      return;
    }

    const giver = message.author;
    await message.reply({
      embeds: [await thanksEmbed({ lang, giver, target, result })],
      allowedMentions: quiet,
    });
    await celebrateBoth(
      message.guild,
      message.channel,
      giver,
      target,
      result,
      lang,
    );
  },
};

function isExpired(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === RESTJSONErrorCodes.UnknownInteraction
  );
}

export const thanksSlashCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("thanks")
    .setDescription("Kömək edən üzvə təşəkkür et / Thank a member who helped")
    .addUserOption((opt) =>
      opt.setName("user").setDescription("Kimə? / Who?").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("category")
        .setDescription("Nəyə görə? / What for?")
        .addChoices(
          { name: "Kömək etdi / Helped", value: "helped" },
          { name: "Öyrətdi / Taught", value: "taught" },
          { name: "İlham verdi / Inspired", value: "inspired" },
          { name: "Komanda işi / Teamwork", value: "teamwork" },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription(
          "Bir cümlə ilə (hamı görəcək) / In one sentence (public)",
        )
        .setMaxLength(THANKS_REASON_MAX),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.guild) return;
    const lang = await getLang();
    const giver = interaction.user;
    const target = interaction.options.getUser("user", true);
    const result = await thank(interaction.guild, giver, target);
    if (result.status === "refused") {
      await interaction.reply({
        embeds: [refusalEmbed(lang, result.reason)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const category = interaction.options.getString("category");
    const embed = await thanksEmbed({
      lang,
      giver,
      target,
      result,
      category: isThanksCategory(category) ? category : undefined,
      reason: interaction.options.getString("reason")?.trim() || undefined,
    });
    const message = {
      content: `<@${target.id}>`,
      embeds: [embed],
      allowedMentions: { users: [target.id] },
    };
    await interaction.reply(message).catch(async (error: unknown) => {
      // Discord gave up waiting. The thanks are recorded, so they must be seen.
      // Answering in time and adding the text later might not notify anyone.
      if (!isExpired(error)) throw error;
      if (interaction.channel?.isSendable()) {
        await interaction.channel.send(message);
      }
    });
    await celebrateBoth(
      interaction.guild,
      interaction.channel,
      giver,
      target,
      result,
      lang,
    );
  },
};
