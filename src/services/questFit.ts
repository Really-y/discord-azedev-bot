import type { User } from "@prisma/client";
import { db } from "./database.js";
import { getChannelIds } from "./settings.js";
import { questFit } from "../domain/quests.js";
import { isNewcomer } from "../domain/newcomers.js";
import type { QuestFit } from "../domain/quests.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";
import { addDays, dayKeyToDate } from "../utils/time.js";

const VOICE_LOOKBACK_DAYS = 14;

/** Which quests suit this member today, given what is going on in the server. */
export async function loadQuestFit(
  user: Pick<User, "id" | "joinedAt" | "firstMessageAt">,
  day: string,
): Promise<QuestFit> {
  const newcomerSince = dayKeyToDate(addDays(day, -NEWCOMER_DAYS));
  const [channels, newcomers, voice, yesterday] = await Promise.all([
    getChannelIds(),
    db.user.count({
      where: {
        id: { not: user.id },
        joinedAt: { gte: newcomerSince },
        firstMessageAt: { gte: newcomerSince },
        leftAt: null,
        trackingOptOut: false,
      },
    }),
    db.dailyActivity.count({
      where: {
        day: { gte: addDays(day, -VOICE_LOOKBACK_DAYS) },
        voiceMinutes: { gt: 0 },
      },
    }),
    db.userQuest.findMany({
      where: { userId: user.id, day: addDays(day, -1) },
      select: { questKey: true },
    }),
  ]);
  return questFit({
    hasDailyQuestion: channels.dailyQuestion !== "",
    hasNewcomers: newcomers > 0,
    voiceInUse: voice > 0,
    isNewcomer: isNewcomer(user),
    yesterday: yesterday.map((quest) => quest.questKey),
  });
}
