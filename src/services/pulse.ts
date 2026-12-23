import { createHmac, randomBytes } from "node:crypto";
import type { Pulse } from "@prisma/client";
import { db } from "./database.js";
import {
  isPulseDimension,
  isPulseOver,
  nextDimension,
  summarisePulse,
} from "../domain/pulse.js";
import type { PulseDimension, PulseResult } from "../domain/pulse.js";
import { withLock } from "../utils/lock.js";
import { dayKey, isoWeek, localHour } from "../utils/time.js";

export interface ClosedPulse {
  id: string;
  dimension: PulseDimension;
  channelId: string | null;
  messageId: string | null;
  /** Null when fewer than five people voted. */
  result: PulseResult | null;
  /** Average the last time this dimension was asked, when it had a result. */
  previousAverage: number | null;
}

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

/** Closes every pulse past its time and returns the ones to announce. */
export async function closeOverduePulses(): Promise<ClosedPulse[]> {
  const today = dayKey();
  const hour = localHour();
  const open = await db.pulse.findMany({ where: { closedAt: null } });
  const closed: ClosedPulse[] = [];
  for (const pulse of open) {
    if (!isPulseOver(dayKey(pulse.openedAt), today, hour)) continue;
    if (!(await closePulse(pulse))) continue;
    const summary = await describePulse(pulse);
    if (summary) closed.push(summary);
  }
  return closed;
}

async function closePulse(pulse: Pulse): Promise<boolean> {
  return pulseLock(pulse.id, async () => {
    if (!pulse.messageId) {
      // Never reached the channel. Removing it keeps its question in rotation.
      const { count } = await db.pulse.deleteMany({
        where: { id: pulse.id, closedAt: null, responses: { none: {} } },
      });
      if (count > 0) return false;
    }
    const { count } = await db.pulse.updateMany({
      where: { id: pulse.id, closedAt: null },
      data: { closedAt: new Date(), secret: null },
    });
    return count > 0;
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
  const { id, dimension, channelId, messageId, openedAt } = pulse;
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
    previousAverage: before?.average ?? null,
  };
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
