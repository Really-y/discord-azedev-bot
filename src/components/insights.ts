import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} from "discord.js";
import type { BaseInteraction, EmbedBuilder } from "discord.js";
import { POSTING_WINDOW_HOURS } from "../domain/health.js";
import {
  DIMENSIONS,
  FACTS,
  MIN_ACTIVE_DAYS,
  repliesInTen,
  stepSignal,
} from "../domain/insights.js";
import type { Dimension, Step, StepSignal } from "../domain/insights.js";
import type { MotivationType } from "../domain/motivation.js";
import { tInsights } from "../i18n/insights.js";
import type { Lang } from "../i18n/translate.js";
import { hasAi } from "../services/ai.js";
import { getUnanswered, questionButtons } from "../services/dailyQuestion.js";
import { loadCommunityHealth } from "../services/health.js";
import {
  claimReflection,
  generateReflection,
  giveInsightsConsent,
  loadInsights,
  withdrawInsightsConsent,
} from "../services/insights.js";
import type { InsightsResult, ReadyReport } from "../services/insights.js";
import { getLang } from "../services/settings.js";
import { findWaiting } from "../services/waitingMessages.js";
import type { OpenMessage } from "../services/waitingMessages.js";
import type { ComponentHandler, ComponentInteraction } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { messageUrl } from "../utils/text.js";
import { clock, dayKey, weekNumber } from "../utils/time.js";

const PREFIX = "insights";
interface InsightsView {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

function button(
  action: "consent" | "reflect" | "withdraw",
  label: string,
  style: ButtonStyle,
): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(`${PREFIX}:${action}`)
    .setLabel(label)
    .setStyle(style);
}

