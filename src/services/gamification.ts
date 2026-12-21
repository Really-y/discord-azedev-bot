import { db } from "./database";
import { getRoleIds } from "./settings";
import { logger } from "../utils/logger";
import { XP_VALUES, ROLE_THRESHOLDS, XP_MESSAGE_COOLDOWN_MS } from "../utils/constants";
import type { Guild } from "discord.js";

export interface XpResult {
  leveledUp: boolean;
  newLevel: number;
}

/** Level = floor(sqrt(totalXP / 100)) + 1 */
export function levelFromXp(totalXp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, totalXp) / 100)) + 1;
}

/** Total XP at which `level` is reached. */
export function xpForLevel(level: number): number {
  return (level - 1) * (level - 1) * 100;
}

/**
 * Progress *within* the current level. Showing "40 / 300 to next level"
 * is far more motivating than a raw lifetime total like "1640 / 2500"
 * (goal-gradient effect: the closer the goal looks, the more effort people put in).
 */
export function levelProgress(totalXp: number): {
  level: number;
  current: number;
  needed: number;
  remaining: number;
} {
  const level = levelFromXp(totalXp);
  const start = xpForLevel(level);
  const end = xpForLevel(level + 1);
  return {
    level,
    current: totalXp - start,
    needed: end - start,
    remaining: end - totalXp,
  };
}

export function progressBar(current: number, total: number, size = 12): string {
  const ratio = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
  const filled = Math.round(ratio * size);
  return "▰".repeat(filled) + "▱".repeat(size - filled);
}

/** Next role milestone above `level`, if any. */
export function nextRoleMilestone(
  level: number,
): { key: keyof typeof ROLE_THRESHOLDS; level: number } | null {
  const ordered = (Object.entries(ROLE_THRESHOLDS) as [keyof typeof ROLE_THRESHOLDS, number][])
    .sort((a, b) => a[1] - b[1]);
  for (const [key, threshold] of ordered) {
    if (level < threshold) return { key, level: threshold };
  }
  return null;
}

export async function awardXp(
  discordId: string,
  username: string,
  amount: number,
): Promise<XpResult> {
  // Atomic increment — avoids lost updates when two events hit the same user at once.
  const user = await db.user.upsert({
    where: { discordId },
    update: { xp: { increment: amount }, username },
    create: { discordId, username, xp: amount, level: levelFromXp(amount) },
  });

  const newLevel = levelFromXp(user.xp);
  const leveledUp = newLevel > user.level;
  if (newLevel !== user.level) {
    await db.user.update({ where: { discordId }, data: { level: newLevel } });
  }
  if (leveledUp) {
    logger.info(`User ${discordId} leveled up: ${user.level} → ${newLevel}`);
  }
  return { leveledUp, newLevel };
}

const xpCooldowns = new Map<string, number>();

/**
 * Message XP + activity tracking, at most once per minute per user.
 * Returns null while on cooldown.
 */
export async function recordMessageActivity(
  discordId: string,
  username: string,
): Promise<XpResult | null> {
  const now = Date.now();
  const last = xpCooldowns.get(discordId);
  if (last && now - last < XP_MESSAGE_COOLDOWN_MS) return null;
  xpCooldowns.set(discordId, now);

  const result = await awardXp(discordId, username, XP_VALUES.message);
  await updateLastActive(discordId);
  return result;
}

export async function awardThanksXp(discordId: string, username: string): Promise<XpResult> {
  return awardXp(discordId, username, XP_VALUES.thanksReceived);
}

export async function awardDailyParticipationXp(
  discordId: string,
  username: string,
): Promise<XpResult> {
  return awardXp(discordId, username, XP_VALUES.dailyParticipation);
}

export async function awardCoffeeRouletteXp(
  discordId: string,
  username: string,
): Promise<XpResult> {
  return awardXp(discordId, username, XP_VALUES.coffeeRoulette);
}

export async function roleForLevel(level: number): Promise<string | null> {
  const roleIds = await getRoleIds();
  if (level >= ROLE_THRESHOLDS.elit) return roleIds.elit || null;
  if (level >= ROLE_THRESHOLDS.veteran) return roleIds.veteran || null;
  if (level >= ROLE_THRESHOLDS.activ) return roleIds.activ || null;
  return null;
}

/**
 * Gives the member the role for their level.
 * Returns the newly granted role's ID (so callers can celebrate it), or null.
 */
export async function syncRoles(
  guild: Guild,
  discordId: string,
  level: number,
): Promise<string | null> {
  const member = await guild.members.fetch(discordId).catch(() => null);
  if (!member) return null;

  const targetRoleId = await roleForLevel(level);
  if (!targetRoleId || member.roles.cache.has(targetRoleId)) return null;

  try {
    await member.roles.add(targetRoleId);
    logger.info(`Role ${targetRoleId} assigned to ${member.user.tag} (level ${level})`);
    return targetRoleId;
  } catch (error) {
    logger.error(`Failed to assign role ${targetRoleId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Re-checks level roles for several users (e.g. after a Coffee Roulette reward). */
export async function syncRolesForUsers(guild: Guild, discordIds: string[]): Promise<void> {
  if (discordIds.length === 0) return;
  const users = await db.user.findMany({
    where: { discordId: { in: discordIds } },
    select: { discordId: true, level: true },
  });
  for (const u of users) await syncRoles(guild, u.discordId, u.level);
}

export async function updateLastActive(discordId: string): Promise<void> {
  await db.user
    .update({ where: { discordId }, data: { lastActive: new Date() } })
    .catch(() => {});
}
