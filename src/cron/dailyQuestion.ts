import cron from "node-cron";
import type { Client } from "discord.js";
import { createAndPostDailyQuestion } from "../services/dailyQuestion";
import { logger } from "../utils/logger";
import { TIMEZONE } from "../utils/constants";

let running = false;

export function startDailyQuestion(client: Client): void {
  cron.schedule(
    "0 10 * * *",
    async () => {
      if (running) {
        logger.warn("dailyQuestion: previous run still active, skipping");
        return;
      }
      running = true;
      try {
        const result = await createAndPostDailyQuestion(client);
        if (result.status === "exists") {
          logger.info("dailyQuestion: question already exists for today");
        }
      } catch (error) {
        logger.error("dailyQuestion failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        running = false;
      }
    },
    { timezone: TIMEZONE },
  );
  logger.info("dailyQuestion cron scheduled (0 10 * * *)");
}
