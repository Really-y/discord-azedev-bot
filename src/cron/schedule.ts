import cron from "node-cron";
import { TIMEZONE } from "../utils/constants.js";
import { untilDone } from "../utils/inFlight.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

/**
 * Schedules a job in the community timezone. A run that throws is logged, and a
 * tick that arrives while the previous run is active is skipped.
 */
export function scheduleJob(
  name: string,
  expression: string,
  run: () => Promise<void>,
): void {
  let running = false;
  cron.schedule(
    expression,
    async () => {
      if (running) {
        logger.warn(`${name}: previous run still active, skipping`);
        return;
      }
      running = true;
      try {
        await untilDone(run);
      } catch (error) {
        logger.error(`${name} failed`, {
          error: errorText(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
      } finally {
        running = false;
      }
    },
    { timezone: TIMEZONE },
  );
  logger.info(`${name} scheduled (${expression})`);
}
