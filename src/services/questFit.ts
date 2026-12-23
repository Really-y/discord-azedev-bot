import type { User } from "@prisma/client";
import { db } from "./database.js";
import { getChannelIds } from "./settings.js";
import { questFit } from "../domain/quests.js";
import { isNewcomer } from "../domain/newcomers.js";
import type { QuestFit } from "../domain/quests.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";
import { addDays, dayKeyToDate } from "../utils/time.js";

const LOOKBACK_DAYS = 14;
/** Fewer days with a message than this in the last two weeks is quiet. */
const QUIET_DAYS = 3;

/** What the server has to offer that day. */
export async function whatIsPossible(
  userId: string,
  day: string,
): Promise<{ hasDailyQuestion: boolean; hasNewcomers: boolean }> {
  const newcomerSince = dayKeyToDate(addDays(day, -NEWCOMER_DAYS));
  const [channels, newcomers] = await Promise.all([
    getChannelIds(),
    db.user.count({
      where: {
        id: { not: userId },
        joinedAt: { gte: newcomerSince },
        firstMessageAt: { gte: newcomerSince },
        leftAt: null,
        trackingOptOut: false,
      },
    }),
  ]);
  return {
    hasDailyQuestion: channels.dailyQuestion !== "",
    hasNewcomers: newcomers > 0,
  };
}

/** Which quests suit this member today, given what is going on in the server. */
export async function loadQuestFit(
  user: Pick<User, "id" | "joinedAt" | "firstMessageAt">,
  day: string,
): Promise<QuestFit> {
  const [possible, voice, writingDays, yesterday] = await Promise.all([
    whatIsPossible(user.id, day),
    db.dailyActivity.count({
      where: {
        day: { gte: addDays(day, -LOOKBACK_DAYS) },
        voiceMinutes: { gt: 0 },
      },
    }),
    db.dailyActivity.count({
      where: {
        userId: user.id,
        day: { gte: addDays(day, -LOOKBACK_DAYS), lt: day },
        messages: { gt: 0 },
      },
    }),
    db.userQuest.findMany({
      where: { userId: user.id, day: addDays(day, -1) },
      select: { questKey: true },
    }),
  ]);
  return questFit({
    ...possible,
    voiceInUse: voice > 0,
    isNewcomer: isNewcomer(user),
    isQuiet: writingDays < QUIET_DAYS,
    yesterday: yesterday.map((quest) => quest.questKey),
  });
}
