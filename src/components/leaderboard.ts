import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} from "discord.js";
import {
  LEADERBOARD_CATEGORIES,
  LEADERBOARD_PERIODS,
  standingOf,
} from "../domain/leaderboard.js";
import type {
  LeaderboardCategory,
  LeaderboardPeriod,
  RankedScore,
} from "../domain/leaderboard.js";
import { tLeaderboard } from "../i18n/leaderboard.js";
import type { Lang } from "../i18n/translate.js";
import { getBoard } from "../services/leaderboard.js";
import { isOptedOut } from "../services/progress.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import { LEADERBOARD_PAGE_SIZE } from "../utils/constants.js";
import { brandEmbed } from "../utils/embedBuilder.js";

export interface LeaderboardView {
  period: LeaderboardPeriod;
  category: LeaderboardCategory;
  page: number;
  /** Who asked for the board: they see their place and may turn pages. */
  viewerId: string;
}

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

function viewerLine(
  board: RankedScore[],
  { category, viewerId }: LeaderboardView,
  lang: Lang,
): string {
  const user = `<@${viewerId}>`;
  const standing = standingOf(board, viewerId);
  if (!standing)
    return tLeaderboard(lang, `you_unranked_${category}`, { user });
  const format = (score: number) =>
    tLeaderboard(lang, `score_${category}`, { score });
  return [
    tLeaderboard(lang, "you", {
      user,
      rank: standing.rank,
      score: format(standing.score),
    }),
    standing.gap === null
      ? tLeaderboard(lang, "you_first")
      : tLeaderboard(lang, "you_gap", { gap: format(standing.gap) }),
  ].join(" ");
}

function title({ period, category }: LeaderboardView, lang: Lang): string {
  return category === "streak"
    ? tLeaderboard(lang, "title_streak")
    : tLeaderboard(lang, `title_${period}_${category}`);
}

function note({ period, category }: LeaderboardView, lang: Lang): string[] {
  if (category === "streak") return [];
  if (period === "week") return [tLeaderboard(lang, "note_week")];
  return [
    tLeaderboard(lang, category === "helpers" ? "note_helpers" : "note_all"),
  ];
}

function pageButtons(
  view: LeaderboardView,
  page: number,
  pages: number,
  lang: Lang,
): ActionRowBuilder<ButtonBuilder>[] {
  if (pages === 1) return [];
  const button = (action: "previous" | "next", target: number) =>
    new ButtonBuilder()
      .setCustomId(
        ["lb", action, target, view.period, view.category, view.viewerId].join(
          ":",
        ),
      )
      .setLabel(tLeaderboard(lang, action))
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(target < 0 || target >= pages);
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("previous", page - 1),
      button("next", page + 1),
    ),
  ];
}

export async function renderLeaderboard(view: LeaderboardView, lang: Lang) {
  const [board, viewerHidden] = await Promise.all([
    getBoard(view.period, view.category),
    isOptedOut(view.viewerId),
  ]);
  const pages = Math.max(1, Math.ceil(board.length / LEADERBOARD_PAGE_SIZE));
  const page = Math.min(Math.max(0, view.page), pages - 1);
  const start = page * LEADERBOARD_PAGE_SIZE;

  const lines = board
    .slice(start, start + LEADERBOARD_PAGE_SIZE)
    .map(({ discordId, rank, score }) => {
      const value = tLeaderboard(lang, `score_${view.category}`, { score });
      return `${MEDALS[rank] ?? `**${rank}.**`} <@${discordId}> · ${value}`;
    });
  if (lines.length === 0) {
    const fresh = view.period === "week" && view.category !== "streak";
    lines.push(tLeaderboard(lang, fresh ? "empty_week" : "empty_all"));
  }
  // The message is public, so it does not reveal that the viewer opted out.
  if (!viewerHidden) lines.push("", viewerLine(board, view, lang));

  const footer = [
    ...note(view, lang),
    ...(pages > 1
      ? [tLeaderboard(lang, "page", { page: page + 1, pages })]
      : []),
  ].join(" · ");
  const embed = brandEmbed(title(view, lang), lines.join("\n"));
  if (footer) embed.setFooter({ text: footer });

  return {
    embeds: [embed],
    components: pageButtons(view, page, pages, lang),
    allowedMentions: { parse: [] },
  };
}

export const leaderboardComponents: ComponentHandler = {
  prefix: "lb",
  async execute(interaction, args) {
    if (!interaction.isButton()) return;
    const [, page, period, category, viewerId] = args;
    const lang = await getLang();
    if (interaction.user.id !== viewerId) {
      await interaction.reply({
        content: tLeaderboard(lang, "not_yours"),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const view: LeaderboardView = {
      period: LEADERBOARD_PERIODS.find((value) => value === period) ?? "week",
      category:
        LEADERBOARD_CATEGORIES.find((value) => value === category) ?? "points",
      page: Number.parseInt(page, 10) || 0,
      viewerId,
    };
    await interaction.update(await renderLeaderboard(view, lang));
  },
};
