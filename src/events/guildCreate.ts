import { Events } from "discord.js";
import type { Guild } from "discord.js";
import { prepareGuild, prepareLevelRoles } from "./ready.js";
import {
  homeGuildId,
  isHomeGuild,
  resolveHomeGuild,
} from "../services/homeGuild.js";
import { logger } from "../utils/logger.js";

/** The server is back after an outage at Discord, maybe one during startup. */
export const guildAvailableEvent = {
  name: Events.GuildAvailable,
  async execute(guild: Guild): Promise<void> {
    // Every start brings this event too, before the bot is ready.
    if (!guild.client.isReady() || !isHomeGuild(guild.id)) return;
    await prepareGuild(guild);
    await prepareLevelRoles(guild);
  },
};

export const guildCreateEvent = {
  name: Events.GuildCreate,
  async execute(guild: Guild): Promise<void> {
    if (!homeGuildId()) await resolveHomeGuild(guild.client);
    if (!isHomeGuild(guild.id)) {
      logger.warn(`Added to ${guild.id}, which is not served`);
      return;
    }
    await prepareGuild(guild);
    await prepareLevelRoles(guild);
  },
};
