/**
 * Work that must not be cut off by a restart. A post interrupted between
 * "sent to Discord" and "noted in the database" would be sent again.
 */
const running = new Set<Promise<unknown>>();
let stopping = false;

/** Runs `work` unless the bot is stopping. */
export async function untilDone(work: () => Promise<unknown>): Promise<void> {
  if (stopping) return;
  const promise = work();
  running.add(promise);
  try {
    await promise;
  } finally {
    running.delete(promise);
  }
}

/** Starts nothing new and waits for what is running, up to `limitMs`. */
export async function finishWork(limitMs: number): Promise<void> {
  stopping = true;
  const timeout = new Promise((resolve) => setTimeout(resolve, limitMs));
  await Promise.race([Promise.allSettled(running), timeout]);
}
