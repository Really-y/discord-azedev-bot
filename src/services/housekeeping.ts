import { db } from "./database.js";
import { THANKS_ENTRY } from "./kudos.js";
import { forgetGoneMembers } from "./memberData.js";
import { forgetOldPosts } from "./memberPosts.js";
import { forgetOldWaiting } from "./waitingMessages.js";
import { addDays, dayKey, localMoment } from "../utils/time.js";

const KEY = "LAST_RUN:housekeeping";
const KEEP_QUESTS_DAYS = 90;

/** At startup: rewriting the file stops all writes, so not a second time a day. */
export async function cleanUpIfMissed(): Promise<void> {
  const last = await db.setting.findUnique({ where: { key: KEY } });
  if (last?.value !== dayKey()) await cleanUp();
}

/**
 * Removes what may no longer be kept. Thanks carry a fingerprint of the giver
 * that is only needed on the day itself. SQLite leaves deleted rows readable in
 * the file, so rewriting it is what really erases them.
 */
export async function cleanUp(): Promise<void> {
  await db.transaction.updateMany({
    where: {
      description: { startsWith: `${THANKS_ENTRY} #` },
      createdAt: { lt: localMoment(dayKey(), "00:00") },
    },
    data: { description: THANKS_ENTRY },
  });
  await forgetGoneMembers();
  await forgetOldPosts();
  // Only today's and yesterday's quests are used, and these rows would make up
  // half of the file. What was completed is also counted per day.
  await db.userQuest.deleteMany({
    where: { day: { lt: addDays(dayKey(), -KEEP_QUESTS_DAYS) } },
  });
  await forgetOldWaiting();
  await db.$executeRaw`VACUUM`;
  const value = dayKey();
  await db.setting.upsert({
    where: { key: KEY },
    update: { value },
    create: { key: KEY, value },
  });
}
