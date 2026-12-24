import type { Prisma } from "@prisma/client";
import type { Message } from "discord.js";
import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { withMemberLock } from "./progress.js";
import { getGreeterRoleId } from "./settings.js";
import { isNewcomer } from "../domain/newcomers.js";
import type { Arrival } from "../domain/newcomers.js";

const WELCOMES_PER_MINUTE = 5;

/** Ledger type of the zero-amount entry that marks a posted introduction. */
export const INTRO_ENTRY = "INTRO";

/** When members arrived, so replies do not query the database for every message. */
const arrivals = new Map<string, Arrival>();

/** Members whose first message is already recorded. */
const spoken = new Set<string>();

let recentWelcomes: number[] = [];

/** Drops everything remembered about a member, for data deletion. */
export function forgetNewcomer(discordId: string): void {
  arrivals.delete(discordId);
  spoken.delete(discordId);
}

/**
 * Stores a member who just joined. Returns true only the first time the server
 * sees them, so people who leave and rejoin are not welcomed again.
 */
export function recordJoin(input: {
  discordId: string;
  username: string;
  joinedAt: Date;
}): Promise<boolean> {
  const { discordId, username, joinedAt } = input;
  return withMemberLock(discordId, async () => {
    const known = await db.user.findUnique({
      where: { discordId },
      select: { trackingOptOut: true },
    });
    if (known?.trackingOptOut) return false;
    await db.user.upsert({
      where: { discordId },
      update: { username, joinedAt, leftAt: null },
      create: { discordId, username, joinedAt },
    });
    // Read again when needed: they may have been here before.
    arrivals.delete(discordId);
    return known === null;
  });
}

export async function recordLeave(discordId: string): Promise<void> {
  // The next message must clear leftAt even if the rejoin event was missed.
  forgetNewcomer(discordId);
  await db.user.updateMany({
    where: { discordId, trackingOptOut: false },
    data: { leftAt: new Date() },
  });
}

/**
 * Catches up on joins and departures missed while the bot was offline. Only
 * members the bot already knows are touched: a row per silent member would
 * have no use.
 */
export async function syncMembership(
  present: ReadonlyMap<string, { joinedAt: Date | null }>,
): Promise<void> {
  const known = await db.user.findMany({
    where: { trackingOptOut: false },
    select: { discordId: true, joinedAt: true, leftAt: true },
  });
  for (const user of known) {
    const member = present.get(user.discordId);
    if (!member) {
      if (!user.leftAt) await recordLeave(user.discordId);
      continue;
    }
    const joinedAt = member.joinedAt ?? user.joinedAt;
    if (user.leftAt || joinedAt?.getTime() !== user.joinedAt?.getTime()) {
      await db.user.updateMany({
        where: { discordId: user.discordId, trackingOptOut: false },
        data: { joinedAt, leftAt: null },
      });
      forgetNewcomer(user.discordId);
    }
  }
}

/** Limits welcome posts during a raid. The caller skips when this is false. */
export function takeWelcomeSlot(): boolean {
  const now = Date.now();
  recentWelcomes = recentWelcomes.filter((time) => now - time < 60_000);
  if (recentWelcomes.length >= WELCOMES_PER_MINUTE) return false;
  recentWelcomes.push(now);
  return true;
}

/**
 * Starts watching for a reply when this is a newcomer's first message. Returns
 * whether it is.
 */
export async function noteFirstMessage(input: {
  discordId: string;
  username: string;
  joinedAt: Date | null;
  channelId: string;
  messageId: string;
}): Promise<boolean> {
  const { discordId, username, channelId, messageId } = input;
  if (spoken.has(discordId)) return false;

  return withMemberLock(discordId, async () => {
    const before = await db.user.findUnique({ where: { discordId } });
    if (before?.trackingOptOut) return false;
    const joinedAt = input.joinedAt ?? before?.joinedAt ?? null;
    const present = { joinedAt, leftAt: null };
    const user = await db.user.upsert({
      where: { discordId },
      update: present,
      create: { discordId, username, ...present },
    });
    const now = new Date();
    const claimed = await db.user.updateMany({
      where: { discordId, firstMessageAt: null },
      data: { firstMessageAt: now },
    });
    const isFirst =
      claimed.count === 1 && isNewcomer({ joinedAt, firstMessageAt: now });
    if (isFirst) {
      await db.newcomerWatch.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id, channelId, messageId, createdAt: now },
      });
    }
    spoken.add(discordId);
    return isFirst;
  });
}

