import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import type {
  ButtonInteraction,
  EmbedBuilder,
  SendableChannels,
} from "discord.js";
import { tAdmin } from "../i18n/admin.js";
import type { Lang } from "../i18n/translate.js";
import { isBotAdmin } from "../services/permissions.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { listShop } from "../services/shop.js";
import type { ComponentHandler, SlashCommand } from "../types/index.js";
import {
  brandEmbed,
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

const MAX_CONTENT_LENGTH = 2000;
const DRAFT_LIFETIME_MS = 15 * 60 * 1000;
const EVERYONE = "@everyone\n\n";

interface Draft {
  content: string;
  channel: SendableChannels;
  expiresAt: number;
  /** Set by the first press on "send"; later presses do nothing. */
  sent: boolean;
}

/**
 * Announcements waiting for confirmation. In memory on purpose: after a
 * restart an old button must not ping the whole server.
 */
const drafts = new Map<string, Draft>();

function saveDraft(
  id: string,
  draft: Pick<Draft, "content" | "channel">,
): void {
  const now = Date.now();
  for (const [key, { expiresAt }] of drafts) {
    if (expiresAt <= now) drafts.delete(key);
  }
  drafts.set(id, { ...draft, expiresAt: now + DRAFT_LIFETIME_MS, sent: false });
}

function draftButtons(id: string, lang: Lang) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`notify:send:${id}`)
      .setLabel(tAdmin(lang, "notify_send"))
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`notify:cancel:${id}`)
      .setLabel(tAdmin(lang, "notify_cancel"))
      .setStyle(ButtonStyle.Secondary),
  );
}

/** What the bot does, without the features this server does not use. */
export async function readyAnnouncement(lang: Lang): Promise<string> {
  const { dailyQuestion, coffeeRoulette, community } = await getChannelIds();
  const shop = await listShop();
  const OFF = "\0";
  return tAdmin(lang, "announcement", {
    daily: dailyQuestion ? tAdmin(lang, "announce_daily") : OFF,
    coffee: coffeeRoulette ? tAdmin(lang, "announce_coffee") : OFF,
    goal: community ? tAdmin(lang, "announce_goal") : OFF,
    shop: shop.length > 0 ? tAdmin(lang, "announce_shop") : OFF,
  })
    .split("\n")
    .filter((line) => line !== OFF)
    .join("\n");
}

export const notifyCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("notify")
    .setDescription(
      "Hamıya elan göndər / Send an @everyone announcement (admin)",
    )
    .addStringOption((opt) =>
      opt
        .setName("message")
        .setDescription(
          "Öz mətnin (boş: hazır elan) / Your text (empty: a ready one)",
        ),
    )
    .addChannelOption((opt) =>
      opt
        .setName("channel")
        .setDescription(
          "Hədəf kanal (boş: bu kanal) / Target channel (empty: this one)",
        )
        .addChannelTypes(ChannelType.GuildText),
    ) as SlashCommandBuilder,

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    const lang = await getLang();
    const refuse = (embed: EmbedBuilder) =>
      interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

    if (!(await isBotAdmin(interaction))) {
      await refuse(
        errorEmbed(tAdmin(lang, "denied_title"), tAdmin(lang, "denied_body")),
      );
      return;
    }

    const message =
      interaction.options.getString("message")?.trim() ||
      (await readyAnnouncement(lang));
    const content = EVERYONE + message;
    if (content.length > MAX_CONTENT_LENGTH) {
      await refuse(
        warningEmbed(
          tAdmin(lang, "notify_too_long_title"),
          tAdmin(lang, "notify_too_long", {
            length: message.length,
            max: MAX_CONTENT_LENGTH - EVERYONE.length,
          }),
        ),
      );
      return;
    }

    const channel =
      interaction.options.getChannel("channel", false, [
        ChannelType.GuildText,
      ]) ?? interaction.channel;
    if (!channel?.isSendable()) {
      await refuse(
        warningEmbed(
          tAdmin(lang, "notify_channel_title"),
          tAdmin(lang, "notify_channel"),
        ),
      );
      return;
    }

    saveDraft(interaction.id, { content, channel });
    const { me } = interaction.guild.members;
    const canPingEveryone =
      me && channel.permissionsFor(me).has(PermissionFlagsBits.MentionEveryone);
    const notes = [
      tAdmin(lang, "notify_preview", { channel: `<#${channel.id}>` }),
      ...(canPingEveryone ? [] : [tAdmin(lang, "notify_no_everyone")]),
    ];
    await interaction.reply({
      content,
      embeds: [
        infoEmbed(tAdmin(lang, "notify_preview_title"), notes.join("\n\n")),
      ],
      components: [draftButtons(interaction.id, lang)],
      allowedMentions: { parse: [] },
      flags: MessageFlags.Ephemeral,
    });
  },
};

async function sendDraft(
  interaction: ButtonInteraction,
  id: string,
  lang: Lang,
): Promise<void> {
  await interaction.deferUpdate();
  const draft = drafts.get(id);
  if (draft?.sent) return;
  if (!draft || draft.expiresAt <= Date.now()) {
    await interaction.editReply({
      content: "",
      embeds: [
        warningEmbed(
          tAdmin(lang, "notify_expired_title"),
          tAdmin(lang, "notify_expired"),
        ),
      ],
      components: [],
    });
    return;
  }

  draft.sent = true;
  const channel = `<#${draft.channel.id}>`;
  try {
    await draft.channel.send({
      content: draft.content,
      embeds: [
        brandEmbed("📢 Azedev OS").addFields({
          name: tAdmin(lang, "notify_author"),
          value: `<@${interaction.user.id}>`,
        }),
      ],
      allowedMentions: { parse: ["everyone"] },
    });
  } catch (error) {
    logger.error("Could not send announcement", {
      error: errorText(error),
    });
    draft.sent = false;
    await interaction.editReply({
      embeds: [
        errorEmbed(
          tAdmin(lang, "notify_failed_title"),
          tAdmin(lang, "notify_failed", { channel }),
        ),
      ],
    });
    return;
  }
  await interaction.editReply({
    content: "",
    embeds: [
      successEmbed(
        tAdmin(lang, "notify_sent_title"),
        tAdmin(lang, "notify_sent", { channel }),
      ),
    ],
    components: [],
  });
}

export const notifyComponents: ComponentHandler = {
  prefix: "notify",
  // The preview is ephemeral, so only the admin who wrote it can press these.
  async execute(interaction, [action, id]) {
    if (!interaction.isButton()) return;
    const lang = await getLang();
    if (action === "send") {
      // They may have lost the right since they wrote it.
      if (!(await isBotAdmin(interaction))) {
        drafts.delete(id);
        await interaction.update({
          content: "",
          embeds: [
            errorEmbed(
              tAdmin(lang, "denied_title"),
              tAdmin(lang, "denied_body"),
            ),
          ],
          components: [],
        });
        return;
      }
      await sendDraft(interaction, id, lang);
      return;
    }
    if (drafts.get(id)?.sent) {
      await interaction.deferUpdate();
      return;
    }
    drafts.delete(id);
    await interaction.update({
      content: "",
      embeds: [
        infoEmbed(
          tAdmin(lang, "notify_cancelled_title"),
          tAdmin(lang, "notify_cancelled"),
        ),
      ],
      components: [],
    });
  },
};
