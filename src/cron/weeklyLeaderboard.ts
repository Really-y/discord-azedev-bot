import cron from "node-cron";
import { TextChannel } from "discord.js";
import type { Client } from "discord.js";
import { getRanking } from "../services/leaderboard";
import { getChannelIds } from "../services/settings";
import { brandEmbed, HOW_TO_EARN } from "../utils/embedBuilder";
import { logger } from "../utils/logger";
import { TIMEZONE } from "../utils/constants";

let running = false;

/**
 * Monday recognition post. The leaderboard channel existed but nothing was ever posted there.
 * Public weekly recognition rewards the people who helped, and the weekly reset tells everyone
 * else "you can be on this list next week".
 */
export function startWeeklyLeaderboard(client: Client): void {
  cron.schedule(
    "0 11 * * 1",
    async () => {
      if (running) return;
      running = true;
      try {
        await postWeeklyLeaderboard(client);
      } catch (error) {
        logger.error("weeklyLeaderboard failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        running = false;
      }
    },
    { timezone: TIMEZONE },
  );
  logger.info("weeklyLeaderboard cron scheduled (0 11 * * 1)");
}

export async function postWeeklyLeaderboard(client: Client): Promise<void> {
  const { leaderboard: channelId } = await getChannelIds();
  if (!channelId) return;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !(channel instanceof TextChannel)) {
    logger.warn("weeklyLeaderboard: channel not found or not a text channel");
    return;
  }

  const top = (await getRanking("week")).slice(0, 10);
  const embed = brandEmbed("🏆 Həftənin töhfəçiləri");

  if (top.length === 0) {
    embed.setDescription(
      "Keçən həftə heç kim xal qazanmadı. Bu həftə siyahıya ilk düşən sən ola bilərsən:\n\n" +
        HOW_TO_EARN,
    );
  } else {
    const lines = top.map((e) => {
      const medal = e.rank === 1 ? "🥇" : e.rank === 2 ? "🥈" : e.rank === 3 ? "🥉" : `**#${e.rank}**`;
      return `${medal} <@${e.discordId}> — ${e.points} AzC`;
    });
    embed.setDescription(
      "Keçən 7 gündə başqalarına ən çox kömək edənlər. Təşəkkürlər! 🙏\n\n" +
        lines.join("\n") +
        "\n\nSiyahı hər həftə sıfırlanır — növbəti həftə burada sən də ola bilərsən. `/leaderboard`",
    );
  }

  // Mentions render as names but nobody gets pinged.
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  logger.info("weeklyLeaderboard: posted");
}
