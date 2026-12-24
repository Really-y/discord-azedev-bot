import { db } from "./database.js";
import { forgetBoards } from "./leaderboard.js";
import { forgetNewcomer, INTRO_ENTRY } from "./newcomers.js";
import { ensureUser } from "./points.js";
import { withMemberLock } from "./progress.js";
import { withdrawVote } from "./pulse.js";

export interface Preferences {
  trackingOptOut: boolean;
  dmOptIn: boolean;
  coffeeOptIn: boolean;
  levelUpNotices: boolean;
  helpTopics: string | null;
  insightsConsentAt: Date | null;
}

const PREFERENCE_COLUMNS = {
  trackingOptOut: true,
  dmOptIn: true,
  coffeeOptIn: true,
  levelUpNotices: true,
  helpTopics: true,
  insightsConsentAt: true,
} as const;

/** Defaults apply to members the bot has not stored yet. */
const DEFAULT_PREFERENCES: Preferences = {
  trackingOptOut: false,
  dmOptIn: false,
  coffeeOptIn: false,
  levelUpNotices: true,
  helpTopics: null,
  insightsConsentAt: null,
};

export async function getPreferences(discordId: string): Promise<Preferences> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: PREFERENCE_COLUMNS,
  });
  return user ?? DEFAULT_PREFERENCES;
}

/** Saves a choice. Changes nothing for members who opted out of tracking. */
export function updatePreferences(
  member: { discordId: string; username: string },
  change: Partial<
    Pick<
      Preferences,
      "dmOptIn" | "coffeeOptIn" | "levelUpNotices" | "helpTopics"
    >
  > & {
    insightsConsentAt?: null;
    insightsStep?: null;
    lastActive?: Date;
    helpMissed?: 0;
  },
): Promise<Preferences> {
  const { discordId, username } = member;
  return withMemberLock(discordId, async () => {
    const current = await getPreferences(discordId);
    if (current.trackingOptOut) return current;
    await ensureUser(discordId, username);
    const joinsCoffee = change.coffeeOptIn && !current.coffeeOptIn;
    return db.user.update({
      where: { discordId },
      data: { ...change, ...(joinsCoffee && { coffeeJoinedAt: new Date() }) },
      select: PREFERENCE_COLUMNS,
    });
  });
}

/** Turns reminders off without creating a row for unknown members. */
export async function disableReminders(discordId: string): Promise<void> {
  await db.user.updateMany({ where: { discordId }, data: { dmOptIn: false } });
}

/** Everything stored about a member, or null when nothing is. */
export async function exportMemberData(discordId: string) {
  const user = await db.user.findUnique({
    where: { discordId },
    include: {
      transactions: { orderBy: { createdAt: "asc" } },
      participations: {
        include: { question: { select: { question: true, date: true } } },
      },
      activity: { orderBy: { day: "asc" } },
      quests: { orderBy: { day: "asc" } },
      achievements: true,
      newcomer: true,
      memberPosts: true,
      waitingMessages: true,
      purchases: true,
    },
  });
  if (!user) return null;

  const partner = { select: { discordId: true } } as const;
  const pairs = await db.coffeePair.findMany({
    where: { OR: [{ user1Id: user.id }, { user2Id: user.id }] },
    include: { user1: partner, user2: partner },
    orderBy: { pairedAt: "asc" },
  });
  const coffeeChats = pairs.map((pair) => {
    const isFirst = pair.user1Id === user.id;
    return {
      week: pair.week,
      pairedAt: pair.pairedAt,
      partnerDiscordId: (isFirst ? pair.user2 : pair.user1).discordId,
      threadId: pair.threadId,
      confirmedByYou: isFirst ? pair.user1Confirmed : pair.user2Confirmed,
      completedAt: pair.completedAt,
    };
  });
  return { ...user, coffeeChats };
}

/**
 * Erases a member and leaves only a marker that they must not be recorded
 * again. Recreating the row resets every column, including ones added later.
 * Returns false when they had already done this.
 */
export function deleteMemberData(discordId: string): Promise<boolean> {
  return withMemberLock(discordId, async () => {
    const user = await db.user.findUnique({ where: { discordId } });
    if (user?.trackingOptOut) return false;

    const tombstone = db.user.create({
      data: { discordId, username: "", trackingOptOut: true },
    });
    if (user) {
      const userId = user.id;
      await db.$transaction([
        db.transaction.deleteMany({ where: { userId } }),
        db.dailyParticipation.deleteMany({ where: { userId } }),
        db.coffeePair.deleteMany({
          where: { OR: [{ user1Id: userId }, { user2Id: userId }] },
        }),
        // The remaining tables cascade.
        db.user.delete({ where: { id: userId } }),
        tombstone,
      ]);
    } else {
      await tombstone;
    }
    await withdrawVote(discordId);
    forgetNewcomer(discordId);
    forgetBoards();
    return true;
  });
}

/** Undoes the opt-out. Returns false when recording was not off. */
export function resumeTracking(
  discordId: string,
  username: string,
): Promise<boolean> {
  return withMemberLock(discordId, async () => {
    const user = await db.user.findUnique({ where: { discordId } });
    if (!user?.trackingOptOut) return false;
    // They are not new here: their next message must not be announced, and
    // deleting and resuming must not allow another introduction.
    await db.user.update({
      where: { discordId },
      data: {
        username,
        trackingOptOut: false,
        firstMessageAt: new Date(),
        transactions: {
          create: {
            amount: 0,
            type: INTRO_ENTRY,
            description: "Recording resumed",
          },
        },
      },
    });
    return true;
  });
}
