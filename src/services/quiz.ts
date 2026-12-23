import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { isOptedOut } from "./progress.js";
import { isMotivationType } from "../domain/motivation.js";
import type { MotivationType } from "../domain/motivation.js";

export async function getMotivation(
  discordId: string,
): Promise<MotivationType | null> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: { motivationType: true },
  });
  return isMotivationType(user?.motivationType) ? user.motivationType : null;
}

/** Returns false, storing nothing, for members who opted out of tracking. */
export async function saveMotivation(
  discordId: string,
  username: string,
  type: MotivationType,
): Promise<boolean> {
  if (await isOptedOut(discordId)) return false;
  await ensureUser(discordId, username);
  await db.user.update({
    where: { discordId },
    data: { motivationType: type, motivationAt: new Date() },
  });
  return true;
}

export async function deleteMotivation(discordId: string): Promise<void> {
  await db.user.updateMany({
    where: { discordId },
    data: { motivationType: null, motivationAt: null },
  });
}

/**
 * The last result each member shared. In memory is enough: the button is
 * removed after sharing, so this only has to stop a double click.
 */
const lastShared = new Map<string, string>();

export function claimShare(discordId: string, resultKey: string): boolean {
  if (lastShared.get(discordId) === resultKey) return false;
  lastShared.set(discordId, resultKey);
  return true;
}

export function releaseShare(discordId: string): void {
  lastShared.delete(discordId);
}
