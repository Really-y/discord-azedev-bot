import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import type { APIEmbedField, EmbedBuilder } from "discord.js";
import { isMotivationType, MOTIVATION_TYPES } from "../domain/motivation.js";
import type { MotivationType } from "../domain/motivation.js";
import {
  QUIZ_LENGTH,
  QUIZ_OPTIONS,
  decodeAnswers,
  encodeAnswers,
  scoreQuiz,
} from "../domain/quiz.js";
import type { QuizResult } from "../domain/quiz.js";
import { MOTIVATION_EMOJI, tQuiz } from "../i18n/quiz.js";
import type { QuizKey } from "../i18n/quiz.js";
import type { Lang } from "../i18n/translate.js";
import {
  claimShare,
  deleteMotivation,
  getMotivation,
  releaseShare,
  saveMotivation,
} from "../services/quiz.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler, ComponentInteraction } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { isTimedOut } from "../utils/timeout.js";

const PREFIX = "quiz";
const LETTERS = ["A", "B", "C", "D"] as const;

interface QuizView {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

function button(
  id: string,
  label: string,
  style: ButtonStyle = ButtonStyle.Secondary,
): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(`${PREFIX}:${id}`)
    .setLabel(label)
    .setStyle(style);
}

function row(...buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

export function introView(lang: Lang, saved: MotivationType | null): QuizView {
  const buttons = [button("start", tQuiz(lang, "start"), ButtonStyle.Primary)];
  if (saved) {
    buttons[0].setLabel(tQuiz(lang, "retake"));
    buttons.push(button("delete", tQuiz(lang, "delete")));
    return {
      embeds: [
        infoEmbed(
          tQuiz(lang, "result_title", {
            emoji: MOTIVATION_EMOJI[saved],
            type: tQuiz(lang, `type_${saved}`),
          }),
          [tQuiz(lang, "intro_current"), tQuiz(lang, `about_${saved}`)].join(
            "\n\n",
          ),
        )
          .addFields(waysField(lang, saved))
          .setFooter({ text: tQuiz(lang, "disclaimer_saved") }),
      ],
      components: [row(...buttons)],
    };
  }
  return {
    embeds: [
      infoEmbed(
        tQuiz(lang, "intro_title"),
        tQuiz(lang, "intro_body"),
      ).setFooter({ text: tQuiz(lang, "disclaimer") }),
    ],
    components: [row(...buttons)],
  };
}

/** The question after `answers`, or the submit screen once all are answered. */
function questionView(lang: Lang, answers: MotivationType[]): QuizView {
  const previous = answers.slice(0, -1);
  const back =
    previous.length > 0 ? `answer:${encodeAnswers(previous)}` : "start";
  const backButton = button(back, tQuiz(lang, "back"));

  if (answers.length === QUIZ_LENGTH) {
    const submit = `submit:${encodeAnswers(answers)}`;
    return {
      embeds: [
        infoEmbed(tQuiz(lang, "review_title"), tQuiz(lang, "review_body")),
      ],
      components: [
        row(
          button(submit, tQuiz(lang, "submit"), ButtonStyle.Success),
          backButton,
        ),
      ],
    };
  }

  const number = answers.length + 1;
  const options = QUIZ_OPTIONS[answers.length];
  const lines = options.map(
    (type, i) =>
      `**${LETTERS[i]}.** ${tQuiz(lang, `q${number}_${type}` as QuizKey)}`,
  );
  const buttons = options.map((type, i) =>
    button(
      `answer:${encodeAnswers([...answers, type])}`,
      LETTERS[i],
      ButtonStyle.Primary,
    ),
  );
  if (answers.length > 0) buttons.push(backButton);
  return {
    embeds: [
      infoEmbed(
        tQuiz(lang, "progress", { number, total: QUIZ_LENGTH }),
        `**${tQuiz(lang, `q${number}` as QuizKey)}**\n\n${lines.join("\n\n")}`,
      ),
    ],
    components: [row(...buttons)],
  };
}

function waysField(lang: Lang, type: MotivationType): APIEmbedField {
  const value = tQuiz(lang, `ways_${type}`)
    .split("\n")
    .map((way, i) => `${i + 1}. ${way}`)
    .join("\n");
  return { name: tQuiz(lang, "ways_title"), value };
}

/**
 * Answers that point in no single direction get no label. The member may still
 * choose one for their quests, which says more than two answers out of six.
 */
function mixedView(
  lang: Lang,
  answers: MotivationType[],
  saved: MotivationType | null,
): QuizView {
  const { counts } = scoreQuiz(answers);
  const choices = MOTIVATION_TYPES.filter((type) => counts[type] >= 2);
  const embed = brandEmbed(
    tQuiz(lang, "mixed_title"),
    [
      tQuiz(lang, "mixed_body"),
      countsLine(lang, counts),
      ...(saved
        ? [
            tQuiz(lang, "mixed_saved", {
              emoji: MOTIVATION_EMOJI[saved],
              type: tQuiz(lang, `type_${saved}`),
            }),
          ]
        : []),
      tQuiz(lang, "mixed_choose"),
    ].join("\n\n"),
  ).setFooter({ text: tQuiz(lang, "disclaimer") });
  return {
    embeds: [embed],
    components: [
      row(
        ...choices.map((type) =>
          button(
            `pick:${type}`,
            `${MOTIVATION_EMOJI[type]} ${tQuiz(lang, `type_${type}`)}`,
            ButtonStyle.Primary,
          ),
        ),
        button("start", tQuiz(lang, "retake")),
        ...(saved ? [button("delete", tQuiz(lang, "delete"))] : []),
      ),
    ],
  };
}

function countsLine(lang: Lang, counts: QuizResult["counts"]): string {
  return tQuiz(lang, "counts", {
    counts: MOTIVATION_TYPES.map(
      (type) => `${tQuiz(lang, `type_${type}`)} ${counts[type]}`,
    ).join(" · "),
  });
}

type ResultState = "saved" | "shared" | "not_saved";

function resultView(
  lang: Lang,
  type: MotivationType,
  answers: MotivationType[],
  state: ResultState,
): QuizView {
  const body = [
    tQuiz(lang, `about_${type}`),
    countsLine(lang, scoreQuiz(answers).counts),
  ];
  if (state === "shared") body.push(tQuiz(lang, "shared"));

  const embed = brandEmbed(
    tQuiz(lang, "result_title", {
      emoji: MOTIVATION_EMOJI[type],
      type: tQuiz(lang, `type_${type}`),
    }),
    body.join("\n\n"),
  )
    .addFields(waysField(lang, type), {
      name: tQuiz(lang, "changes_title"),
      value: tQuiz(lang, state === "not_saved" ? "not_saved" : "changes_body"),
    })
    .setFooter({ text: tQuiz(lang, "disclaimer") });

  const buttons = [button("start", tQuiz(lang, "retake"))];
  if (state !== "not_saved") {
    buttons.push(button("delete", tQuiz(lang, "delete"), ButtonStyle.Danger));
  }
  if (state === "saved") {
    const share = `share:${encodeAnswers(answers)}`;
    buttons.unshift(button(share, tQuiz(lang, "share"), ButtonStyle.Primary));
  }
  return { embeds: [embed], components: [row(...buttons)] };
}

async function replyStale(
  interaction: ComponentInteraction,
  lang: Lang,
): Promise<void> {
  await interaction.reply({
    content: tQuiz(lang, "stale"),
    flags: MessageFlags.Ephemeral,
  });
}

/** The bot must not write where the member could not. */
function mayPostHere(interaction: ComponentInteraction): boolean {
  const needed = interaction.channel?.isThread()
    ? PermissionFlagsBits.SendMessagesInThreads
    : PermissionFlagsBits.SendMessages;
  return (
    !isTimedOut(interaction) &&
    (interaction.memberPermissions?.has(needed) ?? false)
  );
}

async function shareResult(
  interaction: ComponentInteraction,
  answers: MotivationType[],
  lang: Lang,
): Promise<void> {
  const { id: discordId } = interaction.user;
  const { preferred } = scoreQuiz(answers);
  // Deleted, or replaced by a newer result in another message.
  if (!preferred || (await getMotivation(discordId)) !== preferred) {
    return replyStale(interaction, lang);
  }
  if (!mayPostHere(interaction)) {
    await interaction.reply({
      content: tQuiz(lang, "share_not_allowed"),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  if (!claimShare(discordId)) {
    await interaction.reply({
      content: tQuiz(lang, "already_shared"),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();
  const posted = await postResult(interaction, preferred, lang);
  if (!posted) {
    releaseShare(discordId);
    await interaction.followUp({
      content: tQuiz(lang, "share_failed"),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.editReply(resultView(lang, preferred, answers, "shared"));
}

async function postResult(
  interaction: ComponentInteraction,
  type: MotivationType,
  lang: Lang,
): Promise<boolean> {
  const { channel } = interaction;
  if (!channel?.isSendable()) return false;
  const embed = brandEmbed(
    "🧭",
    tQuiz(lang, "public_body", {
      user: `<@${interaction.user.id}>`,
      emoji: MOTIVATION_EMOJI[type],
      type: tQuiz(lang, `type_${type}`),
      line: tQuiz(lang, `line_${type}`),
    }),
  ).setFooter({ text: tQuiz(lang, "public_footer") });
  try {
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    return true;
  } catch (error) {
    logger.warn("Could not share quiz result", {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export const quizComponents: ComponentHandler = {
  prefix: PREFIX,
  async execute(interaction, [action, code]) {
    if (!interaction.isButton()) return;
    const lang = await getLang();

    if (action === "start") {
      await interaction.update(questionView(lang, []));
      return;
    }
    if (action === "delete") {
      await deleteMotivation(interaction.user.id);
      await interaction.update({
        embeds: [
          infoEmbed(tQuiz(lang, "deleted_title"), tQuiz(lang, "deleted_body")),
        ],
        components: [row(button("start", tQuiz(lang, "retake")))],
      });
      return;
    }

    if (action === "pick" && isMotivationType(code)) {
      const { id, username } = interaction.user;
      const saved = await saveMotivation(id, username, code);
      await interaction.update(
        saved
          ? introView(lang, code)
          : {
              embeds: [
                infoEmbed(tQuiz(lang, "mixed_title"), tQuiz(lang, "not_saved")),
              ],
              components: [],
            },
      );
      return;
    }

    const answers = decodeAnswers(code);
    if (!answers) return replyStale(interaction, lang);
    if (action === "answer") {
      await interaction.update(questionView(lang, answers));
      return;
    }
    if (answers.length !== QUIZ_LENGTH) return replyStale(interaction, lang);

    if (action === "submit") {
      const { id, username } = interaction.user;
      const { preferred } = scoreQuiz(answers);
      if (!preferred) {
        const saved = await getMotivation(id);
        await interaction.update(mixedView(lang, answers, saved));
        return;
      }
      const saved = await saveMotivation(id, username, preferred);
      await interaction.update(
        resultView(lang, preferred, answers, saved ? "saved" : "not_saved"),
      );
      return;
    }
    if (action === "share") return shareResult(interaction, answers, lang);
    return replyStale(interaction, lang);
  },
};
