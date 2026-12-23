import { db } from "./database.js";
import { THANKS_ENTRY } from "./kudos.js";
import { forgetOldPosts } from "./memberPosts.js";
import { forgetOldWaiting } from "./waitingMessages.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes what may no longer be kept. Thanks carry a fingerprint of the giver
 * that is only needed on the day itself. SQLite leaves deleted rows readable in
 * the file, so rewriting it is what really erases them.
 */
export async function cleanUp(): Promise<void> {
  await db.transaction.updateMany({
    where: {
      description: { startsWith: `${THANKS_ENTRY} #` },
      createdAt: { lt: new Date(Date.now() - DAY_MS) },
    },
    data: { description: THANKS_ENTRY },
  });
  await forgetOldPosts();
  await forgetOldWaiting();
  await db.$executeRaw`VACUUM`;
}
