import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { EmbedBuilder } from "discord.js";
import { progressBar } from "../domain/bars.js";
import { DIMENSIONS, MIN_ACTIVE_DAYS, trendOf } from "../domain/insights.js";
import type { Dimension, InsightsReport, Scores } from "../domain/insights.js";
import type { MotivationType } from "../domain/motivation.js";
import { tInsights } from "../i18n/insights.js";
import type { InsightsKey } from "../i18n/insights.js";
import type { Lang } from "../i18n/translate.js";
import {
  claimReflection,
  generateReflection,
  giveInsightsConsent,
  loadInsights,
  withdrawInsightsConsent,
} from "../services/insights.js";
import type { InsightsResult } from "../services/insights.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler, ComponentInteraction } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";

const PREFIX = "insights";
/** Closer than this, the four scores are described as even. */
const EVEN_SPREAD = 10;

type ReadyReport = Extract<InsightsReport, { status: "ready" }>;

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

function suggestion(
  lang: Lang,
  base: "start" | `step_${Dimension}`,
  motivation: MotivationType | null,
): string {
  if (motivation) {
    return tInsights(lang, `${base}_${motivation}` as InsightsKey);
  }
  return `${tInsights(lang, base)}\n${tInsights(lang, "quiz_hint")}`;
}

function trendText(lang: Lang, change: number): string {
  return tInsights(lang, `trend_${trendOf(change)}`, { change });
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

function reportEmbed(
  lang: Lang,
  report: ReadyReport,
  motivation: MotivationType | null,
  streakFreezes: number,
): EmbedBuilder {
  const { scores, changes, signals } = report;
  const summary = [
    tInsights(lang, "report_intro"),
    tInsights(lang, changes ? "versus" : "no_comparison"),
    "",
    tInsights(lang, "strongest", {
      dimension: tInsights(lang, `dim_${report.strongest}`),
    }),
  ];
  if (report.weekday !== null) {
    const day = tInsights(lang, `weekday_${report.weekday}` as InsightsKey);
    summary.push(tInsights(lang, "weekday", { day }));
  }

  summary.push(`-# ${tInsights(lang, "ai_note")}`);

  const embed = brandEmbed(
    tInsights(lang, "report_title"),
    summary.join("\n"),
  ).setFooter({ text: tInsights(lang, "disclaimer") });
  for (const dimension of DIMENSIONS) {
    const trend = changes ? `  ${trendText(lang, changes[dimension])}` : "";
    embed.addFields({
      name: tInsights(lang, `dim_${dimension}`),
      value: [
        `${progressBar(scores[dimension], 100)} **${scores[dimension]}**${trend}`,
        tInsights(lang, `facts_${dimension}`, { ...signals }),
      ].join("\n"),
    });
  }
  embed.addFields({
    name: tInsights(lang, "step_title"),
    value: report.focus
      ? suggestion(lang, `step_${report.focus}`, motivation)
      : tInsights(lang, "step_balanced"),
  });
  if (report.veryActive) {
    const key = streakFreezes > 0 ? "rest_with_freezes" : "rest_without_freezes";
    embed.addFields({
      name: tInsights(lang, "rest_title"),
      value: tInsights(lang, key, { freezes: streakFreezes }),
    });
  }
  return embed;
}

export function insightsView(lang: Lang, result: InsightsResult): InsightsView {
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

  const { report, motivation, streakFreezes } = result;
  const withdraw = button(
    "withdraw",
    tInsights(lang, "withdraw"),
    ButtonStyle.Secondary,
  );
  if (report.status === "thin") {
    const embed = infoEmbed(
      tInsights(lang, "thin_title"),
      tInsights(lang, "thin_body", {
        days: report.activeDays,
        needed: MIN_ACTIVE_DAYS,
      }),
    )
      .addFields({
        name: tInsights(lang, "step_title"),
        value: suggestion(lang, "start", motivation),
      })
      .setFooter({ text: tInsights(lang, "disclaimer") });
    return { embeds: [embed], components: [row(withdraw)] };
  }

  const reflect = button(
    "reflect",
    tInsights(lang, "ai_button"),
    ButtonStyle.Primary,
  );
  return {
    embeds: [reportEmbed(lang, report, motivation, streakFreezes)],
    components: [row(reflect, withdraw)],
  };
}

/** What to say when no AI provider answers. */
function fallbackReflection(lang: Lang, scores: Scores): string {
  const ranked = [...DIMENSIONS].sort((a, b) => scores[b] - scores[a]);
  const strongest = ranked[0];
  const lowest = ranked[ranked.length - 1];
  const high = scores[strongest];
  const low = scores[lowest];
  return tInsights(lang, high - low < EVEN_SPREAD ? "fallback_even" : "fallback", {
    strongest: tInsights(lang, `dim_${strongest}`),
    lowest: tInsights(lang, `dim_${lowest}`),
    high,
    low,
  });
}

async function reflect(
  interaction: ComponentInteraction,
  lang: Lang,
): Promise<void> {
  const { id: discordId } = interaction.user;
  const result = await loadInsights(discordId);
  // Consent withdrawn, or the data aged out, since the report was shown.
  if (result.access !== "ok" || result.report.status !== "ready") {
    await interaction.reply({ ...insightsView(lang, result), ephemeral: true });
    return;
  }
  const minutes = claimReflection(discordId);
  if (minutes > 0) {
    await interaction.reply({
      content: tInsights(lang, "ai_cooldown", { minutes }),
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const { scores, changes } = result.report;
  const text = await generateReflection(scores, changes, lang);
  const embed = brandEmbed(
    tInsights(lang, "ai_title"),
    text ?? fallbackReflection(lang, scores),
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
    await interaction.update(insightsView(lang, await loadInsights(discordId)));
  },
};
