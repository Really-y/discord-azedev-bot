import {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { ButtonInteraction, ModalSubmitInteraction } from "discord.js";
import type { DailyQuestion } from "@prisma/client";
import { isMeaningful } from "../domain/messageQuality.js";
import { applyLevelRoles, progressLines } from "../services/celebrations.js";
import {
  claimAnswer,
  countAnswers,
  findFellowAnswer,
  getQuestion,
  isOpen,
  postAnswer,
  releasePost,
  reservePost,
} from "../services/dailyQuestion.js";
import type { ClaimResult } from "../services/dailyQuestion.js";
import { track } from "../services/progress.js";
import type { ProgressEvent } from "../services/progress.js";
import { getLang, getPingRoleId } from "../services/settings.js";
import { roleProblem } from "../services/setup.js";
import { tDaily } from "../i18n/daily.js";
import type { ComponentHandler, ComponentInteraction } from "../types/index.js";
import { DAILY_ANSWER_REWARD } from "../utils/constants.js";
import {
  errorEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { isTimedOut } from "../utils/timeout.js";
import { errorText } from "../utils/errorText.js";

const MIN_ANSWER_LENGTH = 10;
const MAX_ANSWER_LENGTH = 1000;
const PLACEHOLDER_LIMIT = 100;

const CLAIM_TEXT = {
  claimed: "answered_reward",
  already: "answered_already",
  closed: "answered_closed",
  untracked: "answered_untracked",
} as const satisfies Record<ClaimResult, string>;

async function openAnswerModal(
  interaction: ButtonInteraction,
  questionId: string,
): Promise<void> {
  const [lang, question] = await Promise.all([
    getLang(),
    getQuestion(questionId),
  ]);
  if (!question) {
    await interaction.reply({
      embeds: [
        warningEmbed(tDaily(lang, "gone_title"), tDaily(lang, "gone_body")),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  // Not after they have written something.
  if (!(await isOpen(question))) {
    await interaction.reply({
      embeds: [
        warningEmbed(tDaily(lang, "closed_title"), tDaily(lang, "closed_body")),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const input = new TextInputBuilder()
    .setCustomId("answer")
    .setLabel(tDaily(lang, "modal_label"))
    .setPlaceholder(question.question.slice(0, PLACEHOLDER_LIMIT))
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(MIN_ANSWER_LENGTH)
    .setMaxLength(MAX_ANSWER_LENGTH)
    .setRequired(true);
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`daily:submit:${question.id}`)
      .setTitle(tDaily(lang, "modal_title"))
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input),
      ),
  );
}

/**
 * Where the bot may post this answer, best first: only where the member could
 * write it themselves. The form can be opened in any channel.
 */
function writablePlaces(
  interaction: ModalSubmitInteraction,
  { channelId, threadId }: DailyQuestion,
): string[] {
  if (isTimedOut(interaction)) return [];
  const places = [threadId, channelId].filter((id) => id !== null);
  const channel =
    channelId && interaction.inCachedGuild()
      ? interaction.guild.channels.cache.get(channelId)
      : null;
  const permissions = channel?.permissionsFor(interaction.user.id);
  if (permissions) {
    // Without this one the others are still set, but mean nothing.
    if (!permissions.has(PermissionFlagsBits.ViewChannel)) return [];
    const inChannel = permissions.has(PermissionFlagsBits.SendMessages);
    if (!threadId) return inChannel ? places : [];
    if (!permissions.has(PermissionFlagsBits.SendMessagesInThreads)) return [];
    return inChannel ? places : [threadId];
  }
  const mayWrite =
    interaction.memberPermissions?.any([
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
    ]) ?? true;
  return mayWrite ? places : [];
}

async function postRefusal(
  interaction: ModalSubmitInteraction,
  question: DailyQuestion | null,
  places: string[],
  text: string,
): Promise<
  | "refused_gone"
  | "refused_old"
  | "refused_muted"
  | "refused_wordless"
  | "refused_limit"
  | null
> {
  if (!question) return "refused_gone";
  if (!(await isOpen(question))) return "refused_old";
  if (places.length === 0) return "refused_muted";
  // Written by hand it would not count either.
  if (!isMeaningful(text)) return "refused_wordless";
  return reservePost(question.id, interaction.user.id) ? null : "refused_limit";
}

async function submitAnswer(
  interaction: ModalSubmitInteraction,
  questionId: string,
): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const lang = await getLang();
  const { id: discordId, username } = interaction.user;
  const text = interaction.fields.getTextInputValue("answer").trim();

  // Discord checks the length too, but counts surrounding spaces.
  if (text.length < MIN_ANSWER_LENGTH) {
    await interaction.editReply({
      embeds: [
        warningEmbed(
          tDaily(lang, "too_short_title"),
          tDaily(lang, "too_short_body", { min: MIN_ANSWER_LENGTH }),
        ),
      ],
    });
    return;
  }
  const question = await getQuestion(questionId);
  const places = question ? writablePlaces(interaction, question) : [];
  const refusal = await postRefusal(interaction, question, places, text);
  if (!question || refusal) {
    await interaction.editReply({
      embeds: [
        warningEmbed(
          tDaily(lang, "answer_failed_title"),
          tDaily(lang, refusal ?? "refused_gone", { answer: text }),
        ),
      ],
    });
    return;
  }

  // Posted before claiming, so a failed post does not use up the first answer.
  const channelId = await postAnswer(
    interaction.client,
    question,
    places,
    discordId,
    text,
  );
  if (!channelId) {
    releasePost(question.id, discordId);
    await interaction.editReply({
      embeds: [
        errorEmbed(
          tDaily(lang, "answer_failed_title"),
          tDaily(lang, "answer_failed_body", { answer: text }),
        ),
      ],
    });
    return;
  }

  const claim = await claimAnswer(question, discordId, username);
  let events: ProgressEvent[] = [];
  if (claim === "claimed") {
    events = await track({
      discordId,
      username,
      metrics: { dailyAnswers: 1 },
      ...DAILY_ANSWER_REWARD,
    });
    if (interaction.guild) {
      await applyLevelRoles(interaction.guild, discordId, events);
    }
  }

  const [count, fellow] = await Promise.all([
    countAnswers(question.id),
    findFellowAnswer(interaction.client, question, channelId, discordId),
  ]);
  const lines = [
    tDaily(lang, "answered_where", { channel: `<#${channelId}>` }),
    tDaily(lang, CLAIM_TEXT[claim], {
      points: DAILY_ANSWER_REWARD.points.amount,
      xp: DAILY_ANSWER_REWARD.xp,
    }),
    ...progressLines(events, lang),
  ];
  if (fellow) {
    const user = `<@${fellow.discordId}>`;
    lines.push("", tDaily(lang, "answered_fellow", { user, url: fellow.url }));
  } else if (claim === "claimed" && count === 1) {
    lines.push("", tDaily(lang, "answered_first"));
  }
  await interaction.editReply({
    embeds: [successEmbed(tDaily(lang, "answered_title"), lines.join("\n"))],
  });
}

async function togglePing(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const [lang, roleId] = await Promise.all([getLang(), getPingRoleId()]);
  if (!roleId) {
    await interaction.editReply({
      embeds: [
        warningEmbed(
          tDaily(lang, "ping_none_title"),
          tDaily(lang, "ping_none_body"),
        ),
      ],
    });
    return;
  }

  const { roles } = interaction.member;
  const hadRole = roles.cache.has(roleId);
  try {
    const role = await interaction.guild.roles.fetch(roleId);
    if (!hadRole && (!role || roleProblem(interaction.guild, role))) {
      throw new Error("The ping role is missing or not safe to hand out");
    }
    await (hadRole ? roles.remove(roleId) : roles.add(roleId));
  } catch (error) {
    logger.warn("Could not change the ping role", {
      error: errorText(error),
    });
    await interaction.editReply({
      embeds: [
        errorEmbed(
          tDaily(lang, "ping_failed_title"),
          tDaily(lang, "ping_failed_body"),
        ),
      ],
    });
    return;
  }
  const state = hadRole ? "off" : "on";
  await interaction.editReply({
    embeds: [
      successEmbed(
        tDaily(lang, `ping_${state}_title`),
        tDaily(lang, `ping_${state}_body`),
      ),
    ],
  });
}

export const dailyComponents: ComponentHandler = {
  prefix: "daily",
  async execute(interaction: ComponentInteraction, args: string[]) {
    const [action, questionId = ""] = args;
    if (interaction.isModalSubmit()) {
      if (action === "submit") await submitAnswer(interaction, questionId);
      return;
    }
    if (!interaction.isButton()) return;
    if (action === "answer") await openAnswerModal(interaction, questionId);
    if (action === "ping") await togglePing(interaction);
  },
};

/** The notification button on questions posted before custom IDs had prefixes. */
export const legacyDailyPing: ComponentHandler = {
  prefix: "daily_ping_toggle",
  async execute(interaction: ComponentInteraction) {
    if (interaction.isButton()) await togglePing(interaction);
  },
};
