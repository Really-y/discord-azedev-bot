import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { closedEmbed, pulseMessage, resultEmbed } from "../components/pulse.js";
import { canOpenPulse, isPulseDimension } from "../domain/pulse.js";
import type { Lang } from "../i18n/translate.js";
import {
  closeOverduePulses,
  markPulsePosted,
  preparePulse,
} from "../services/pulse.js";
import type { ClosedPulse } from "../services/pulse.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { logger } from "../utils/logger.js";
import { dayKey, localHour } from "../utils/time.js";

/**
 * Opens the pulse on Tuesday 12:00 and closes it on Thursday 12:00. It runs
 * every hour and acts only when something is due, so a tick missed during
 * downtime is made up an hour later at most.
 */
export function startPulse(client: Client): void {
  scheduleJob("pulse", "0 * * * *", () => runPulse(client));
}

export async function runPulse(client: Client): Promise<void> {
  const lang = await getLang();
  for (const pulse of await closeOverduePulses()) {
    await announceResult(client, pulse, lang);
  }
  if (canOpenPulse(dayKey(), localHour())) await openPulse(client, lang);
}

async function sendableChannel(client: Client, channelId: string) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  return channel?.isSendable() ? channel : null;
}

async function openPulse(client: Client, lang: Lang): Promise<void> {
  const { community } = await getChannelIds();
  if (!community) return;
  const channel = await sendableChannel(client, community);
  if (!channel) {
    logger.warn("pulse: community channel is not reachable");
    return;
  }
  const pulse = await preparePulse(community);
  if (!pulse || !isPulseDimension(pulse.dimension)) return;
  const message = await channel.send(
    pulseMessage(lang, pulse.id, pulse.dimension),
  );
  await markPulsePosted(pulse.id, message.id);
}

async function announceResult(
  client: Client,
  pulse: ClosedPulse,
  lang: Lang,
): Promise<void> {
  const { channelId, messageId, result } = pulse;
  if (!channelId) return;
  try {
    const channel = await sendableChannel(client, channelId);
    if (!channel) return;
    if (messageId) {
      const question = await channel.messages
        .fetch(messageId)
        .catch(() => null);
      await question?.edit({
        embeds: [closedEmbed(lang, pulse)],
        components: [],
      });
    }
    if (result)
      await channel.send({ embeds: [resultEmbed(lang, pulse, result)] });
  } catch (error) {
    logger.warn("pulse: could not post the result", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
