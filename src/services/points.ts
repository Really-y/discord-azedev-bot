import { db } from "./database.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";

/** Creates the row if needed. Never writes a name onto a member who opted out. */
export async function ensureUser(
  discordId: string,
  username: string,
): Promise<void> {
  await db.user.upsert({
    where: { discordId },
    update: {},
    create: { discordId, username },
  });
  await db.user.updateMany({
    where: { discordId, trackingOptOut: false, username: { not: username } },
    data: { username },
  });
}

export async function awardPoints(
  discordId: string,
  amount: number,
  description: string,
): Promise<void> {
  const user = await db.user.findUnique({ where: { discordId } });
  if (!user) {
    logger.warn(`awardPoints: user ${discordId} not found`);
    return;
  }

  await db.$transaction([
    db.user.update({
      where: { discordId },
      data: { azcPoints: { increment: amount } },
    }),
    db.transaction.create({
      data: {
        userId: user.id,
        amount,
        type: "EARN",
        description,
        createdAt: new Date(),
      },
    }),
  ]);
}

/** Returns false, changing nothing, when the member cannot afford `amount`. */
export async function deductPoints(
  discordId: string,
  amount: number,
  description: string,
): Promise<boolean> {
  // Serialised per member so two purchases cannot both pass the balance check.
  // An interactive transaction would do it too, but on SQLite those hold the
  // single write lock while waiting on each other and time out.
  return withLock(`points:${discordId}`, async () => {
    const user = await db.user.findUnique({ where: { discordId } });
    if (!user) {
      logger.warn(`deductPoints: user ${discordId} not found`);
      return false;
    }
    if (user.azcPoints < amount) return false;

    await db.$transaction([
      db.user.update({
        where: { discordId },
        data: { azcPoints: { decrement: amount } },
      }),
      db.transaction.create({
        data: { userId: user.id, amount, type: "SPEND", description },
      }),
    ]);
    return true;
  });
}

export async function getBalance(discordId: string): Promise<number> {
  const user = await db.user.findUnique({ where: { discordId } });
  return user?.azcPoints ?? 0;
}