/**
 * Forgets deleted first messages. Their authors get another chance: whatever
 * they write next is watched instead.
 */
export async function forgetFirstMessages(messageIds: string[]): Promise<void> {
  const watches = await db.newcomerWatch.findMany({
    // Not after an alert: deleting it must not call the greeters once more.
    where: { messageId: { in: messageIds }, repliedAt: null, alertedAt: null },
    select: { userId: true, user: { select: { discordId: true } } },
  });
  for (const { userId, user } of watches) {
    await withMemberLock(user.discordId, async () => {
      await db.newcomerWatch.deleteMany({ where: { userId } });
      await db.user.updateMany({
        where: { id: userId },
        data: { firstMessageAt: null },
      });
      forgetNewcomer(user.discordId);
    });
  }
}

/**
 * Records a reply to `targetId`. Returns true when the target is a newcomer,
 * so the replier can be credited for welcoming them.
 */
export async function noteReplyTo(targetId: string): Promise<boolean> {
  let arrival = arrivals.get(targetId);
  if (!arrival) {
    const user = await db.user.findUnique({
      where: { discordId: targetId },
      select: { joinedAt: true, firstMessageAt: true },
    });
    // Unknown join times are not cached: they are filled in later.
    if (!user?.joinedAt) return false;
    arrival = user;
    arrivals.set(targetId, arrival);
  }
  if (!isNewcomer(arrival)) return false;
  await markReplied({ user: { discordId: targetId } }, new Date());
  return true;
}

async function markReplied(
  where: Prisma.NewcomerWatchWhereInput,
  repliedAt: Date,
): Promise<void> {
  await db.newcomerWatch.updateMany({
    where: { ...where, repliedAt: null },
    data: { repliedAt },
  });
}

/** Records any human reply to a member who is being watched. */
export async function recordReply(
  discordId: string,
  channelId?: string,
): Promise<void> {
  // A thread has the ID of the message it was started from.
  const where = channelId
    ? { OR: [{ channelId }, { messageId: channelId }] }
    : {};
  await markReplied({ user: { discordId }, ...where }, new Date());
}

export type IntroStatus = "available" | "already_posted" | "opted_out";

/** Whether the member can still introduce themselves. Reserves nothing. */
export async function introStatus(discordId: string): Promise<IntroStatus> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: {
      trackingOptOut: true,
      transactions: { where: { type: INTRO_ENTRY }, take: 1 },
    },
  });
  if (user?.trackingOptOut) return "opted_out";
  return user?.transactions.length ? "already_posted" : "available";
}

export type IntroClaim =
  | { status: "claimed"; entryId: string }
  | { status: Exclude<IntroStatus, "available"> };

/** Reserves the member's one introduction before it is posted. */
export function claimIntro(
  discordId: string,
  username: string,
): Promise<IntroClaim> {
  return withMemberLock(discordId, async () => {
    const status = await introStatus(discordId);
    if (status !== "available") return { status };
    await ensureUser(discordId, username);
    const entry = await db.transaction.create({
      data: {
        user: { connect: { discordId } },
        amount: 0,
        type: INTRO_ENTRY,
        description: "Introduction posted",
      },
    });
    return { status: "claimed", entryId: entry.id };
  });
}

/** Gives the introduction back when it could not be posted. */
export async function releaseIntro(entryId: string): Promise<void> {
  await db.transaction.deleteMany({ where: { id: entryId } });
}

/**
 * Treats a posted introduction as the member's message. If they had already
 * written elsewhere, the watch moves to the introduction, which is easier to
 * answer than a "hi".
 */