function row(...buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

function consentView(lang: Lang): InsightsView {
  return {
    embeds: [
      infoEmbed(
        tInsights(lang, "consent_title"),
        tInsights(lang, "consent_body"),
      ).setFooter({ text: tInsights(lang, "disclaimer") }),
    ],
    components: [
      row(
        button(
          "consent",
          tInsights(lang, "consent_button"),
          ButtonStyle.Success,
        ),
      ),
    ],
  };
}

/** "replies: 23 (before: 15)" for whatever there is; zeros are left out. */
function factLines(
  lang: Lang,
  { signals, before, days }: ReadyReport,
): string[] {
  return DIMENSIONS.flatMap((dimension) => {
    const facts = FACTS[dimension]
      .filter((signal) => signals[signal] > 0 || (before?.[signal] ?? 0) > 0)
      .map((signal) => {
        const count = signals[signal];
        const shown =
          tInsights(lang, `fact_${signal}`, { count }) +
          (signal === "activeDays" ? `/${days}` : "");
        return before
          ? `${shown} ${tInsights(lang, "before", { count: before[signal] })}`
          : shown;
      });
    const share = dimension === "connection" ? repliesInTen(signals) : null;
    if (share) facts.push(tInsights(lang, "reply_share", { count: share }));
    if (facts.length === 0) return [];
    return [`${tInsights(lang, `dim_${dimension}`)}: ${facts.join(" · ")}`];
  });
}

/** What the counts are compared with: the member's own past, if anything. */
function comparisonText(lang: Lang, { before, weeks }: ReadyReport): string {
  if (before) return tInsights(lang, "versus");
  if (!weeks) return tInsights(lang, "no_comparison");
  return tInsights(lang, "last_weeks", {
    replies: weeks.now.replies,
    days: weeks.now.activeDays,
    repliesBefore: weeks.before.replies,
    daysBefore: weeks.before.activeDays,
  });
}

/** Who does everything regularly gets another idea each week. */
function balancedStep({ signals }: ReadyReport): 0 | 1 | 2 | 3 | 4 | 5 {
  const idea = (weekNumber(dayKey()) % 6) as 0 | 1 | 2 | 3 | 4 | 5;
  // Going back to a question takes one that they have answered.
  return idea === 3 && signals.questionsAnswered === 0 ? 1 : idea;
}

type StepName = Dimension | `${Dimension}_${MotivationType}`;

function stepName({ dimension, motivation }: Step): StepName {
  return motivation ? `${dimension}_${motivation}` : dimension;
}

function stepText(lang: Lang, step: Step): string {
  return tInsights(lang, `step_${stepName(step)}`);
}

/** What came of the step from last time, or so far of the current one. */
function progressText(
  lang: Lang,
  { progress, isStepNew }: ReadyReport,
): string | null {
  if (!progress) return null;
  const { count, signal } = progress;
  const done =
    count > 0
      ? tInsights(lang, "since", {
          fact: tInsights(lang, `fact_${signal}`, { count }),
        })
      : null;
  if (!isStepNew) return done;
  return [
    tInsights(lang, "last_step", { step: stepText(lang, progress.step) }),
    done ?? tInsights(lang, "last_step_skipped"),
  ].join("\n");
}

function reportEmbed(
  lang: Lang,
  report: ReadyReport,
  motivation: MotivationType | null,
  { target, liveliest }: Surroundings,
): EmbedBuilder {
  const { signals, step, isStepNew } = report;
  const embed = brandEmbed(
    tInsights(lang, "report_title"),
    [
      tInsights(lang, "report_intro"),
      "",
      ...factLines(lang, report),
      "",
      `-# ${comparisonText(lang, report)}`,
      ...(hasAi() ? [`-# ${tInsights(lang, "ai_note")}`] : []),
    ].join("\n"),
  ).setFooter({ text: tInsights(lang, "disclaimer") });

  if (motivation) {
    embed.addFields({
      name: tInsights(lang, "enjoy_title"),
      value: [
        tInsights(lang, `enjoy_${motivation}`, { ...signals }),
        tInsights(lang, report.doesWhatTheyEnjoy ? "enjoy_yes" : "enjoy_no"),
      ].join("\n"),
    });
  }
  const progress = progressText(lang, report);
  if (isStepNew && progress) {
    embed.addFields({
      name: tInsights(lang, "last_step_title"),
      value: progress,
    });
  }
  embed.addFields({
    name: tInsights(lang, "step_title"),
    value: [
      step
        ? stepText(lang, step)
        : tInsights(lang, `step_balanced_${balancedStep(report)}`),
      ...(target ? [target.text] : []),
      ...(!isStepNew && progress ? [progress] : []),
      ...(motivation ? [] : [tInsights(lang, "quiz_hint")]),
      `-# ${tInsights(lang, "when_hint")}`,
    ].join("\n"),
  });
  if (liveliest !== null) {
    embed.addFields({
      name: tInsights(lang, "live_title"),
      value: tInsights(lang, "live_body", {
        from: clock(liveliest),
        to: clock(liveliest + POSTING_WINDOW_HOURS),
      }),
    });
  }
  if (report.veryActive) {
    embed.addFields({
      name: tInsights(lang, "rest_title"),
      value: tInsights(lang, "rest_body"),
    });
  }
  return embed;
}

/** What a member who has done little yet is asked for (`start_*`). */
const START_ASKS_FOR: Record<MotivationType, StepSignal | null> = {
  helper: "replies",
  connector: null,
  achiever: "questsCompleted",
  explorer: null,
};

interface Target {
  text: string;
  /** Set when the target is the daily question. */
  questionId?: string;
}

interface Surroundings {
  target: Target | null;
  /** First hour of the liveliest window, null when that is not known. */
  liveliest: number | null;
}

/** Which waiting messages are what the step is about. */
const SUITS: Partial<Record<StepName, (entry: OpenMessage) => boolean>> = {
  contribution_helper: (entry) => entry.isNewcomer,
  curiosity_helper: (entry) => entry.shared.length === 0,
};

/**
 * Something real to start with. Where to write is the hard part of "write a
 * reply", so the step comes with a message that waits for one, or with the
 * question of the day.
 */
async function findTarget(
  interaction: BaseInteraction,
  lang: Lang,
  signal: StepSignal,
  suits?: (entry: OpenMessage) => boolean,
): Promise<Target | null> {
  if (signal === "questsCompleted") return null;
  const question = await getUnanswered(interaction.user.id);
  const asQuestion = question && {
    text: tInsights(lang, "target_question", { question: question.question }),
    questionId: question.id,
  };
  if (signal === "dailyAnswers") return asQuestion;
  const inGuild = interaction.inCachedGuild() ? interaction : null;
  const [waiting] = inGuild ? await findWaiting(inGuild.member, suits) : [];
  // Another message would not be what the step asks for.
  if (!inGuild || !waiting) return suits ? null : asQuestion;
  const { channelId, messageId } = waiting;
  return {
    text: tInsights(lang, "target_waiting", {
      channel: channelId,
      url: messageUrl(inGuild.guildId, channelId, messageId),
    }),
  };
}

/** Steps for which the member picks the person, channel or time themselves. */
const SELF_DIRECTED: readonly StepName[] = [
  "connection_connector",
  "connection_explorer",
  "consistency_connector",
  "consistency_achiever",
  "consistency_explorer",
  "curiosity",
  "curiosity_connector",
  "curiosity_achiever",
  "curiosity_explorer",
];

async function lookAround(
  interaction: BaseInteraction,
  lang: Lang,
  { report, motivation, possible }: Extract<InsightsResult, { access: "ok" }>,
): Promise<Surroundings> {
  if (report.status === "thin") {
    // Someone who only reads starts with less than writing.
    if (report.activeDays === 0) return { target: null, liveliest: null };
    const signal = motivation
      ? START_ASKS_FOR[motivation]
      : // Every other week something else, for those who stay at the start.
        possible.hasDailyQuestion && weekNumber(dayKey()) % 2 === 0
        ? "dailyAnswers"
        : null;
    return {
      target: signal && (await findTarget(interaction, lang, signal)),
      liveliest: null,
    };
  }
  const { step } = report;
  const isOwnChoice = step
    ? SELF_DIRECTED.includes(stepName(step))
    : balancedStep(report) !== 0;
  const [target, health] = await Promise.all([
    isOwnChoice
      ? null
      : step
        ? findTarget(interaction, lang, stepSignal(step), SUITS[stepName(step)])
        : findTarget(interaction, lang, "replies"),
    loadCommunityHealth(),
  ]);
  // The step was given earlier, and today's question is answered.
  const next =
    step && !target && stepSignal(step) === "dailyAnswers"
      ? { text: tInsights(lang, "target_next_question") }
      : null;
  return {
    target: target ?? next,
    liveliest: health?.report.bestHour ?? null,
  };
}

/** The member's own report, or what is needed before there is one. */
export async function showInsights(
  interaction: BaseInteraction,
): Promise<InsightsView> {
  const [lang, result] = await Promise.all([
    getLang(),
    loadInsights(interaction.user.id, { isShown: true }),
  ]);
  if (result.access === "no_consent") return consentView(lang);
  if (result.access === "opted_out") {
    return {
      embeds: [
        infoEmbed(
          tInsights(lang, "consent_title"),
          tInsights(lang, "opted_out"),
        ),
      ],
      components: [],
    };
  }

  const { report, motivation } = result;
  const surroundings = await lookAround(interaction, lang, result);
  const { target } = surroundings;
  const withdraw = button(
    "withdraw",
    tInsights(lang, "withdraw"),
    ButtonStyle.Secondary,
  );
  const answer = target?.questionId
    ? questionButtons(target.questionId, lang, false).components
    : [];
  if (report.status === "thin") {
    const start =
      report.activeDays === 0
        ? "start_silent"
        : motivation
          ? (`start_${motivation}` as const)
          : target?.questionId
            ? "start"
            : "start_no_question";
    const embed = infoEmbed(
      tInsights(lang, "thin_title"),
      tInsights(lang, "thin_body", {
        days: report.activeDays,
        needed: MIN_ACTIVE_DAYS,
      }),
    )
      .addFields({
        name: tInsights(lang, "step_title"),
        value: [
          tInsights(lang, start),
          ...(target ? [target.text] : []),
          ...(motivation ? [] : [tInsights(lang, "quiz_hint")]),
        ].join("\n"),
      })
      .setFooter({ text: tInsights(lang, "disclaimer") });
    return { embeds: [embed], components: [row(...answer, withdraw)] };
  }

  const embed = reportEmbed(lang, report, motivation, surroundings);
  if (!hasAi()) {
    return { embeds: [embed], components: [row(...answer, withdraw)] };
  }
  const reflect = button(
    "reflect",
    tInsights(lang, "ai_button"),
    answer.length > 0 ? ButtonStyle.Secondary : ButtonStyle.Primary,
  );
  return {
    embeds: [embed],
    components: [row(...answer, reflect, withdraw)],
  };
}

async function reflect(
  interaction: ComponentInteraction,
  lang: Lang,
): Promise<void> {
  const { id: discordId } = interaction.user;
  const result = await loadInsights(discordId);
  // Consent withdrawn, or the data aged out, since the report was shown.
  if (result.access !== "ok" || result.report.status !== "ready") {
    await interaction.reply({
      ...(await showInsights(interaction)),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const minutes = claimReflection(discordId);
  if (minutes > 0) {
    await interaction.reply({
      content: tInsights(lang, "ai_cooldown", { minutes }),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const text = await generateReflection(result.report, lang);
  const embed = brandEmbed(
    tInsights(lang, "ai_title"),
    text ?? tInsights(lang, "ai_down"),
  ).setFooter({ text: tInsights(lang, text ? "ai_footer" : "disclaimer") });
  await interaction.editReply({ embeds: [embed] });
}

export const insightsComponents: ComponentHandler = {
  prefix: PREFIX,
  async execute(interaction, [action]) {
    if (!interaction.isButton()) return;
    const lang = await getLang();
    const { id: discordId, username } = interaction.user;

    if (action === "reflect") return reflect(interaction, lang);
    if (action === "withdraw") {
      await withdrawInsightsConsent(discordId);
      await interaction.update({
        embeds: [
          infoEmbed(
            tInsights(lang, "withdrawn_title"),
            tInsights(lang, "withdrawn_body"),
          ),
        ],
        components: [],
      });
      return;
    }
    if (action === "consent") {
      const before = await loadInsights(discordId);
      if (before.access === "no_consent") {
        await giveInsightsConsent(discordId, username);
      }
    }
    await interaction.update(await showInsights(interaction));
  },
};
