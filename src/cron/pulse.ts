import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { closedEmbed, pulseMessage, resultEmbed } from "../components/pulse.js";
import { canOpenPulse, isPulseDimension } from "../domain/pulse.js";
import type { Lang } from "../i18n/translate.js";
import { checkWritable } from "../services/database.js";
import {
  closeOverduePulses,
  markPulseAnnounced,
  markPulsePosted,
  preparePulse,
  unannouncedPulses,
} from "../services/pulse.js";
import type { ClosedPulse } from "../services/pulse.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { fetchSendable, fetchTextChannel } from "../services/setup.js";
import { logger } from "../utils/logger.js";
import { isOutage } from "../utils/outage.js";
import { dayKey, localHour } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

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
  await closeOverduePulses();
  for (const pulse of await unannouncedPulses()) {
    await announceResult(client, pulse, lang);
  }
  if (canOpenPulse(dayKey(), localHour())) await openPulse(client, lang);
}

async function openPulse(client: Client, lang: Lang): Promise<void> {
  const { community } = await getChannelIds();
  if (!community) return;
  const channel = await fetchSendable(client, community);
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
  const { channelId, messageId, result, isOld } = pulse;
  try {
    const { community, dailyQuestion } = await getChannelIds();
    // Turned off or moved since the poll was opened.
    const channel = community ? await fetchSendable(client, community) : null;
    if (community && !channel && !isOld) {
      logger.warn("pulse: could not post the result, channel not reachable");
      return;
    }
    // One that cannot be noted as posted would be posted every hour.
    await checkWritable();
    const asked = await fetchTextChannel(client, channelId);
    if (asked && messageId) {
      const question = await asked.messages
        .fetch(messageId)
        .catch((error: unknown) => {
          // Tried again later, or the buttons would stay there forever.
          if (isOutage(error)) throw error;
          return null;
        });
      await question?.edit({
        embeds: [closedEmbed(lang, pulse)],
        components: [],
      });
    }
    if (channel && result && !isOld) {
      const embed = resultEmbed(lang, pulse, result, Boolean(dailyQuestion));
      await channel.send({ embeds: [embed] });
    }
    await markPulseAnnounced(pulse.id);
  } catch (error) {
    logger.warn("pulse: could not post the result", {
      error: errorText(error),
    });
  }
}
