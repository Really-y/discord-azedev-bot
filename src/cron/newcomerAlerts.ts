import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { tOnboarding } from "../i18n/onboarding.js";
import {
  claimAlert,
  findWaitingNewcomers,
  markAnswered,
  releaseAlert,
} from "../services/newcomers.js";
import { answers, findAnswer, greets } from "../services/answers.js";
import { closeCalls } from "../services/calls.js";
import { noteMemberPost } from "../services/memberPosts.js";
import {
  forgetWaiting,
  isWaitingQuestion,
} from "../services/waitingMessages.js";
import type { WaitingNewcomer } from "../services/newcomers.js";
import { getGreeterRoleId, getLang } from "../services/settings.js";
import { logger } from "../utils/logger.js";
import { isOutage, wasNotSent } from "../utils/outage.js";
import { localHour } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

const MINUTE_MS = 60_000;
const MIN_WAIT_MS = 20 * MINUTE_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** The next day the greeters are told once more, and then never again. */
const REMIND_AFTER_MS = 20 * 60 * MINUTE_MS;

const DAY_STARTS_AT = 9;
const DAY_ENDS_AT = 23;

/** A raid must not turn into a stream of role pings. */
const ALERTS_PER_RUN = 3;

async function alertGreeters(
  client: Client,
  newcomer: WaitingNewcomer,
  roleId: string,
  kind: "alertedAt" | "remindedAt",
): Promise<void> {
  const channel = await client.channels
    .fetch(newcomer.channelId)
    .catch((error: unknown) => {
      if (isOutage(error)) throw error;
      return null;
    });
  if (channel?.isSendable() && !channel.isDMBased()) {
    const answeredAt = await findAnswer(channel, newcomer, greets);
    if (answeredAt) {
      const { messageId } = newcomer;
      await markAnswered(newcomer.userId, answeredAt);
      // A greeting is no answer to a question.
      const isOpen =
        (await isWaitingQuestion(messageId)) &&
        !(await findAnswer(channel, newcomer, answers));
      if (!isOpen) await forgetWaiting([messageId]);
      await closeCalls(client, isOpen ? [] : [messageId], [messageId]);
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
  const alert = {
    content: tOnboarding(
      await getLang(),
      kind === "remindedAt"
        ? "alert_again"
        : (await isWaitingQuestion(newcomer.messageId))
          ? "alert_question"
          : "alert",
      { role: roleId },
    ),
    // Fails when the message was deleted, and then there is nothing to answer.
    reply: { messageReference: newcomer.messageId, failIfNotExists: true },
    allowedMentions: { roles: [roleId], repliedUser: false },
  };
  const { id } = await channel.send(alert).catch(async (error: unknown) => {
    if (wasNotSent(error)) await releaseAlert(newcomer.userId, kind);
    throw error;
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
        error: errorText(error),
      });
    }
  }
}

export function startNewcomerAlerts(client: Client): void {
  scheduleJob("newcomerAlerts", "*/5 * * * *", () => runNewcomerAlerts(client));
}
