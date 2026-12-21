import cron from "node-cron";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Client } from "discord.js";
import { db } from "../services/database";
import { getTodayQuestion } from "../services/dailyQuestion";
import { getChannelIds } from "../services/settings";
import { REMINDER_OPTOUT_BUTTON_ID } from "../services/preferences";
import { brandEmbed } from "../utils/embedBuilder";
import { logger } from "../utils/logger";
import {
  INACTIVITY_GIVE_UP_DAYS,
  INACTIVITY_THRESHOLD_DAYS,
  TIMEZONE,
} from "../utils/constants";
import { daysAgo } from "../utils/time";

let running = false;

/** Small delay between DMs to stay well within Discord rate limits. */
const DM_DELAY_MS = 1500;

export function startInactivityReminder(client: Client): void {
  cron.schedule(
    "0 18 * * 3",
    async () => {
      if (running) {
        logger.warn("inactivityReminder: previous run still active, skipping");
        return;
      }
      running = true;
      try {
        await runInactivityReminder(client);
      } catch (error) {
        logger.error("inactivityReminder failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        running = false;
      }
    },
    { timezone: TIMEZONE },
  );
  logger.info("inactivityReminder cron scheduled (0 18 * * 3)");
}

/**
 * Rules that keep a reminder feeling like an invitation, not nagging:
 * - only after INACTIVITY_THRESHOLD_DAYS of silence, and never after INACTIVITY_GIVE_UP_DAYS
 * - at most ONE reminder per absence (no new one until the person has been active again)
 * - only people still in the server who haven't opted out
 * - a one-click "don't send these" button in every DM
 * - a concrete, low-effort hook (today's question) instead of guilt ("we miss you", "stay active")
 */
export async function runInactivityReminder(client: Client): Promise<void> {
  const candidates = await db.user.findMany({
    where: {
      remindersOptOut: false,
      lastActive: { lt: daysAgo(INACTIVITY_THRESHOLD_DAYS), gte: daysAgo(INACTIVITY_GIVE_UP_DAYS) },
    },
    select: { discordId: true, username: true, lastActive: true, lastReminderAt: true },
  });

  // One reminder per absence: skip anyone already reminded since they were last active.
  const toNotify = candidates.filter(
    (u) => !u.lastReminderAt || (u.lastActive !== null && u.lastReminderAt < u.lastActive),
  );
  if (toNotify.length === 0) {
    logger.info("inactivityReminder: nobody to remind");
    return;
  }

  const guildId = process.env.DISCORD_GUILD_ID;
  const guild = guildId ? await client.guilds.fetch(guildId).catch(() => null) : client.guilds.cache.first();
  const question = await getTodayQuestion();
  const { dailyQuestion: dailyChannelId } = await getChannelIds();

  const description = [
    `Salam, {name}! Azedev-də son vaxtlar görünmürsən — tamamilə normaldır, hamının məşğul dövrü olur.`,
    "",
    question
      ? `Vaxtın olanda, bugünkü suala bir-iki cümlə ilə cavab verə bilərsən:\n> ${question.question}${dailyChannelId ? `\n<#${dailyChannelId}>` : ""}`
      : "Vaxtın olanda içəri bax — kiminsə sualına cavab vermək və ya öz sualını yazmaq kifayətdir.",
    "",
    "Bu, bir dəfəlik xatırlatmadır. Yenidən yazmayacağam, əgər sən özün qayıtmasan.",
  ].join("\n");

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(REMINDER_OPTOUT_BUTTON_ID)
      .setLabel("Belə mesajlar göndərmə")
      .setStyle(ButtonStyle.Secondary),
  );

  let notified = 0;
  for (const user of toNotify) {
    try {
      if (guild) {
        const member = await guild.members.fetch(user.discordId).catch(() => null);
        if (!member) continue; // left the server — never DM people who left
      }
      const discordUser = await client.users.fetch(user.discordId);
      await discordUser.send({
        embeds: [
          brandEmbed("👋 Azedev").setDescription(
            description.replace("{name}", discordUser.displayName ?? user.username),
          ),
        ],
        components: [row],
      });
      notified++;
    } catch (error) {
      logger.warn(`inactivityReminder: could not DM ${user.discordId}`, {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      // Mark as reminded even on failure (closed DMs) so we don't retry every week.
      await db.user
        .update({ where: { discordId: user.discordId }, data: { lastReminderAt: new Date() } })
        .catch(() => {});
      await new Promise((r) => setTimeout(r, DM_DELAY_MS));
    }
  }

  logger.info(`inactivityReminder: notified ${notified}/${toNotify.length} users`);
}
