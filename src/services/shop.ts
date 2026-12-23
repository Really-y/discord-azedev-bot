import type { Guild, GuildMember } from "discord.js";
import type { User } from "@prisma/client";
import { db } from "./database.js";
import { REFUND_PREFIX } from "./leaderboard.js";
import { awardPoints, deductPoints, getBalance } from "./points.js";
import { withMemberLock } from "./progress.js";
import { roleProblem } from "./setup.js";
import type { RoleProblem } from "./setup.js";
import { MAX_FREEZES } from "../domain/streak.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";

export const FREEZE_KEY = "streak_freeze";
export const FREEZE_PRICE = 60;
/** Four rows of five buttons, next to the row for the freeze. */
export const MAX_SHOP_ROLES = 20;

export type ShopEntry =
  | { kind: "freeze"; key: typeof FREEZE_KEY; price: number }
  | { kind: "role"; key: string; name: string; price: number; roleId: string };

const FREEZE: ShopEntry = {
  kind: "freeze",
  key: FREEZE_KEY,
  price: FREEZE_PRICE,
};

export type Blocker =
  | "opted_out"
  | "already_owned"
  | "max_freezes"
  | "role_unavailable"
  | "too_poor";

export type PurchaseStatus =
  | "ok"
  | "not_found"
  | "failed"
  /** This confirmation was already used; nothing happened. */
  | "duplicate"
  | Blocker;

export type ShopMember = Pick<
  User,
  "azcPoints" | "streakFreezes" | "trackingOptOut"
>;

export async function listShop(): Promise<ShopEntry[]> {
  const items = await db.shopItem.findMany({
    where: { active: true },
    orderBy: [{ price: "asc" }, { createdAt: "asc" }],
  });
  const roles = items.flatMap(({ id, name, price, roleId }): ShopEntry[] =>
    roleId ? [{ kind: "role", key: id, name, price, roleId }] : [],
  );
  return [FREEZE, ...roles];
}

export async function findEntry(key: string): Promise<ShopEntry | null> {
  return (await listShop()).find((entry) => entry.key === key) ?? null;
}

export async function getShopMember(discordId: string): Promise<ShopMember> {
  const user = await db.user.findUnique({ where: { discordId } });
  return user ?? { azcPoints: 0, streakFreezes: 1, trackingOptOut: false };
}

/** The first reason this member cannot buy the entry, or null. */
export function purchaseBlocker(
  guild: Guild,
  member: GuildMember,
  user: ShopMember,
  entry: ShopEntry,
): Blocker | null {
  if (user.trackingOptOut) return "opted_out";
  if (entry.kind === "freeze") {
    if (user.streakFreezes >= MAX_FREEZES) return "max_freezes";
  } else {
    if (member.roles.cache.has(entry.roleId)) return "already_owned";
    const role = guild.roles.cache.get(entry.roleId);
    if (!role || roleProblem(guild, role)) return "role_unavailable";
  }
  return user.azcPoints < entry.price ? "too_poor" : null;
}

async function grant(
  member: GuildMember,
  entry: ShopEntry,
): Promise<"ok" | "max_freezes" | "failed"> {
  if (entry.kind === "freeze") {
    // `track` rewrites the freeze count from an earlier read, so wait for it.
    const { count } = await withMemberLock(member.id, () =>
      db.user.updateMany({
        where: { discordId: member.id, streakFreezes: { lt: MAX_FREEZES } },
        data: { streakFreezes: { increment: 1 } },
      }),
    );
    return count === 1 ? "ok" : "max_freezes";
  }
  try {
    await member.roles.add(entry.roleId, "Azedev OS shop");
    return "ok";
  } catch (error) {
    logger.error(`Could not grant shop role ${entry.roleId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}

/**
 * Buys one entry. `confirmationId` identifies the confirmation screen and
 * becomes the purchase ID, so pressing "buy" twice on it charges once.
 */
export function purchase(input: {
  guild: Guild;
  member: GuildMember;
  key: string;
  confirmationId: string;
}): Promise<{ status: PurchaseStatus; balance: number }> {
  const { guild, member, key, confirmationId } = input;
  return withLock(`shop:${member.id}`, async () => {
    const status = await buy();
    return { status, balance: await getBalance(member.id) };
  });

  async function buy(): Promise<PurchaseStatus> {
    const used = await db.purchase.findUnique({
      where: { id: confirmationId },
    });
    if (used) return "duplicate";
    const [entry, user] = await Promise.all([
      findEntry(key),
      db.user.findUnique({ where: { discordId: member.id } }),
    ]);
    if (!entry) return "not_found";
    if (!user) return "too_poor";
    // The cached roles lack one bought a moment ago until Discord reports it.
    const current = entry.kind === "role" ? await member.fetch(true) : member;
    const blocker = purchaseBlocker(guild, current, user, entry);
    if (blocker) return blocker;

    const label = entry.kind === "freeze" ? entry.key : entry.name;
    if (!(await deductPoints(member.id, entry.price, `Shop: ${label}`))) {
      return "too_poor";
    }
    const granted = await grant(member, entry);
    if (granted !== "ok") {
      await awardPoints(member.id, entry.price, `${REFUND_PREFIX}${label}`);
      return granted;
    }
    await db.purchase.create({
      data: {
        id: confirmationId,
        userId: user.id,
        itemKey: entry.key,
        price: entry.price,
      },
    });
    return "ok";
  }
}

export type AddItemProblem = RoleProblem | "name" | "full" | "duplicate";

export async function addShopRole(input: {
  guild: Guild;
  name: string;
  price: number;
  roleId: string;
}): Promise<AddItemProblem | null> {
  const name = input.name.trim();
  if (!name) return "name";
  const role = input.guild.roles.cache.get(input.roleId);
  const problem = role ? roleProblem(input.guild, role) : "managed";
  if (problem) return problem;

  return withLock("shop:items", async () => {
    const active = await db.shopItem.findMany({ where: { active: true } });
    if (active.some((item) => item.roleId === input.roleId)) return "duplicate";
    if (active.length >= MAX_SHOP_ROLES) return "full";
    await db.shopItem.create({
      data: { name, price: input.price, roleId: input.roleId },
    });
    return null;
  });
}

/** Stops selling an item. Returns its name, or null when it is not on sale. */
export async function removeShopRole(id: string): Promise<string | null> {
  const item = await db.shopItem.findUnique({ where: { id } });
  const { count } = await db.shopItem.updateMany({
    where: { id, active: true },
    data: { active: false },
  });
  return item && count === 1 ? item.name : null;
}
