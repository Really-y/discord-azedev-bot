import { db } from "./database";
import { awardPoints } from "./points";
import { awardCoffeeRouletteXp } from "./gamification";
import { logger } from "../utils/logger";
import {
  COFFEE_ROULETTE_POINTS,
  ROULETTE_ACTIVE_WINDOW_DAYS,
  ROULETTE_CONFIRM_WINDOW_DAYS,
  ROULETTE_REPEAT_PAIR_WEEKS,
} from "../utils/constants";
import { daysAgo } from "../utils/time";

export const ROULETTE_CONFIRM_BUTTON_ID = "roulette_confirm";
export const ROULETTE_OPTOUT_BUTTON_ID = "roulette_optout";

function fisherYatesShuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function getIsoWeek(date: Date): string {
  const target = new Date(date.valueOf());
  const dayNumber = (date.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNumber + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = target.getTime() - firstThursday.getTime();
  const weekNum =
    1 + Math.round((diff / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Groups people into pairs, preferring partners they haven't met recently.
 * An odd person out joins the last pair as a trio — nobody is publicly left "solo".
 * Pure function so it can be unit-tested.
 */
export function buildGroups(
  ids: string[],
  recentPairs: Set<string>,
  shuffle: (arr: string[]) => string[] = fisherYatesShuffle,
): string[][] {
  if (ids.length < 2) return [];
  const pool = shuffle(ids);
  const used = new Set<string>();
  const groups: string[][] = [];

  for (const a of pool) {
    if (used.has(a)) continue;
    const candidates = pool.filter((b) => b !== a && !used.has(b));
    if (candidates.length === 0) {
      // Odd one out → join the last group as a trio.
      if (groups.length > 0) groups[groups.length - 1].push(a);
      used.add(a);
      continue;
    }
    const fresh = candidates.find((b) => !recentPairs.has(pairKey(a, b)));
    const b = fresh ?? candidates[0];
    groups.push([a, b]);
    used.add(a);
    used.add(b);
  }
  return groups;
}

/** Every unordered pair inside a group (a trio produces three pairs). */
export function pairsOfGroup(group: string[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) out.push([group[i], group[j]]);
  }
  return out;
}

/**
 * Creates this week's groups from recently active, opted-in members.
 * Returns groups as Discord IDs.
 */
export async function generatePairs(
  week: string,
  options: { memberIds?: Set<string> } = {},
): Promise<string[][]> {
  const activeUsers = await db.user.findMany({
    where: {
      lastActive: { gte: daysAgo(ROULETTE_ACTIVE_WINDOW_DAYS) },
      rouletteOptOut: false,
    },
    select: { id: true, discordId: true },
  });

  const eligible = options.memberIds
    ? activeUsers.filter((u) => options.memberIds?.has(u.discordId))
    : activeUsers;

  if (eligible.length < 2) {
    logger.info(`Roulette: not enough eligible users (${eligible.length})`);
    return [];
  }

  const recent = await db.coffeePair.findMany({
    where: { pairedAt: { gte: daysAgo(ROULETTE_REPEAT_PAIR_WEEKS * 7) } },
    select: { user1Id: true, user2Id: true },
  });
  const recentPairs = new Set(recent.map((p) => pairKey(p.user1Id, p.user2Id)));

  const groupsByDbId = buildGroups(
    eligible.map((u) => u.id),
    recentPairs,
  );

  await db.$transaction(
    groupsByDbId.flatMap((g) =>
      pairsOfGroup(g).map(([user1Id, user2Id]) =>
        db.coffeePair.create({ data: { user1Id, user2Id, week } }),
      ),
    ),
  );

  const discordIdOf = new Map(eligible.map((u) => [u.id, u.discordId]));
  const groups = groupsByDbId.map((g) => g.map((id) => discordIdOf.get(id) as string));
  logger.info(`Roulette: created ${groups.length} groups for week ${week}`);
  return groups;
}

export type ConfirmResult =
  | { status: "confirmed"; partnerIds: string[]; rewarded: string[] }
  | { status: "already"; partnerIds: string[] }
  | { status: "none" };

/**
 * Marks the user's current group as having met, and rewards each member once.
 * Rewarding the *meeting* (not merely being drawn) reinforces the behaviour we actually want.
 */
export async function confirmMeeting(discordId: string): Promise<ConfirmResult> {
  const user = await db.user.findUnique({ where: { discordId } });
  if (!user) return { status: "none" };

  const myPairs = await db.coffeePair.findMany({
    where: {
      pairedAt: { gte: daysAgo(ROULETTE_CONFIRM_WINDOW_DAYS) },
      OR: [{ user1Id: user.id }, { user2Id: user.id }],
    },
    orderBy: { pairedAt: "desc" },
  });
  if (myPairs.length === 0) return { status: "none" };

  const week = myPairs[0].week;
  const weekPairs = myPairs.filter((p) => p.week === week);
  const groupDbIds = new Set<string>();
  for (const p of weekPairs) {
    groupDbIds.add(p.user1Id);
    groupDbIds.add(p.user2Id);
  }

  const members = await db.user.findMany({
    where: { id: { in: [...groupDbIds] } },
    select: { id: true, discordId: true, username: true },
  });
  const partnerIds = members.filter((m) => m.id !== user.id).map((m) => m.discordId);

  if (weekPairs.every((p) => p.completedAt !== null)) {
    return { status: "already", partnerIds };
  }

  // Complete every pair inside the group (covers trios).
  await db.coffeePair.updateMany({
    where: {
      week,
      completedAt: null,
      user1Id: { in: [...groupDbIds] },
      user2Id: { in: [...groupDbIds] },
    },
    data: { completedAt: new Date() },
  });

  const description = `Coffee Roulette görüşü (${week})`;
  const rewarded: string[] = [];
  for (const m of members) {
    const alreadyPaid = await db.transaction.findFirst({
      where: { userId: m.id, type: "COFFEE", description },
    });
    if (alreadyPaid) continue;
    await awardPoints(m.discordId, COFFEE_ROULETTE_POINTS, description, {
      type: "COFFEE",
      actorId: discordId,
    });
    await awardCoffeeRouletteXp(m.discordId, m.username);
    rewarded.push(m.discordId);
  }

  return { status: "confirmed", partnerIds, rewarded };
}
