import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { isOptedOut } from "./progress.js";
import { isMotivationType } from "../domain/motivation.js";
import type { MotivationType } from "../domain/motivation.js";
import { dayKey } from "../utils/time.js";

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
    data: { motivationType: type },
  });
  return true;
}

export async function deleteMotivation(discordId: string): Promise<void> {
  await db.user.updateMany({
    where: { discordId },
    data: { motivationType: null },
  });
}

/** The day each member last shared a result: once a day is enough. */
const lastShared = new Map<string, string>();

export function claimShare(discordId: string): boolean {
  const today = dayKey();
  if (lastShared.get(discordId) === today) return false;
  lastShared.set(discordId, today);
  return true;
}

export function releaseShare(discordId: string): void {
  lastShared.delete(discordId);
}
