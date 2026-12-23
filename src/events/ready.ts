import { ActivityType, Events } from "discord.js";
import type { Client, Guild } from "discord.js";
import { registerCommands } from "../commands/index.js";
import { startAllCronJobs } from "../cron/index.js";
import { runCommunityGoal } from "../cron/communityGoal.js";
import { catchUpDailyQuestion } from "../services/dailyQuestion.js";
import { db } from "../services/database.js";
import { syncMembership } from "../services/newcomers.js";
import { getLang } from "../services/settings.js";
import { ensureSetup } from "../services/setup.js";
import { BOT_STATUS_TEXT } from "../utils/constants.js";
import { isHomeGuild } from "../utils/homeGuild.js";
import { logger } from "../utils/logger.js";

export const readyEvent = {
  name: Events.ClientReady,
  once: true,
  async execute(client: Client<true>): Promise<void> {
    logger.info(`Logged in as ${client.user.tag}`);

    await db.$connect();
    logger.info("Database connected");

    await registerCommands(client);
    logger.info("Commands registered");

    for (const guild of client.guilds.cache.values()) {
      if (!isHomeGuild(guild.id)) continue;
      await autoSetupGuild(guild);
      await catchUp("membership", () => refreshMembership(client, guild));
    }

    startAllCronJobs(client);
    logger.info("Cron jobs started");

    await catchUp("daily question", () => catchUpDailyQuestion(client));
    await catchUp("community goal", () => runCommunityGoal(client));

    client.user.setActivity(BOT_STATUS_TEXT, { type: ActivityType.Watching });

    const guildCount = client.guilds.cache.size;
    logger.info(`Startup complete — operating in ${guildCount} guild(s)`, {
      guildCount,
    });
  },
};

/** Work missed while offline. A failure here must not stop the bot. */
async function catchUp(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    logger.error(`Startup catch-up failed: ${name}`, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function refreshMembership(client: Client, guild: Guild): Promise<void> {
  // Without a configured home server, "not in this one" does not mean "left".
  if (!process.env.DISCORD_GUILD_ID && client.guilds.cache.size > 1) return;
  await syncMembership(await guild.members.fetch());
}

/** Creates only the original channels and roles; the rest waits for /ayar setup. */
async function autoSetupGuild(guild: Guild): Promise<void> {
  const results = await ensureSetup(guild, "core", await getLang());
  const changed = results.filter(
    ({ status }) => status === "created" || status === "linked",
  );
  if (changed.length > 0) {
    logger.info(`Startup setup in ${guild.id}`, { changed });
  }
}
