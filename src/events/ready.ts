import { ActivityType, Events } from "discord.js";
import type { Client, Guild } from "discord.js";
import { registerCommands } from "../commands/index.js";
import { startAllCronJobs } from "../cron/index.js";
import { runCommunityGoal } from "../cron/communityGoal.js";
import { catchUpDailyQuestion } from "../services/dailyQuestion.js";
import { syncAllRoles } from "../services/gamification.js";
import { homeGuildId, resolveHomeGuild } from "../services/homeGuild.js";
import { cleanUpIfMissed } from "../services/housekeeping.js";
import { syncMembership } from "../services/newcomers.js";
import { getLang } from "../services/settings.js";
import { ensureSetup } from "../services/setup.js";
import { BOT_STATUS_TEXT } from "../utils/constants.js";
import { logger } from "../utils/logger.js";

export const readyEvent = {
  name: Events.ClientReady,
  once: true,
  async execute(client: Client<true>): Promise<void> {
    logger.info(`Logged in as ${client.user.tag}`);

    await catchUp("home server", () => resolveHomeGuild(client));
    await catchUp("clean-up", cleanUpIfMissed);

    // Known commands keep working even when this fails.
    await catchUp("command registration", () => registerCommands(client));

    const home = client.guilds.cache.get(homeGuildId() ?? "");
    if (home) await prepareGuild(home);

    startAllCronJobs(client);
    logger.info("Cron jobs started");

    await catchUp("daily question", () => catchUpDailyQuestion(client));
    await catchUp("community goal", () => runCommunityGoal(client));

    client.user.setActivity(BOT_STATUS_TEXT, { type: ActivityType.Watching });

    if (home) logger.info(`Startup complete: serving ${home.name}`);
    else reportNoHome(client);

    // Last: one request per missing role, which can take a long time.
    if (home) await prepareLevelRoles(home);
  },
};

/** Without this a wrong ID would look like a successful start. */
function reportNoHome(client: Client<true>): void {
  const known = client.guilds.cache.map(({ name, id }) => `${name} (${id})`);
  const configured = process.env.DISCORD_GUILD_ID;
  logger.error(
    [
      "The bot serves no server.",
      configured && `DISCORD_GUILD_ID=${configured} is not one it is in.`,
      known.length > 0
        ? `It is in: ${known.join(", ")}`
        : "Invite it with the link in README.md",
    ]
      .filter(Boolean)
      .join(" "),
  );
}

/** One failed step, such as an unreachable API, must not stop the others. */
async function catchUp(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    logger.error(`Startup step failed: ${name}`, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function prepareGuild(guild: Guild): Promise<void> {
  await catchUp("server setup", () => autoSetupGuild(guild));
  await catchUp("membership", async () =>
    syncMembership(await guild.members.fetch()),
  );
}

export function prepareLevelRoles(guild: Guild): Promise<void> {
  return catchUp("level roles", () => syncAllRoles(guild));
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
  const broken = results.filter(
    (result) =>
      result.status === "no_permission" ||
      result.status === "failed" ||
      result.problem,
  );
  if (broken.length > 0) {
    logger.warn("Some channels or roles do not work, see /ayar view", {
      broken,
    });
  }
}
