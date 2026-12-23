import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { healthEmbeds } from "../commands/health.js";
import { loadCommunityHealth } from "../services/health.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { logger } from "../utils/logger.js";

export function startHealthReport(client: Client): void {
  scheduleJob("healthReport", "0 9 * * 1", () => postHealthReport(client));
}

export async function postHealthReport(client: Client): Promise<void> {
  const { adminReport } = await getChannelIds();
  if (!adminReport) return;
  const channel = await client.channels.fetch(adminReport).catch(() => null);
  if (!channel?.isSendable()) {
    logger.warn("healthReport: admin report channel is not reachable");
    return;
  }
  const health = await loadCommunityHealth();
  if (!health) return;
  await channel.send({ embeds: healthEmbeds(await getLang(), health) });
}
