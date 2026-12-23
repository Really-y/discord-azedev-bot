import { db } from "./database.js";
import { THANKS_ENTRY } from "./kudos.js";
import { forgetOldPosts } from "./memberPosts.js";
import { forgetOldWaiting } from "./waitingMessages.js";
import { dayKey, localMoment } from "../utils/time.js";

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
  await forgetOldPosts();
  await forgetOldWaiting();
  await db.$executeRaw`VACUUM`;
}
