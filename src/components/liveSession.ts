import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { ButtonInteraction, ModalSubmitInteraction } from "discord.js";
import {
  MAX_DAYS_AHEAD,
  parseStart,
  suggestTime,
} from "../domain/liveSession.js";
import type { SessionTime } from "../domain/liveSession.js";
import { tLiveSession } from "../i18n/liveSession.js";
import type { Lang } from "../i18n/translate.js";
import {
  announceSession,
  createSession,
  missingPermissions,
  sessionVars,
} from "../services/liveSession.js";
import { isBotAdmin } from "../services/permissions.js";
import { getChannelIds, getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import {
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { plainText } from "../utils/text.js";
import { dayKey } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

/** Discord's limit for both the name and the place of an event. */
const TEXT_MAX = 100;

/** The hour travels in the button: loading the report again takes too long. */
export function newSessionButton(
  lang: Lang,
  bestHour: number | null,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`session:new:${bestHour ?? ""}`)
      .setLabel(tLiveSession(lang, "button"))
      .setStyle(ButtonStyle.Primary),
  );
}

function sessionModal(lang: Lang, suggested: SessionTime): ModalBuilder {
  const input = (id: string, maxLength: number) =>
    new TextInputBuilder()
      .setCustomId(id)
      .setStyle(TextInputStyle.Short)
      .setMaxLength(maxLength);
  return new ModalBuilder()
    .setCustomId("session:submit")
    .setTitle(tLiveSession(lang, "modal_title"))
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(tLiveSession(lang, "title_label"))
        .setTextInputComponent(
          input("title", TEXT_MAX).setValue(
            tLiveSession(lang, "title_default"),
          ),
        ),
      new LabelBuilder()
        .setLabel(tLiveSession(lang, "date_label"))
        .setTextInputComponent(input("date", 10).setValue(suggested.date)),
      new LabelBuilder()
        .setLabel(tLiveSession(lang, "time_label"))
        .setDescription(tLiveSession(lang, "time_hint"))
        .setTextInputComponent(input("time", 5).setValue(suggested.time)),
      new LabelBuilder()
        .setLabel(tLiveSession(lang, "voice_label"))
        .setDescription(tLiveSession(lang, "voice_hint"))
        .setChannelSelectMenuComponent(
          new ChannelSelectMenuBuilder()
            .setCustomId("voice")
            .setChannelTypes(ChannelType.GuildVoice)
            .setRequired(false),
        ),
      new LabelBuilder()
        .setLabel(tLiveSession(lang, "place_label"))
        .setDescription(tLiveSession(lang, "place_hint"))
        .setTextInputComponent(input("place", TEXT_MAX).setRequired(false)),
    );
}

async function openModal(
  interaction: ButtonInteraction<"cached">,
  hour: string,
  lang: Lang,
): Promise<void> {
  // Before the form, so that nobody fills it in for nothing.
  const missing = missingPermissions(interaction.guild, null);
  if (missing.length > 0) {
    await interaction.reply({
      embeds: [
        warningEmbed(
          tLiveSession(lang, "problem_title"),
          tLiveSession(lang, "missing_server", {
            permissions: missing.join(", "),
          }),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const bestHour = /^(1?\d|2[0-3])$/.test(hour) ? Number(hour) : null;
  await interaction.showModal(
    sessionModal(lang, suggestTime(dayKey(), bestHour)),
  );
}

async function submit(
  interaction: ModalSubmitInteraction<"cached">,
  lang: Lang,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { fields, guild, user } = interaction;
  const text = (id: string) => fields.getTextInputValue(id).trim();
  const title = text("title") || tLiveSession(lang, "title_default");
  const entered = { date: text("date"), time: text("time") };
  const voice =
    fields
      .getSelectedChannels("voice", false, [ChannelType.GuildVoice])
      ?.first() ?? null;
  const place = voice ?? text("place");

  const refuse = async (reason: string) => {
    const typed = tLiveSession(lang, "entered", {
      title: plainText(title),
      date: plainText(entered.date),
      time: plainText(entered.time),
      place: voice ? `<#${voice.id}>` : plainText(text("place")) || "–",
    });
    await interaction.editReply({
      embeds: [
        warningEmbed(
          tLiveSession(lang, "problem_title"),
          `${reason}\n\n${typed}`,
        ),
      ],
    });
  };

  const start = parseStart(entered, new Date());
  if (typeof start === "string") {
    const example = suggestTime(dayKey(), null);
    await refuse(
      tLiveSession(lang, `problem_${start}`, {
        ...example,
        max: MAX_DAYS_AHEAD,
      }),
    );
    return;
  }
  if (!place) {
    await refuse(tLiveSession(lang, "problem_place"));
    return;
  }
  const missing = missingPermissions(guild, voice);
  if (missing.length > 0) {
    await refuse(
      tLiveSession(lang, voice ? "missing_channel" : "missing_server", {
        permissions: missing.join(", "),
        channel: `<#${voice?.id}>`,
      }),
    );
    return;
  }

  let session: Awaited<ReturnType<typeof createSession>>;
  try {
    session = await createSession(guild, {
      title,
      start,
      place,
      requestedBy: user.username,
    });
  } catch (error) {
    logger.error("Could not create a live session", {
      error: errorText(error),
    });
    await refuse(tLiveSession(lang, "problem_failed"));
    return;
  }

  const { event, isNew } = session;
  const { community } = await getChannelIds();
  const body = [
    tLiveSession(lang, "summary", sessionVars(event)),
    community
      ? tLiveSession(lang, "announce_offer", { channel: `<#${community}>` })
      : tLiveSession(lang, "announce_no_channel"),
  ].join("\n\n");
  const announceButton = new ButtonBuilder()
    .setCustomId(`session:announce:${event.id}`)
    .setLabel(tLiveSession(lang, "announce_button"))
    .setStyle(ButtonStyle.Secondary);
  await interaction.editReply({
    embeds: [
      isNew
        ? successEmbed(tLiveSession(lang, "created_title"), body)
        : infoEmbed(tLiveSession(lang, "exists_title"), body),
    ],
    components: community
      ? [new ActionRowBuilder<ButtonBuilder>().addComponents(announceButton)]
      : [],
  });
}

async function announce(
  interaction: ButtonInteraction<"cached">,
  eventId: string,
  lang: Lang,
): Promise<void> {
  await interaction.deferUpdate();
  const result = await announceSession(interaction.guild, eventId, lang);
  if (result.status !== "posted") {
    // A new message, so that the event link and the button stay.
    await interaction.followUp({
      embeds: [
        errorEmbed(
          tLiveSession(lang, "announce_failed_title"),
          tLiveSession(lang, `announce_${result.status}`),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.editReply({
    embeds: [
      successEmbed(
        tLiveSession(lang, "announced_title"),
        tLiveSession(lang, "announced", { url: result.url }),
      ),
    ],
    components: [],
  });
}

export const liveSessionComponents: ComponentHandler = {
  prefix: "session",
  async execute(interaction, [action, arg = ""]) {
    if (!interaction.inCachedGuild()) return;
    const lang = await getLang();
    // The weekly report can be in a channel that others see too.
    if (!(await isBotAdmin(interaction))) {
      await interaction.reply({
        content: tLiveSession(lang, "denied"),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (interaction.isModalSubmit()) {
      if (action === "submit") await submit(interaction, lang);
      return;
    }
    if (!interaction.isButton()) return;
    if (action === "new") await openModal(interaction, arg, lang);
    if (action === "announce") await announce(interaction, arg, lang);
  },
};
