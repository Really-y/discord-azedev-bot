import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  time,
  TimestampStyles,
} from "discord.js";
import type { BaseInteraction } from "discord.js";
import type { User } from "@prisma/client";
import { progressBar } from "../domain/bars.js";
import { ALL_QUESTS_BONUS, QUEST_SLOTS } from "../domain/quests.js";
import type { QuestKey } from "../domain/quests.js";
import {
  canSkipThisWeek,
  countsThisWeek,
  nextMilestone,
  visibleStreak,
} from "../domain/streak.js";
import type { StreakState } from "../domain/streak.js";
import { tProfile } from "../i18n/profile.js";
import { tQuest } from "../i18n/quests.js";
import { tQuestsUi } from "../i18n/quests-ui.js";
import type { Lang } from "../i18n/translate.js";
import { db } from "../services/database.js";
import {
  getTodayQuests,
  isOptedOut,
  rerollQuest,
} from "../services/progress.js";
import type { QuestView } from "../services/progress.js";
import { getLang } from "../services/settings.js";
import { topicLabel } from "../services/helpers.js";
import { findWaiting } from "../services/waitingMessages.js";
import type { ComponentHandler } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { messageUrl } from "../utils/text.js";
import { addDays, dayKey, localHour } from "../utils/time.js";

const THANKED_DAYS = 28;

function streakLine(state: StreakState, today: string, lang: Lang): string {
  const weeks = visibleStreak(state, today);
  if (weeks === 0) return tQuestsUi(lang, "streak_none");
  const isDone = countsThisWeek(state, today);
  const canSkip = !isDone && canSkipThisWeek(state, today);
  const next = nextMilestone(weeks);
  return [
    tQuestsUi(lang, isDone ? "streak_done" : "streak_open", { weeks }),
    ...(canSkip ? [tQuestsUi(lang, "streak_spare")] : []),
    ...(next ? [tQuestsUi(lang, "streak_next", { weeks: next })] : []),
  ].join(" ");
}

function questLine(
  { quest, current, target, completed }: QuestView,
  lang: Lang,
) {
  return tQuestsUi(lang, "line", {
    icon: completed ? "✅" : "▫️",
    name: tQuest(lang, quest.key as QuestKey),
    points: quest.points,
    xp: quest.xp,
    bar: progressBar(current, target),
    current,
    target,
  });
}

/** Real messages nobody has answered, which matter more than any quest. */
export async function waitingLines(
  interaction: BaseInteraction,
  lang: Lang,
): Promise<string[]> {
  if (!interaction.inCachedGuild()) return [];
  const waiting = await findWaiting(interaction.member);
  if (waiting.length === 0) return [];
  const links = waiting.map((entry) => {
    const { channelId, messageId, createdAt, shared } = entry;
    const line = tQuestsUi(lang, "waiting_line", {
      channel: channelId,
      url: messageUrl(interaction.guildId, channelId, messageId),
      when: time(createdAt, TimestampStyles.RelativeTime),
    });
    if (entry.isNewcomer) {
      return `${line} · ${tQuestsUi(lang, "waiting_newcomer")}`;
    }
    if (shared.length === 0) return line;
    const topic = topicLabel(shared[0], lang);
    return `${line} · ${tQuestsUi(lang, "waiting_topic", { topic })}`;
  });
  return [[tQuestsUi(lang, "waiting"), ...links].join("\n")];
}

/** Thanked for helping lately, but not on the list of those who are asked. */
async function couldHelp({ id, helpTopics }: User): Promise<boolean> {
  if (helpTopics) return false;
  const since = addDays(dayKey(), -THANKED_DAYS);
  const thanked = await db.dailyActivity.findFirst({
    where: { userId: id, day: { gte: since }, thanksReceived: { gt: 0 } },
  });
  return thanked !== null;
}

/** The member's quests for today, optionally with a remark on top. */
export async function renderQuests(
  interaction: BaseInteraction,
  lang: Lang,
  remark?: string,
) {
  const { user } = interaction;
  if (await isOptedOut(user.id)) {
    const embed = infoEmbed(
      tProfile(lang, "paused_title"),
      tProfile(lang, "paused_body"),
    );
    return { embeds: [embed], components: [] };
  }

  const today = dayKey();
  const { quests, canReroll } = await getTodayQuests(user.id, user.username);
  const member = await db.user.findUniqueOrThrow({
    where: { discordId: user.id },
  });
  const allDone = quests.every((view) => view.completed);
  const waiting = await waitingLines(interaction, lang);

  const embed = brandEmbed(
    tQuestsUi(lang, "title"),
    [
      ...(remark ? [`*${remark}*`] : []),
      ...quests.map((view) => questLine(view, lang)),
      tQuestsUi(lang, allDone ? "bonus_done" : "bonus", ALL_QUESTS_BONUS),
      ...waiting,
      ...(waiting.length > 0 && (await couldHelp(member))
        ? [tQuestsUi(lang, "offer_help")]
        : []),
      streakLine(member, today, lang),
    ].join("\n\n"),
  ).setFooter({
    text: tQuestsUi(lang, "renews", { hours: 24 - localHour() }),
  });

  if (!canReroll) return { embeds: [embed], components: [] };
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    quests
      .filter((view) => !view.completed)
      .map((view) =>
        new ButtonBuilder()
          .setCustomId(`quests:reroll:${today}:${view.slot}`)
          .setLabel(tQuestsUi(lang, "reroll", { number: view.slot + 1 }))
          .setStyle(ButtonStyle.Secondary),
      ),
  );
  return { embeds: [embed], components: [row] };
}

const REROLL_REMARKS = {
  ok: "rerolled",
  already_used: "reroll_used",
  completed: "reroll_completed",
  missing: "reroll_missing",
} as const;

export const questsComponents: ComponentHandler = {
  prefix: "quests",
  async execute(interaction, args) {
    if (!interaction.isButton()) return;
    const [, day, slotArg] = args;
    const slot = QUEST_SLOTS.find((value) => String(value) === slotArg);
    const lang = await getLang();
    // The reply with these buttons is ephemeral, so only its owner gets here.
    const remark =
      day !== dayKey() || slot === undefined
        ? "stale"
        : REROLL_REMARKS[await rerollQuest(interaction.user.id, slot)];
    await interaction.update(
      await renderQuests(interaction, lang, tQuestsUi(lang, remark)),
    );
  },
};
