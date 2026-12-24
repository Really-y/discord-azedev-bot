import { Collection } from "discord.js";
import type { Client, Message, SendableChannels } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { tOnboarding } from "../i18n/onboarding.js";
import {
  claimAlert,
  findWaitingNewcomers,
  markAnswered,
} from "../services/newcomers.js";
import { closeCalls } from "../services/calls.js";
import { noteMemberPost } from "../services/memberPosts.js";
import { forgetWaiting } from "../services/waitingMessages.js";
import type { WaitingNewcomer } from "../services/newcomers.js";
import { getGreeterRoleId, getLang } from "../services/settings.js";
import { logger } from "../utils/logger.js";
import { localHour } from "../utils/time.js";

const MINUTE_MS = 60_000;
const MIN_WAIT_MS = 20 * MINUTE_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** The next day the greeters are told once more, and then never again. */
const REMIND_AFTER_MS = 20 * 60 * MINUTE_MS;

const DAY_STARTS_AT = 9;
const DAY_ENDS_AT = 23;

/** A raid must not turn into a stream of role pings. */
const ALERTS_PER_RUN = 3;

/**
 * When someone first answered in a way the message counters do not see: by
 * mentioning the newcomer, or with a reply as short as "👋".
 */
async function findAnswer(
  channel: SendableChannels,
  newcomer: WaitingNewcomer,
): Promise<Date | null> {
  const later = await channel.messages
    .fetch({ after: newcomer.messageId, limit: 100 })
    .catch(() => null);
  const answers = (later ?? new Collection<string, Message>()).filter(
    (message) =>
      !message.author.bot &&
      message.author.id !== newcomer.discordId &&
      (message.reference?.messageId === newcomer.messageId ||
        message.mentions.users.has(newcomer.discordId)),
  );
  if (answers.size === 0) return null;
  return new Date(
    Math.min(...answers.map((message) => message.createdTimestamp)),
  );
}

async function alertGreeters(
  client: Client,
  newcomer: WaitingNewcomer,
  roleId: string,
  kind: "alertedAt" | "remindedAt",
): Promise<void> {
  const channel = await client.channels
    .fetch(newcomer.channelId)
    .catch(() => null);
  if (channel?.isSendable()) {
    const answeredAt = await findAnswer(channel, newcomer);
    if (answeredAt) {
      await forgetWaiting([newcomer.messageId]);
      await markAnswered(newcomer.userId, answeredAt);
      await closeCalls(client, [newcomer.messageId]);
      return;
    }
  }
  // Nobody would be notified, and a public "nobody replied" helps no one.
  if (channel && "guild" in channel) {
    if (!channel.guild.roles.cache.get(roleId)?.members.size) return;
  }
  // Claimed even when the channel is unusable, so it is not retried all day.
  if (!(await claimAlert(newcomer.userId, kind)) || !channel?.isSendable())
    return;
  const { id } = await channel.send({
    content: tOnboarding(
      await getLang(),
      kind === "alertedAt" ? "alert" : "alert_again",
      { role: roleId },
    ),
    // Fails when the message was deleted, and then there is nothing to answer.
    reply: { messageReference: newcomer.messageId, failIfNotExists: true },
    allowedMentions: { roles: [roleId], repliedUser: false },
  });
  // Greeters may reply to the alert instead of the newcomer.
  await noteMemberPost(newcomer.discordId, id, "alert", newcomer);
}

export async function runNewcomerAlerts(client: Client): Promise<void> {
  const hour = localHour();
  if (hour < DAY_STARTS_AT || hour >= DAY_ENDS_AT) return;
  const roleId = await getGreeterRoleId();
  if (!roleId) return;

  const ago = (ms: number) => new Date(Date.now() - ms);
  const fresh = await findWaitingNewcomers(
    ago(DAY_MS),
    ago(MIN_WAIT_MS),
    null,
    ALERTS_PER_RUN,
  );
  const overlooked = await findWaitingNewcomers(
    ago(3 * DAY_MS),
    ago(REMIND_AFTER_MS),
    ago(REMIND_AFTER_MS),
    ALERTS_PER_RUN - fresh.length,
  );
  const alerts = [
    ...fresh.map((newcomer) => ({ newcomer, kind: "alertedAt" as const })),
    ...overlooked.map((newcomer) => ({
      newcomer,
      kind: "remindedAt" as const,
    })),
  ];
  for (const { newcomer, kind } of alerts) {
    try {
      await alertGreeters(client, newcomer, roleId, kind);
    } catch (error) {
      logger.warn("Could not post newcomer alert", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export function startNewcomerAlerts(client: Client): void {
  scheduleJob("newcomerAlerts", "*/5 * * * *", () => runNewcomerAlerts(client));
}
