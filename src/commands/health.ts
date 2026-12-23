import { SlashCommandBuilder } from "discord.js";
import type { APIEmbedField, EmbedBuilder } from "discord.js";
import { formatAverage } from "../components/pulse.js";
import {
  LIFECYCLE_STAGES,
  MIN_HISTORY_DAYS,
  PERIOD_DAYS,
  heatStrip,
  recommend,
} from "../domain/health.js";
import type {
  Figure,
  HealthReport,
  Recommendation,
} from "../domain/health.js";
import { tHealth } from "../i18n/health.js";
import { tPulse } from "../i18n/pulse.js";
import type { Lang } from "../i18n/translate.js";
import { loadCommunityHealth } from "../services/health.js";
import type { CommunityHealth } from "../services/health.js";
import { isBotAdmin } from "../services/permissions.js";
import { getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";

type Format = (value: number, lang: Lang) => string;

const percent: Format = (value) => `${Math.round(value * 100)}%`;
const signedPercent: Format = (value) =>
  `${value > 0 ? "+" : ""}${Math.round(value * 100)}%`;
const minutes: Format = (value, lang) =>
  value < 90
    ? tHealth(lang, "minutes", { value: Math.round(value) })
    : tHealth(lang, "hours", { value: formatAverage(lang, value / 60) });
const average: Format = (value, lang) => formatAverage(lang, value);

const RECOMMENDATION_FORMAT: Record<Recommendation["key"], Format> = {
  first_reply_rate: percent,
  first_reply_time: minutes,
  activation: percent,
  retention: percent,
  weekly_drop: signedPercent,
  pulse_low: average,
  concentration: percent,
  cooling: percent,
  daily_question: percent,
  stickiness: percent,
  helping: average,
};

function show(lang: Lang, figure: Figure, format: Format): string {
  return typeof figure === "number"
    ? format(figure, lang)
    : tHealth(lang, figure);
}

function showCount(lang: Lang, figure: Figure): string {
  return figure === "few"
    ? tHealth(lang, "few_count")
    : show(lang, figure, String);
}

function hoursText(lang: Lang, { hours, bestHour }: HealthReport): string {
  if (!hours || bestHour === null) return tHealth(lang, "hours_few");
  const clock = (hour: number) =>
    `${String(hour % 24).padStart(2, "0")}:00`;
  return [
    "```",
    "00    06    12    18",
    heatStrip(hours),
    "```",
    tHealth(lang, "best_window", {
      from: clock(bestHour),
      to: clock(bestHour + 3),
    }),
  ].join("\n");
}

function pulseText(lang: Lang, pulse: CommunityHealth["pulse"]): string {
  if (!pulse) return tHealth(lang, "pulse_none");
  const dimension = tPulse(lang, `name_${pulse.dimension}`);
  if (!pulse.result) return tHealth(lang, "pulse_few", { dimension });
  return tHealth(lang, "pulse_value", {
    dimension,
    average: formatAverage(lang, pulse.result.average),
    votes: pulse.result.votes,
  });
}

function figureFields(
  lang: Lang,
  { report, pulse }: CommunityHealth,
): APIEmbedField[] {
  const line = (
    key: Parameters<typeof tHealth>[1],
    figure: Figure,
    format: Format,
  ) => tHealth(lang, key, { value: show(lang, figure, format) });
  const count = (key: Parameters<typeof tHealth>[1], figure: Figure) =>
    tHealth(lang, key, { value: showCount(lang, figure) });

  return [
    {
      name: tHealth(lang, "activity_title"),
      value: [
        count("weekly_active", report.weeklyActive),
        line("weekly_change", report.weeklyChange, signedPercent),
        line("stickiness", report.stickiness, percent),
      ].join("\n"),
    },
    {
      name: tHealth(lang, "lifecycle_title"),
      value: LIFECYCLE_STAGES.map((stage) =>
        count(`stage_${stage}`, report.lifecycle[stage]),
      ).join("\n"),
    },
    {
      name: tHealth(lang, "newcomers_title"),
      value: [
        line("activation", report.activation, percent),
        line("first_reply_rate", report.firstReplyRate, percent),
        line("first_reply_time", report.firstReplyMinutes, minutes),
        line("retention", report.retention, percent),
      ].join("\n"),
    },
    {
      name: tHealth(lang, "participation_title"),
      value: [
        typeof report.concentration === "number"
          ? tHealth(lang, "concentration", {
              people: report.concentrationPeople,
              value: percent(report.concentration, lang),
            })
          : tHealth(lang, "concentration_few"),
        line("daily_participation", report.dailyParticipation, percent),
        line("helping", report.thanksPerActive, average),
      ].join("\n"),
    },
    { name: tHealth(lang, "hours_title"), value: hoursText(lang, report) },
    { name: tHealth(lang, "pulse_title"), value: pulseText(lang, pulse) },
  ];
}

function recommendationEmbed(lang: Lang, report: HealthReport): EmbedBuilder {
  const recommendations = recommend(report);
  const embed = brandEmbed(tHealth(lang, "recs_title"));
  if (recommendations.length === 0) {
    return embed.setDescription(tHealth(lang, "recs_none"));
  }
  return embed.addFields(
    recommendations.map(({ key, value }, i) => ({
      name: `${i + 1}. ${tHealth(lang, `rec_${key}`, {
        value: RECOMMENDATION_FORMAT[key](value, lang),
      })}`,
      value: [
        tHealth(lang, "why", { text: tHealth(lang, `why_${key}`) }),
        tHealth(lang, "action", { text: tHealth(lang, `do_${key}`) }),
      ].join("\n"),
    })),
  );
}

export function healthEmbeds(
  lang: Lang,
  health: CommunityHealth | null,
): EmbedBuilder[] {
  if (!health) {
    return [
      infoEmbed(tHealth(lang, "empty_title"), tHealth(lang, "empty_body")),
    ];
  }
  const { historyDays } = health.report;
  const intro = [tHealth(lang, "period")];
  if (historyDays < PERIOD_DAYS) {
    const early = historyDays < MIN_HISTORY_DAYS;
    intro.push(
      tHealth(lang, early ? "early_note" : "partial_note", {
        days: historyDays,
        needed: MIN_HISTORY_DAYS,
      }),
    );
  }
  return [
    infoEmbed(tHealth(lang, "title"), intro.join("\n"))
      .addFields(figureFields(lang, health))
      .setFooter({ text: tHealth(lang, "footer") }),
    recommendationEmbed(lang, health.report),
  ];
}

export const healthCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("health")
    .setDescription(
      "İcmanın vəziyyəti, ümumi rəqəmlərlə (admin) / Community health in totals (admin)",
    ),
  async execute(interaction) {
    const lang = await getLang();
    if (!(await isBotAdmin(interaction))) {
      await interaction.reply({
        content: tHealth(lang, "denied"),
        ephemeral: true,
      });
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    const health = await loadCommunityHealth();
    await interaction.editReply({ embeds: healthEmbeds(lang, health) });
  },
};
