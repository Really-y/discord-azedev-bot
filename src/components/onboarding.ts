import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type {
  ButtonInteraction,
  EmbedBuilder,
  ModalSubmitInteraction,
} from "discord.js";
import { topicsOf } from "../domain/helpTopics.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import { tOnboarding } from "../i18n/onboarding.js";
import type { Lang } from "../i18n/translate.js";
import { applyLevelRoles, progressLines } from "../services/celebrations.js";
import { getUnanswered, questionButtons } from "../services/dailyQuestion.js";
import { noteMemberPost } from "../services/memberPosts.js";
import {
  claimIntro,
  introStatus,
  noteIntro,
  releaseIntro,
} from "../services/newcomers.js";
import type { IntroStatus } from "../services/newcomers.js";
import { waitingLines } from "./quests.js";
import { track } from "../services/progress.js";
import { joinButton } from "../services/roulette.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { addWaiting, findWaiting } from "../services/waitingMessages.js";
import type { ComponentHandler } from "../types/index.js";
import { XP_VALUES } from "../utils/constants.js";
import { brandEmbed, infoEmbed, successEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { messageUrl, plainText } from "../utils/text.js";
import { isTimedOut } from "../utils/timeout.js";
import { errorText } from "../utils/errorText.js";

/** Escaping can double the length, and a field holds 1024 characters. */
const ANSWER_MAX = 400;

const INTRO_FIELDS = [
  { id: "doing", required: true },
  { id: "learning", required: false },
  { id: "fun", required: false },
] as const;

export function welcomeButtons(lang: Lang): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("welcome:intro")
      .setLabel(tOnboarding(lang, "intro_button"))
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("welcome:about")
      .setLabel(tOnboarding(lang, "about_button"))
      .setStyle(ButtonStyle.Secondary),
  );
}

function introModal(lang: Lang): ModalBuilder {
  return new ModalBuilder()
    .setCustomId("welcome:submit")
    .setTitle(tOnboarding(lang, "modal_title"))
    .addComponents(
      INTRO_FIELDS.map(({ id, required }) =>
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(id)
            .setLabel(tOnboarding(lang, `${id}_label`))
            .setPlaceholder(tOnboarding(lang, `${id}_placeholder`))
            .setStyle(TextInputStyle.Short)
            .setMaxLength(ANSWER_MAX)
            .setRequired(required),
        ),
      ),
    );
}

async function aboutView(
  interaction: ButtonInteraction,
  lang: Lang,
): Promise<{
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}> {
  const channels = await getChannelIds();
  const embed = infoEmbed(tOnboarding(lang, "about_title"));
  // People first: an open question is the easiest way into a conversation.
  const waiting = await waitingLines(interaction, lang);
  if (waiting.length > 0) embed.setDescription(waiting.join("\n"));
  if (channels.dailyQuestion) {
    embed.addFields({
      name: tOnboarding(lang, "about_daily_name"),
      value: tOnboarding(lang, "about_daily", {
        channel: channels.dailyQuestion,
      }),
    });
  }
  embed.addFields({
    name: tOnboarding(lang, "about_quests_name"),
    value: tOnboarding(lang, "about_quests"),
  });
  if (channels.coffeeRoulette) {
    embed.addFields({
      name: tOnboarding(lang, "about_coffee_name"),
      value: tOnboarding(lang, "about_coffee", {
        channel: channels.coffeeRoulette,
      }),
    });
  }
  embed.addFields({
    name: tOnboarding(lang, "about_dm_name"),
    value: tOnboarding(lang, "about_dm"),
  });
  const row = new ActionRowBuilder<ButtonBuilder>();
  return {
    embeds: [embed],
    components: channels.coffeeRoulette
      ? [row.addComponents(joinButton(lang))]
      : [],
  };
}

function introEmbed(
  interaction: ModalSubmitInteraction,
  lang: Lang,
): EmbedBuilder {
  const { user } = interaction;
  const embed = brandEmbed(
    tOnboarding(lang, "intro_title", {
      name: plainText(user.displayName),
    }),
    `<@${user.id}>`,
  )
    .setThumbnail(user.displayAvatarURL())
    .setFooter({ text: tOnboarding(lang, "intro_nudge") });
  for (const { id } of INTRO_FIELDS) {
    const answer = interaction.fields.getTextInputValue(id).trim();
    if (!answer) continue;
    embed.addFields({
      name: tOnboarding(lang, `intro_${id}`),
      value: plainText(answer),
    });
  }
  return embed;
}

type IntroProblem =
  Exclude<IntroStatus, "available"> | "empty" | "failed" | "timed_out";

