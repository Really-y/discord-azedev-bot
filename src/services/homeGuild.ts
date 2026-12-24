import type { Client } from "discord.js";
import { db } from "./database.js";
import { logger } from "../utils/logger.js";

const KEY = "HOME_GUILD_ID";

let pinned: string | null = null;

/**
 * The one server the bot serves. Settings, points and bot admins are not split
 * by server, so an administrator of any other server must have no say here:
 * everything from other servers is ignored.
 */
export function homeGuildId(): string | null {
  return process.env.DISCORD_GUILD_ID || pinned;
}

export function isHomeGuild(guildId: string): boolean {
  return guildId === homeGuildId();
}

/**
 * Without DISCORD_GUILD_ID the only server the bot is in becomes its home and
 * is remembered, so that adding the bot elsewhere later changes nothing.
 */
export async function resolveHomeGuild(client: Client): Promise<void> {
  if (process.env.DISCORD_GUILD_ID) return;
  const guilds = client.guilds.cache;
  const saved = await db.setting.findUnique({ where: { key: KEY } });
  if (saved && guilds.has(saved.value)) {
    pinned = saved.value;
    return;
  }
  if (saved) {
    pinned = null;
    logger.error(
      `The bot is no longer in its server ${saved.value} and serves no other one. To move it, set DISCORD_GUILD_ID`,
    );
    return;
  }
  const only = guilds.size === 1 ? guilds.first() : undefined;
  if (!only) {
    pinned = null;
    if (guilds.size > 1) {
      logger.error(
        "The bot is in several servers and serves none of them until DISCORD_GUILD_ID is set",
      );
    }
    return;
  }
  pinned = only.id;
  await db.setting.upsert({
    where: { key: KEY },
    update: { value: only.id },
    create: { key: KEY, value: only.id },
  });
  logger.info(`Serving ${only.id}. Set DISCORD_GUILD_ID to change it`);
}
