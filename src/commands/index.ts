import { REST } from "discord.js";
import { Routes } from "discord.js";
import type { Client } from "discord.js";
import type { SlashCommand, PrefixCommand } from "../types/index.js";
import { logger } from "../utils/logger.js";

import { achievementsCommand } from "./achievements.js";
import { ayarCommand } from "./ayar.js";
import { dailyCommand } from "./daily.js";
import { goalCommand } from "./goal.js";
import { healthCommand } from "./health.js";
import { helpCommand } from "./help.js";
import { insightsCommand } from "./insights.js";
import { leaderboardCommand } from "./leaderboard.js";
import { myDataCommand } from "./mydata.js";
import { notifyCommand } from "./notify.js";
import { preferencesCommand } from "./preferences.js";
import { profileCommand } from "./profile.js";
import { questsCommand } from "./quests.js";
import { quizCommand } from "./quiz.js";
import { shopCommand } from "./shop.js";
import { thanksCommand, thanksSlashCommand } from "./thanks.js";

export const slashCommands: SlashCommand[] = [
  helpCommand,
  profileCommand,
  questsCommand,
  achievementsCommand,
  leaderboardCommand,
  goalCommand,
  dailyCommand,
  thanksSlashCommand,
  quizCommand,
  insightsCommand,
  shopCommand,
  preferencesCommand,
  myDataCommand,
  healthCommand,
  ayarCommand,
  notifyCommand,
];

export const prefixCommands: PrefixCommand[] = [thanksCommand];

export const prefixCommandMap = new Map<string, PrefixCommand>();
for (const cmd of prefixCommands) {
  prefixCommandMap.set(cmd.name, cmd);
  for (const alias of cmd.aliases ?? []) {
    prefixCommandMap.set(alias, cmd);
  }
}

export function getPrefixCommand(name: string): PrefixCommand | undefined {
  return prefixCommandMap.get(name.toLowerCase());
}

export async function registerCommands(_client: Client<true>): Promise<void> {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!token || !clientId) {
    throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID are required");
  }

  const rest = new REST({ version: "10" }).setToken(token);
  const body = slashCommands.map((cmd) => cmd.data.toJSON());

  const guildId = process.env.DISCORD_GUILD_ID;

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
      body,
    });
    logger.info(`Registered ${body.length} slash commands to guild ${guildId}`);
    await removeGlobalCommands(rest, clientId);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    logger.info(`Registered ${body.length} slash commands globally`);
  }
}

/**
 * Commands registered before DISCORD_GUILD_ID was set would be listed next to
 * the server's own, each one twice.
 */
async function removeGlobalCommands(
  rest: REST,
  clientId: string,
): Promise<void> {
  const route = Routes.applicationCommands(clientId);
  const old = (await rest.get(route)) as { id: string; name: string }[];
  const ours = old.filter(({ name }) => getSlashCommand(name));
  for (const { id } of ours) {
    await rest.delete(Routes.applicationCommand(clientId, id));
  }
  if (ours.length > 0) {
    logger.info(`Removed ${ours.length} global commands from an earlier setup`);
  }
}

export function getSlashCommand(name: string): SlashCommand | undefined {
  return slashCommands.find((cmd) => cmd.data.name === name);
}