/** `text` is what they wrote, so that it is not lost. */
function problemEmbed(
  lang: Lang,
  reason: IntroProblem,
  text = "",
): EmbedBuilder {
  const lines = [tOnboarding(lang, `intro_${reason}`)];
  if (text) lines.push("", tOnboarding(lang, "intro_your_text"), "", text);
  return infoEmbed(tOnboarding(lang, "modal_title"), lines.join("\n"));
}

/** Checked before the form opens, so nobody fills it in for nothing. */
async function openIntro(
  interaction: ButtonInteraction,
  lang: Lang,
): Promise<void> {
  const status = isTimedOut(interaction)
    ? "timed_out"
    : await introStatus(interaction.user.id);
  if (status === "available") {
    await interaction.showModal(introModal(lang));
    return;
  }
  await interaction.reply({
    embeds: [problemEmbed(lang, status)],
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Something to do while the introduction waits for a reply: a question on one
 * of the same topics, or else the question of the day.
 */
async function meanwhile(
  interaction: ModalSubmitInteraction,
  topics: readonly HelpTopic[],
  lang: Lang,
): Promise<{ text: string; components: ActionRowBuilder<ButtonBuilder>[] }> {
  if (interaction.inCachedGuild()) {
    const [waiting] = await findWaiting(interaction.member, (entry) =>
      entry.topics.some((topic) => topics.includes(topic)),
    );
    if (waiting) {
      const { channelId, messageId } = waiting;
      const url = messageUrl(interaction.guildId, channelId, messageId);
      const text = tOnboarding(lang, "meanwhile_waiting", {
        channel: channelId,
        url,
      });
      return { text, components: [] };
    }
  }
  const question = await getUnanswered(interaction.user.id);
  if (!question) return { text: "", components: [] };
  return {
    text: tOnboarding(lang, "meanwhile_question", {
      question: question.question,
    }),
    components: [questionButtons(question.id, lang, false)],
  };
}

async function submitIntro(
  interaction: ModalSubmitInteraction,
  lang: Lang,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { channel, guild } = interaction;
  const { id: discordId, username } = interaction.user;
  const answers = INTRO_FIELDS.map(({ id }) =>
    interaction.fields.getTextInputValue(id).trim(),
  );
  const written = answers.filter((answer) => answer !== "").join("\n");
  const say = (reason: IntroProblem) =>
    interaction.editReply({ embeds: [problemEmbed(lang, reason, written)] });

  if (!guild || !channel?.isSendable()) {
    await say("failed");
    return;
  }
  if (isTimedOut(interaction)) {
    await say("timed_out");
    return;
  }
  // Discord accepts a required field that holds only spaces.
  if (answers[0] === "") {
    await say("empty");
    return;
  }
  const claim = await claimIntro(discordId, username);
  if (claim.status !== "claimed") {
    await say(claim.status);
    return;
  }

  let messageId: string;
  try {
    const posted = await channel.send({
      embeds: [introEmbed(interaction, lang)],
      allowedMentions: { parse: [] },
    });
    messageId = posted.id;
  } catch (error) {
    logger.warn("Could not post introduction", {
      error: errorText(error),
    });
    await releaseIntro(claim.entryId);
    await say("failed");
    return;
  }

  await noteIntro({
    discordId,
    username,
    joinedAt: interaction.inCachedGuild() ? interaction.member.joinedAt : null,
    channelId: channel.id,
    messageId,
  });
  await noteMemberPost(discordId, messageId, "intro");
  const topics = topicsOf(written);
  await addWaiting(discordId, { channelId: channel.id, messageId, topics });
  const events = await track({
    discordId,
    username,
    metrics: { messages: 1 },
    passiveXp: XP_VALUES.message,
  });
  await applyLevelRoles(guild, discordId, events);
  const { text, components } = await meanwhile(interaction, topics, lang);
  await interaction.editReply({
    embeds: [
      successEmbed(
        tOnboarding(lang, "intro_done_title"),
        [
          tOnboarding(lang, "intro_done_body"),
          ...progressLines(events, lang),
          ...(text ? ["", text] : []),
        ].join("\n"),
      ),
    ],
    components,
  });
}

async function pressButton(
  interaction: ButtonInteraction,
  action: string,
  lang: Lang,
): Promise<void> {
  if (action === "intro") {
    await openIntro(interaction, lang);
  } else if (action === "about") {
    await interaction.reply({
      ...(await aboutView(interaction, lang)),
      flags: MessageFlags.Ephemeral,
    });
  }
}

export const onboardingComponents: ComponentHandler = {
  prefix: "welcome",
  async execute(interaction, [action]): Promise<void> {
    const lang = await getLang();
    if (interaction.isButton()) {
      await pressButton(interaction, action, lang);
    } else if (interaction.isModalSubmit()) {
      await submitIntro(interaction, lang);
    }
  },
};
