import type { Guild, User } from "discord.js";
import { db } from "./database";
import { awardPoints, ensureUser } from "./points";
import { awardThanksXp, syncRoles } from "./gamification";
import {
  THANKS_DAILY_LIMIT,
  THANKS_PAIR_COOLDOWN_MS,
  THANKS_POINTS,
  USER_FACING_ERRORS,
} from "../utils/constants";
import { discordRelative } from "../utils/time";

export type ThanksOutcome =
  | {
      ok: true;
      leveledUp: boolean;
      newLevel: number;
      newRoleId: string | null;
      givenToday: number;
    }
  | { ok: false; reason: string };

/**
 * Limits live in the database, so they survive restarts.
 * - same giver → same receiver: once per THANKS_PAIR_COOLDOWN_MS
 * - one giver: at most THANKS_DAILY_LIMIT thanks per rolling 24h
 * Scarcity keeps a "thank you" meaningful instead of turning it into a farming tool.
 */
async function checkLimits(giverId: string, receiverId: string): Promise<string | null> {
  const receiver = await db.user.findUnique({ where: { discordId: receiverId } });
  if (receiver) {
    const lastToSame = await db.transaction.findFirst({
      where: {
        type: "THANKS",
        actorId: giverId,
        userId: receiver.id,
        createdAt: { gte: new Date(Date.now() - THANKS_PAIR_COOLDOWN_MS) },
      },
      orderBy: { createdAt: "desc" },
    });
    if (lastToSame) {
      const availableAt = new Date(lastToSame.createdAt.getTime() + THANKS_PAIR_COOLDOWN_MS);
      return `Bu şəxsə artıq təşəkkür etmisən — təşəkkürün qeydə alınıb 👍 Növbəti dəfə ${discordRelative(availableAt)} edə bilərsən.`;
    }
  }

  const dayAgo = new Date(Date.now() - 86_400_000);
  const recent = await db.transaction.findMany({
    where: { type: "THANKS", actorId: giverId, createdAt: { gte: dayAgo } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  if (recent.length >= THANKS_DAILY_LIMIT) {
    const availableAt = new Date(recent[0].createdAt.getTime() + 86_400_000);
    return `Son 24 saatda ${THANKS_DAILY_LIMIT} təşəkkür limitini doldurmusan. Bu limit təşəkkürün dəyərini qorumaq üçündür. Yenisi ${discordRelative(availableAt)} açılacaq.`;
  }
  return null;
}

export async function countThanksGivenToday(giverId: string): Promise<number> {
  return db.transaction.count({
    where: {
      type: "THANKS",
      actorId: giverId,
      createdAt: { gte: new Date(Date.now() - 86_400_000) },
    },
  });
}

export async function giveThanks(
  guild: Guild,
  giver: User,
  receiver: User,
  reason: string | null,
): Promise<ThanksOutcome> {
  if (receiver.id === giver.id) return { ok: false, reason: USER_FACING_ERRORS.selfThanks };
  if (receiver.bot) return { ok: false, reason: USER_FACING_ERRORS.botThanks };

  const limitMessage = await checkLimits(giver.id, receiver.id);
  if (limitMessage) return { ok: false, reason: limitMessage };

  await ensureUser(receiver.id, receiver.username);
  await ensureUser(giver.id, giver.username);

  const description = reason
    ? `${giver.username} təşəkkür etdi: ${reason}`
    : `${giver.username} təşəkkür etdi`;
  await awardPoints(receiver.id, THANKS_POINTS, description, {
    type: "THANKS",
    actorId: giver.id,
  });

  const { leveledUp, newLevel } = await awardThanksXp(receiver.id, receiver.username);
  const newRoleId = leveledUp ? await syncRoles(guild, receiver.id, newLevel) : null;
  const givenToday = await countThanksGivenToday(giver.id);

  return { ok: true, leveledUp, newLevel, newRoleId, givenToday };
}
