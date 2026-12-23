import { db } from "./database.js";
import { getRoleIds } from "./settings.js";
import { roleProblem } from "./setup.js";
import { logger } from "../utils/logger.js";
import { ROLE_THRESHOLDS } from "../utils/constants.js";
import type { Guild, GuildMember } from "discord.js";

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

export async function syncRoles(
  guild: Guild,
  discordId: string,
  level: number,
): Promise<void> {
  const member = await guild.members.fetch(discordId).catch(() => null);
  if (!member) return;

  const targetRoleId = await roleForLevel(level);
  if (!targetRoleId) return;

  await assignRole(member, targetRoleId, level);
}

async function assignRole(
  member: GuildMember,
  roleId: string,
  level: number,
): Promise<void> {
  if (member.roles.cache.has(roleId)) return;
  const role = await member.guild.roles.fetch(roleId).catch(() => null);
  // The role may have been given staff permissions since it was chosen.
  const problem = role ? roleProblem(member.guild, role) : "missing";
  if (problem) {
    logger.warn(`Level role ${roleId} was not assigned: ${problem}`);
    return;
  }

  try {
    await member.roles.add(roleId);
    logger.info(
      `Role ${roleId} assigned to ${member.user.tag} (level ${level})`,
    );
  } catch (error) {
    logger.error(`Failed to assign role ${roleId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
