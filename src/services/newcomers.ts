import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { withMemberLock } from "./progress.js";
import { NEWCOMER_DAYS } from "../utils/constants.js";

const DAY_MS = 86_400_000;
const WELCOMES_PER_MINUTE = 5;

/** Ledger type of the zero-amount entry that marks a posted introduction. */
export const INTRO_ENTRY = "INTRO";

/** Since when members are here, so replies do not query the database for every message. */
const joinTimes = new Map<string, number>();

/** Members whose first message is already recorded. */
const spoken = new Set<string>();

let recentWelcomes: number[] = [];

function isNewcomer(since: number): boolean {
  return Date.now() - since <= NEWCOMER_DAYS * DAY_MS;
}

/** When a member first appeared. Rejoining does not make them new again. */
function memberSince(user: {
  joinedAt: Date | null;
  firstMessageAt: Date | null;
}): number | null {
  const times = [user.joinedAt, user.firstMessageAt].flatMap((time) =>
    time ? [time.getTime()] : [],
  );
  return times.length > 0 ? Math.min(...times) : null;
}

/** Drops everything remembered about a member, for data deletion. */
export function forgetNewcomer(discordId: string): void {
  joinTimes.delete(discordId);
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
    joinTimes.delete(discordId);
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
      claimed.count === 1 &&
      joinedAt !== null &&
      isNewcomer(joinedAt.getTime());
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
    where: { messageId: { in: messageIds }, repliedAt: null },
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
  let since = joinTimes.get(targetId);
  if (since === undefined) {
    const user = await db.user.findUnique({
      where: { discordId: targetId },
      select: { joinedAt: true, firstMessageAt: true },
    });
    // Unknown join times are not cached: they are filled in later.
    if (!user?.joinedAt) return false;
    since = memberSince(user) as number;
    joinTimes.set(targetId, since);
  }
  if (!isNewcomer(since)) return false;
  await markReplied({ user: { discordId: targetId } }, new Date());
  return true;
}

async function markReplied(
  where: { user: { discordId: string } } | { userId: string },
  repliedAt: Date,
): Promise<void> {
  await db.newcomerWatch.updateMany({
    where: { ...where, repliedAt: null },
    data: { repliedAt },
  });
}

/** Records any human reply to a member who is being watched. */
export async function recordReply(discordId: string): Promise<void> {
  await markReplied({ user: { discordId } }, new Date());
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
  await db.newcomerWatch.updateMany({
    where: owner,
    data: { channelId, messageId },
  });
}

export interface WaitingNewcomer {
  userId: string;
  discordId: string;
  channelId: string;
  messageId: string;
}

/** First messages from `oldest` to `newest` that nobody has replied to yet. */
export async function findWaitingNewcomers(
  oldest: Date,
  newest: Date,
  limit: number,
): Promise<WaitingNewcomer[]> {
  const watches = await db.newcomerWatch.findMany({
    where: {
      repliedAt: null,
      alertedAt: null,
      createdAt: { gte: oldest, lte: newest },
      user: { trackingOptOut: false, leftAt: null },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    include: { user: { select: { discordId: true } } },
  });
  return watches.map(({ userId, channelId, messageId, user }) => ({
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

/** True for exactly one caller, and only while the newcomer is still waiting. */
export async function claimAlert(userId: string): Promise<boolean> {
  const claimed = await db.newcomerWatch.updateMany({
    where: { userId, alertedAt: null, repliedAt: null },
    data: { alertedAt: new Date() },
  });
  return claimed.count === 1;
}
