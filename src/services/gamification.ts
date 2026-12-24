import { db, VISIBLE_MEMBER } from "./database.js";
import { getRoleIds } from "./settings.js";
import { roleProblem } from "./setup.js";
import { logger } from "../utils/logger.js";
import { ROLE_THRESHOLDS } from "../utils/constants.js";
import type { Guild, GuildMember } from "discord.js";
import { errorText } from "../utils/errorText.js";

export function levelFromXp(totalXp: number): number {
  return Math.floor(Math.sqrt(totalXp / 100)) + 1;
}

export function xpForNextLevel(currentLevel: number): number {
  return currentLevel * currentLevel * 100;
}

export async function awardXp(
  discordId: string,
  username: string,
  amount: number,
): Promise<{ leveledUp: boolean; newLevel: number }> {
  const user = await db.user.upsert({
    where: { discordId },
    update: { xp: { increment: amount } },
    create: { discordId, username, xp: amount },
  });

  const newLevel = levelFromXp(user.xp);
  if (newLevel === user.level) return { leveledUp: false, newLevel };

  await db.user.update({ where: { discordId }, data: { level: newLevel } });
  const leveledUp = newLevel > user.level;
  if (leveledUp) {
    logger.info(`User ${discordId} leveled up: ${user.level} → ${newLevel}`);
  }
  return { leveledUp, newLevel };
}

export async function roleForLevel(level: number): Promise<string | null> {
  const roleIds = await getRoleIds();
  if (level >= ROLE_THRESHOLDS.elit) return roleIds.elit || null;
  if (level >= ROLE_THRESHOLDS.veteran) return roleIds.veteran || null;
  if (level >= ROLE_THRESHOLDS.activ) return roleIds.activ || null;
  return null;
}

/** Not before they accept the rules of the server: a role would skip that. */
function isDue(member: GuildMember, roleId: string): boolean {
  return !member.pending && !member.roles.cache.has(roleId);
}

/** Returns the role for this level if the member has it now. */
export async function syncRoles(
  guild: Guild,
  discordId: string,
  level: number,
): Promise<string | null> {
  const roleId = await roleForLevel(level);
  if (!roleId) return null;
  const member = await guild.members.fetch(discordId).catch(() => null);
  if (!member) return null;
  if (member.roles.cache.has(roleId)) return roleId;
  if (!isDue(member, roleId) || !(await mayAssign(guild, roleId))) return null;
  return (await assignRole(member, roleId, level)) ? roleId : null;
}

/**
 * Gives members the level role they are due but do not have, because it was
 * chosen after they reached the level.
 */
export async function syncAllRoles(guild: Guild): Promise<void> {
  const users = await db.user.findMany({
    where: {
      ...VISIBLE_MEMBER,
      level: { gte: ROLE_THRESHOLDS.activ },
    },
    select: { discordId: true, level: true },
  });
  // Checked once per role, so that a misplaced one is reported once.
  const allowed = new Map<string, boolean>();
  for (const { discordId, level } of users) {
    const roleId = await roleForLevel(level);
    const member = await guild.members.fetch(discordId).catch(() => null);
    if (!roleId || !member || !isDue(member, roleId)) continue;
    if (!allowed.has(roleId)) {
      allowed.set(roleId, await mayAssign(guild, roleId));
    }
    if (allowed.get(roleId)) await assignRole(member, roleId, level);
  }
}

/** Gives a member who came back their level role again. */
export async function restoreRole(
  guild: Guild,
  discordId: string,
): Promise<void> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: { level: true, trackingOptOut: true },
  });
  if (user && !user.trackingOptOut) {
    await syncRoles(guild, discordId, user.level);
  }
}

/** The role may have been given staff permissions since it was chosen. */
async function mayAssign(guild: Guild, roleId: string): Promise<boolean> {
  const role = await guild.roles.fetch(roleId).catch(() => null);
  const problem = role ? roleProblem(guild, role) : "missing";
  if (problem) {
    logger.warn(`Level role ${roleId} cannot be assigned: ${problem}`);
  }
  return !problem;
}

async function assignRole(
  member: GuildMember,
  roleId: string,
  level: number,
): Promise<boolean> {
  try {
    await member.roles.add(roleId);
    logger.info(
      `Role ${roleId} assigned to ${member.user.tag} (level ${level})`,
    );
    return true;
  } catch (error) {
    logger.error(`Failed to assign role ${roleId}`, {
      error: errorText(error),
    });
    return false;
  }
}
