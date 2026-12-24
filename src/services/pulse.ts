import { createHmac, randomBytes } from "node:crypto";
import type { Pulse } from "@prisma/client";
import { db } from "./database.js";
import {
  isPulseDimension,
  pulseEnd,
  nextDimension,
  summarisePulse,
} from "../domain/pulse.js";
import type { PulseDimension, PulseResult } from "../domain/pulse.js";
import { tPulse } from "../i18n/pulse.js";
import type { Lang } from "../i18n/translate.js";
import { withLock } from "../utils/lock.js";
import { dayKey, isoWeek } from "../utils/time.js";

export interface ClosedPulse {
  id: string;
  dimension: PulseDimension;
  channelId: string | null;
  messageId: string | null;
  /** Null when fewer than five people voted. */
  result: PulseResult | null;
  /** The result when the same question was asked before. */
  previous: PulseResult | null;
  /** Whether it closed so long ago that its result is no longer news. */
  isOld: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
const ANNOUNCE_WITHIN_MS = 24 * HOUR_MS;
/** Until the end of Saturday, in case Thursday's question stays another day. */
const FOLLOW_UP_MS = 60 * HOUR_MS;

function pulseLock<T>(pulseId: string, task: () => Promise<T>): Promise<T> {
  return withLock(`pulse:${pulseId}`, task);
}

/**
 * This week's pulse if it still has to be posted: a new one, or one whose post
 * failed earlier. Null when it is already posted, closed, or another is open.
 */
export async function preparePulse(channelId: string): Promise<Pulse | null> {
  const week = isoWeek(dayKey());
  const existing = await db.pulse.findUnique({ where: { week } });
  if (existing) {
    if (existing.closedAt || existing.messageId) return null;
    return db.pulse.update({ where: { week }, data: { channelId } });
  }
  if (await db.pulse.count({ where: { closedAt: null } })) return null;

  const last = await db.pulse.findFirst({ orderBy: { openedAt: "desc" } });
  return db.pulse.create({
    data: {
      week,
      channelId,
      dimension: nextDimension(last?.dimension ?? null),
      secret: randomBytes(32).toString("hex"),
      openedAt: new Date(),
    },
  });
}

export async function markPulsePosted(
  pulseId: string,
  messageId: string,
): Promise<void> {
  await db.pulse.update({ where: { id: pulseId }, data: { messageId } });
}

function voterKeyFor(secret: string, discordId: string): string {
  return createHmac("sha256", secret).update(discordId).digest("hex");
}

/** Removes the member's vote from an open pulse. Closed ones are anonymous. */
export async function withdrawVote(discordId: string): Promise<void> {
  const open = await db.pulse.findMany({ where: { secret: { not: null } } });
  for (const { id: pulseId, secret } of open) {
    if (!secret) continue;
    const voterKey = voterKeyFor(secret, discordId);
    await db.pulseResponse.deleteMany({ where: { pulseId, voterKey } });
  }
}

/**
 * Stores or changes a vote. The member's ID is never stored: only a hash that
 * cannot be recomputed once the pulse closes and its secret is erased.
 */
export async function votePulse(
  pulseId: string,
  discordId: string,
  score: number,
): Promise<"ok" | "closed"> {
  return pulseLock(pulseId, async () => {
    const pulse = await db.pulse.findUnique({ where: { id: pulseId } });
    if (!pulse?.secret || pulse.closedAt) return "closed";
    const voterKey = voterKeyFor(pulse.secret, discordId);
    await db.pulseResponse.upsert({
      where: { pulseId_voterKey: { pulseId, voterKey } },
      update: { score },
      create: { pulseId, voterKey, score },
    });
    return "ok";
  });
}

/** Closes every pulse past its time, whether or not Discord can be reached. */
export async function closeOverduePulses(): Promise<void> {
  const open = await db.pulse.findMany({ where: { closedAt: null } });
  for (const pulse of open) {
    // After downtime, too, it counts as closed when it was due: a result from
    // last week is not news.
    const end = pulseEnd(dayKey(pulse.openedAt));
    if (end.getTime() <= Date.now()) await closePulse(pulse, end);
  }
}

/** Closed pulses whose question in the channel does not show it yet. */
export async function unannouncedPulses(): Promise<ClosedPulse[]> {
  const closed = await db.pulse.findMany({
    where: { closedAt: { not: null }, channelId: { not: null } },
  });
  const described = await Promise.all(closed.map(describePulse));
  return described.filter((pulse) => pulse !== null);
}

/** Forgets where a pulse was posted, which marks its result as announced. */
export async function markPulseAnnounced(id: string): Promise<void> {
  await db.pulse.update({
    where: { id },
    data: { channelId: null, messageId: null },
  });
}

async function closePulse(pulse: Pulse, closedAt: Date): Promise<void> {
  await pulseLock(pulse.id, async () => {
    if (!pulse.messageId) {
      // Never reached the channel. Removing it keeps its question in rotation.
      const { count } = await db.pulse.deleteMany({
        where: { id: pulse.id, closedAt: null, responses: { none: {} } },
      });
      if (count > 0) return;
    }
    await db.pulse.updateMany({
      where: { id: pulse.id, closedAt: null },
      data: { closedAt, secret: null },
    });
  });
}

async function pulseResult(pulseId: string): Promise<PulseResult | null> {
  const rows = await db.pulseResponse.findMany({
    where: { pulseId },
    select: { score: true },
  });
  return summarisePulse(rows.map((row) => row.score));
}

async function describePulse(pulse: Pulse): Promise<ClosedPulse | null> {
  const { id, dimension, channelId, messageId, openedAt, closedAt } = pulse;
  if (!isPulseDimension(dimension)) return null;
  const previous = await db.pulse.findFirst({
    where: { dimension, closedAt: { not: null }, openedAt: { lt: openedAt } },
    orderBy: { openedAt: "desc" },
  });
  const before = previous ? await pulseResult(previous.id) : null;
  return {
    id,
    dimension,
    channelId,
    messageId,
    result: await pulseResult(id),
    previous: before,
    isOld:
      closedAt !== null && closedAt.getTime() < Date.now() - ANNOUNCE_WITHIN_MS,
  };
}

const ASKED_KEY = "PULSE_ASKED";

/**
 * A question about what the last poll measured, for the day after its result.
 * Once posted it must be noted, also in case an admin replaces it.
 */
export async function pulseQuestion(
  lang: Lang,
): Promise<{ question: string; pulseId: string } | null> {
  const pulse = await lastClosedPulse(new Date(Date.now() - FOLLOW_UP_MS));
  if (!pulse?.result) return null;
  const asked = await db.setting.findUnique({ where: { key: ASKED_KEY } });
  if (asked?.value === pulse.id) return null;
  const question = tPulse(lang, `follow_${pulse.dimension}`);
  return { question, pulseId: pulse.id };
}

export async function notePulseAsked(pulseId: string): Promise<void> {
  await db.setting.upsert({
    where: { key: ASKED_KEY },
    update: { value: pulseId },
    create: { key: ASKED_KEY, value: pulseId },
  });
}

/** The latest pulse, unless it closed so long ago that it says little about now. */
export async function lastClosedPulse(
  since: Date,
): Promise<ClosedPulse | null> {
  const pulse = await db.pulse.findFirst({
    where: { closedAt: { gte: since } },
    orderBy: { openedAt: "desc" },
  });
  return pulse ? describePulse(pulse) : null;
}
