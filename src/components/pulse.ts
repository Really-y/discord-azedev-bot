import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} from "discord.js";
import type { EmbedBuilder } from "discord.js";
import { progressBar } from "../domain/bars.js";
import {
  MIN_VOTES_FOR_SPLIT,
  PULSE_SCORES,
  comparePulse,
} from "../domain/pulse.js";
import type { PulseDimension, PulseResult } from "../domain/pulse.js";
import { tPulse } from "../i18n/pulse.js";
import type { Lang } from "../i18n/translate.js";
import { votePulse } from "../services/pulse.js";
import type { ClosedPulse } from "../services/pulse.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";

const PREFIX = "pulse";

export function formatAverage(lang: Lang, average: number): string {
  const text = average.toFixed(1);
  return lang === "az" ? text.replace(".", ",") : text;
}

export function pulseMessage(
  lang: Lang,
  pulseId: string,
  dimension: PulseDimension,
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  const statement = tPulse(lang, `statement_${dimension}`);
  const buttons = PULSE_SCORES.map((score) =>
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:vote:${pulseId}:${score}`)
      .setLabel(String(score))
      .setStyle(ButtonStyle.Secondary),
  );
  return {
    embeds: [
      brandEmbed(
        tPulse(lang, "title"),
        tPulse(lang, "body", { statement }),
      ).setFooter({ text: tPulse(lang, "privacy") }),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)],
  };
}

/** Replaces the question once voting is over. */
export function closedEmbed(lang: Lang, pulse: ClosedPulse): EmbedBuilder {
  const statement = tPulse(lang, `statement_${pulse.dimension}`);
  return infoEmbed(
    tPulse(lang, "closed_title"),
    tPulse(lang, pulse.result ? "closed_body" : "too_few", { statement }),
  );
}

export function resultEmbed(
  lang: Lang,
  { dimension, previousAverage }: ClosedPulse,
  result: PulseResult,
): EmbedBuilder {
  // With few votes, someone who knows most of them could work out the rest.
  const shown = result.votes >= MIN_VOTES_FOR_SPLIT ? result.distribution : [];
  const bars = shown.map((votes, i) => {
    const share = Math.round((votes / result.votes) * 100);
    return `${PULSE_SCORES[i]} ${progressBar(votes, result.votes)} ${share}%`;
  });
  const lines = [
    `**${tPulse(lang, `statement_${dimension}`)}**`,
    ...(bars.length > 0
      ? [`\`\`\`\n${bars.reverse().join("\n")}\n\`\`\``]
      : []),
    tPulse(lang, "average", {
      average: formatAverage(lang, result.average),
      votes: result.votes,
    }),
  ];
  if (previousAverage !== null) {
    const change = comparePulse(result.average, previousAverage);
    lines.push(
      tPulse(lang, `compare_${change}`, {
        average: formatAverage(lang, previousAverage),
      }),
    );
  }
  lines.push("", tPulse(lang, `follow_${dimension}`));
  return brandEmbed(
    tPulse(lang, "result_title", {
      dimension: tPulse(lang, `name_${dimension}`),
    }),
    lines.join("\n"),
  );
}

export const pulseComponents: ComponentHandler = {
  prefix: PREFIX,
  async execute(interaction, [action, pulseId, value]) {
    if (!interaction.isButton()) return;
    const lang = await getLang();
    const score = PULSE_SCORES.find((option) => String(option) === value);
    // Votes are deliberately not logged and earn nothing: either would leave a
    // record of who took part.
    const outcome =
      action === "vote" && pulseId && score
        ? await votePulse(pulseId, interaction.user.id, score)
        : "closed";
    await interaction.reply({
      content:
        outcome === "ok"
          ? tPulse(lang, "voted", { score: score ?? "" })
          : tPulse(lang, "closed_vote"),
      flags: MessageFlags.Ephemeral,
    });
  },
};
