import type { Client } from "discord.js";
import { onceAWeek } from "./onceAWeek.js";
import { scheduleJob } from "./schedule.js";
import { healthMessage, loadHealthView } from "../commands/health.js";
import { rememberSteps } from "../services/health.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable } from "../services/setup.js";
import { logger } from "../utils/logger.js";

export function startHealthReport(client: Client): void {
  scheduleJob("healthReport", "0 9-20 * * 1", () => runHealthReport(client));
}

export function runHealthReport(client: Client): Promise<void> {
  return onceAWeek("healthReport", () => postHealthReport(client));
}

async function postHealthReport(client: Client): Promise<boolean> {
  const { adminReport } = await getChannelIds();
  if (!adminReport) return false;
  const channel = await fetchSendable(client, adminReport);
  if (!channel || channel.isDMBased()) {
    logger.warn("healthReport: admin report channel is not reachable");
    return false;
  }
  const view = await loadHealthView(channel.guild);
  if (!view) return true;
  await channel.send(healthMessage(await getLang(), view));
  await rememberSteps(view.plan.given);
  return true;
}
