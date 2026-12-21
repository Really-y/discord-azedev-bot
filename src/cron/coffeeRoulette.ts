import cron from "node-cron";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, TextChannel } from "discord.js";
import type { Client } from "discord.js";
import { db } from "../services/database";
import {
  generatePairs,
  getIsoWeek,
  ROULETTE_CONFIRM_BUTTON_ID,
  ROULETTE_OPTOUT_BUTTON_ID,
} from "../services/roulette";
import { getChannelIds } from "../services/settings";
import { coffeeRouletteEmbed } from "../utils/embedBuilder";
import { logger } from "../utils/logger";
import { TIMEZONE } from "../utils/constants";

let running = false;

export function startCoffeeRoulette(client: Client): void {
  cron.schedule(
    "0 12 * * 5",
    async () => {
      if (running) {
        logger.warn("coffeeRoulette: previous run still active, skipping");
        return;
      }
      running = true;
      try {
        await runCoffeeRoulette(client);
      } catch (error) {
        logger.error("coffeeRoulette failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        running = false;
      }
    },
    { timezone: TIMEZONE },
  );
  logger.info("coffeeRoulette cron scheduled (0 12 * * 5)");
}

export async function runCoffeeRoulette(client: Client): Promise<void> {
  const week = getIsoWeek(new Date());

  const existing = await db.coffeePair.findFirst({ where: { week } });
  if (existing) {
    logger.info(`coffeeRoulette: pairs already exist for week ${week}`);
    return;
  }

  const { coffeeRoulette: channelId } = await getChannelIds();
  if (!channelId) {
    logger.warn("coffeeRoulette: no channel configured, skipping");
    return;
  }
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !(channel instanceof TextChannel)) {
    logger.warn("coffeeRoulette: channel not found or not a text channel");
    return;
  }

  // Only pair people who are still in the server.
  const members = await channel.guild.members.fetch().catch(() => null);
  const memberIds = members ? new Set(members.filter((m) => !m.user.bot).map((m) => m.id)) : undefined;

  const groups = await generatePairs(week, { memberIds });
  const embed = coffeeRouletteEmbed(groups, week);

  const components =
    groups.length > 0
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(ROULETTE_CONFIRM_BUTTON_ID)
              .setLabel("Görüşdük")
              .setEmoji("☕")
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(ROULETTE_OPTOUT_BUTTON_ID)
              .setLabel("Növbəti həftələrdən çıx")
              .setStyle(ButtonStyle.Secondary),
          ),
        ]
      : [];

  // Ping only the people who were paired — not @everyone every week.
  // (parse:users pings exactly the mentions in content; an explicit list is capped at 100.)
  const pairedIds = groups.flat();
  const mentionChunks: string[] = [];
  let current = "";
  for (const id of pairedIds) {
    const m = `<@${id}> `;
    if (current.length + m.length > 1900) {
      mentionChunks.push(current.trim());
      current = "";
    }
    current += m;
  }
  if (current.trim()) mentionChunks.push(current.trim());

  await channel.send({
    content: mentionChunks[0],
    embeds: [embed],
    components,
    allowedMentions: { parse: ["users"] },
  });
  for (const chunk of mentionChunks.slice(1)) {
    await channel.send({ content: chunk, allowedMentions: { parse: ["users"] } });
  }
  logger.info("coffeeRoulette: posted to channel");
}
