import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { User } from "discord.js";
import { progressBar } from "../domain/bars.js";
import { ALL_QUESTS_BONUS, QUEST_SLOTS } from "../domain/quests.js";
import type { QuestKey } from "../domain/quests.js";
import {
  needsActionToday,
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
import type { ComponentHandler } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { dayKey, localHour } from "../utils/time.js";

function streakLines(state: StreakState, today: string, lang: Lang): string {
  const days = visibleStreak(state, today);
  const next = nextMilestone(days);
  const status = needsActionToday(state, today)
    ? tQuestsUi(lang, "streak_open", { days })
    : days > 0
      ? tQuestsUi(lang, "streak_done", { days })
      : tQuestsUi(lang, "streak_none");
  const milestone =
    days > 0 && next
      ? ` ${tQuestsUi(lang, "streak_next", { days: next })}`
      : "";
  return [
    status + milestone,
    tQuestsUi(lang, "freezes", { freezes: state.streakFreezes }),
  ].join("\n");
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

/** The member's quests for today, optionally with a remark on top. */
export async function renderQuests(user: User, lang: Lang, remark?: string) {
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

  const embed = brandEmbed(
    tQuestsUi(lang, "title"),
    [
      ...(remark ? [`*${remark}*`] : []),
      ...quests.map((view) => questLine(view, lang)),
      tQuestsUi(lang, allDone ? "bonus_done" : "bonus", ALL_QUESTS_BONUS),
      streakLines(member, today, lang),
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
      await renderQuests(interaction.user, lang, tQuestsUi(lang, remark)),
    );
  },
};
