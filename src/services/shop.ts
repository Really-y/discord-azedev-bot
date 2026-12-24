import type { Guild, GuildMember } from "discord.js";
import type { User } from "@prisma/client";
import { db } from "./database.js";
import { REFUND_PREFIX } from "./leaderboard.js";
import { awardPoints, deductPoints, getBalance } from "./points.js";
import { roleProblem } from "./setup.js";
import type { RoleProblem } from "./setup.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";
import { foldCase } from "../utils/text.js";
import { errorText } from "../utils/errorText.js";

/** Five rows of five buttons would fit; a shorter list is easier to choose from. */
export const MAX_SHOP_ROLES = 20;

export interface ShopEntry {
  key: string;
  name: string;
  price: number;
  roleId: string;
}

export type Blocker =
  "opted_out" | "already_owned" | "role_unavailable" | "too_poor";

export type PurchaseStatus =
  | "ok"
  | "not_found"
  | "failed"
  /** This confirmation was already used; nothing happened. */
  | "duplicate"
  | Blocker;

export type ShopMember = Pick<User, "azcPoints" | "trackingOptOut">;

export async function listShop(): Promise<ShopEntry[]> {
  const items = await db.shopItem.findMany({
    where: { active: true },
    orderBy: [{ price: "asc" }, { createdAt: "asc" }],
  });
  return items.flatMap(({ id, name, price, roleId }) =>
    roleId ? [{ key: id, name, price, roleId }] : [],
  );
}

export async function findEntry(key: string): Promise<ShopEntry | null> {
  return (await listShop()).find((entry) => entry.key === key) ?? null;
}

export async function getShopMember(discordId: string): Promise<ShopMember> {
  const user = await db.user.findUnique({ where: { discordId } });
  return user ?? { azcPoints: 0, trackingOptOut: false };
}

/** The first reason this member cannot buy the entry, or null. */
export function purchaseBlocker(
  guild: Guild,
  member: GuildMember,
  user: ShopMember,
  entry: ShopEntry,
): Blocker | null {
  if (user.trackingOptOut) return "opted_out";
  if (member.roles.cache.has(entry.roleId)) return "already_owned";
  const role = guild.roles.cache.get(entry.roleId);
  if (!role || roleProblem(guild, role)) return "role_unavailable";
  return user.azcPoints < entry.price ? "too_poor" : null;
}

async function grant(member: GuildMember, roleId: string): Promise<boolean> {
  try {
    await member.roles.add(roleId, "Azedev OS shop");
    return true;
  } catch (error) {
    logger.error(`Could not grant shop role ${roleId}`, {
      error: errorText(error),
    });
    return false;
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
    const current = await member.fetch(true);
    const blocker = purchaseBlocker(guild, current, user, entry);
    if (blocker) return blocker;

    const { name, price, roleId } = entry;
    if (!(await deductPoints(member.id, price, `Shop: ${name}`))) {
      return "too_poor";
    }
    if (!(await grant(member, roleId))) {
      await awardPoints(member.id, price, `${REFUND_PREFIX}${name}`);
      return "failed";
    }
    await db.purchase.create({
      data: {
        id: confirmationId,
        userId: user.id,
        itemKey: entry.key,
        price,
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

/** Stops selling an item. */
export async function removeShopRole(
  idOrName: string,
): Promise<{ removed: string } | { problem: "not_found" | "same_name" }> {
  const items = await listShop();
  // Whoever types the name without choosing from the list sends the name.
  const wanted = foldCase(idOrName.trim());
  const typed = items.filter(({ name }) => foldCase(name) === wanted);
  const item =
    items.find(({ key }) => key === idOrName) ??
    (typed.length === 1 ? typed[0] : null);
  if (!item) {
    return { problem: typed.length > 1 ? "same_name" : "not_found" };
  }
  const { count } = await db.shopItem.updateMany({
    where: { id: item.key, active: true },
    data: { active: false },
  });
  return count === 1 ? { removed: item.name } : { problem: "not_found" };
}