export async function noteIntro(input: {
  discordId: string;
  username: string;
  joinedAt: Date | null;
  channelId: string;
  messageId: string;
}): Promise<void> {
  await noteFirstMessage(input);
  const { discordId, channelId, messageId } = input;
  const owner = { user: { discordId } };
  await db.newcomerWatch.updateMany({
    where: { ...owner, repliedAt: null },
    data: { createdAt: new Date() },
  });
  const watch = await db.newcomerWatch.findFirst({ where: owner });
  if (!watch) return;
  await db.newcomerWatch.update({
    where: { userId: watch.userId },
    data: { channelId, messageId },
  });
  // An alert about their first message is now one about the introduction.
  await db.memberPost.updateMany({
    where: { callFor: watch.messageId, kind: "alert" },
    data: { callFor: messageId },
  });
}

export interface WaitingNewcomer {
  userId: string;
  discordId: string;
  channelId: string;
  messageId: string;
}

/**
 * First messages from `oldest` to `newest` that nobody has replied to yet.
 * `alertedBefore` asks for those the greeters were told about before that time,
 * once; null for those they were never told about.
 */
export async function findWaitingNewcomers(
  oldest: Date,
  newest: Date,
  alertedBefore: Date | null,
  limit: number,
): Promise<WaitingNewcomer[]> {
  const watches = await db.newcomerWatch.findMany({
    where: {
      repliedAt: null,
      alertedAt: alertedBefore && { lte: alertedBefore },
      remindedAt: null,
      createdAt: { gte: oldest, lte: newest },
      user: { trackingOptOut: false, leftAt: null },
    },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { discordId: true } } },
  });
  // Someone was already asked by name: a third appeal by the bot under the same
  // message would not bring a person either.
  const calls = await db.memberPost.findMany({
    where: {
      kind: "question",
      userId: { in: watches.map(({ userId }) => userId) },
    },
  });
  const wasAsked = ({ userId, createdAt }: (typeof watches)[number]) =>
    calls.some((call) => call.userId === userId && call.createdAt >= createdAt);
  const open = alertedBefore
    ? watches.filter((watch) => !wasAsked(watch))
    : watches;
  return open.slice(0, limit).map(({ userId, channelId, messageId, user }) => ({
    userId,
    discordId: user.discordId,
    channelId,
    messageId,
  }));
}

export async function markAnswered(
  userId: string,
  repliedAt: Date,
): Promise<void> {
  await markReplied({ userId }, repliedAt);
}

/** First messages of these members, if they were written in this channel. */
export async function firstMessagesOf(
  discordIds: string[],
  channelId: string,
): Promise<string[]> {
  if (discordIds.length === 0) return [];
  const watches = await db.newcomerWatch.findMany({
    where: { channelId, user: { discordId: { in: discordIds } } },
    select: { messageId: true },
  });
  return watches.map(({ messageId }) => messageId);
}

/** How long after an alert a greeter's message is taken for the greeting. */
const GREETING_MS = 30 * 60 * 1000;

/**
 * Greeters often just write "welcome" after an alert, without "reply". Returns
 * the first messages that are answered by it.
 */
export async function noteGreeting(message: Message): Promise<string[]> {
  const greeters = await getGreeterRoleId();
  if (!greeters || !message.member?.roles.cache.has(greeters)) return [];
  const recently = { gte: new Date(Date.now() - GREETING_MS) };
  const watches = await db.newcomerWatch.findMany({
    where: {
      channelId: message.channelId,
      repliedAt: null,
      user: { discordId: { not: message.author.id } },
      OR: [{ alertedAt: recently }, { remindedAt: recently }],
    },
    select: { userId: true, messageId: true },
  });
  for (const { userId } of watches) await markAnswered(userId, new Date());
  return watches.map(({ messageId }) => messageId);
}

/** True for exactly one caller, and only while the newcomer is still waiting. */
export async function claimAlert(
  userId: string,
  kind: "alertedAt" | "remindedAt",
): Promise<boolean> {
  const claimed = await db.newcomerWatch.updateMany({
    where: { userId, [kind]: null, repliedAt: null },
    data: { [kind]: new Date() },
  });
  return claimed.count === 1;
}

/** Lets the next run alert again, when Discord could not be reached. */
export async function releaseAlert(
  userId: string,
  kind: "alertedAt" | "remindedAt",
): Promise<void> {
  await db.newcomerWatch.updateMany({
    where: { userId },
    data: { [kind]: null },
  });
}
