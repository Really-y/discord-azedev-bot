import { Events, ActivityType } from "discord.js";
import type { Client } from "discord.js";
import { registerCommands } from "../commands";
import { startAllCronJobs } from "../cron";
import { db } from "../services/database";
import { missingConfiguration } from "../services/setup";
import { logger } from "../utils/logger";
import { BOT_STATUS_TEXT } from "../utils/constants";

export const readyEvent = {
  name: Events.ClientReady,
  once: true,
  async execute(client: Client<true>): Promise<void> {
    logger.info(`Logged in as ${client.user.tag}`);

    await db.$connect();
    logger.info("Database connected");

    await registerCommands(client);
    logger.info("Commands registered");

    // The bot no longer creates channels/roles on its own at every startup:
    // that re-created channels admins had deliberately deleted. Setup is explicit via `/ayar setup`.
    const missing = await missingConfiguration();
    if (missing.length > 0) {
      logger.warn(
        `Not configured yet: ${missing.join(", ")}. An admin can run /ayar setup or /ayar channel|role.`,
      );
    }

    startAllCronJobs(client);
    logger.info("Cron jobs started");

    client.user.setActivity(BOT_STATUS_TEXT, { type: ActivityType.Watching });

    logger.info(`Startup complete — operating in ${client.guilds.cache.size} guild(s)`);
  },
};
