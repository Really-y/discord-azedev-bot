import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { sendReminders } from "../services/reengagement.js";
import { logger } from "../utils/logger.js";

export function startInactivityReminder(client: Client): void {
  scheduleJob("inactivityReminder", "0 18 * * *", async () => {
    const sent = await sendReminders(client);
    logger.info(`inactivityReminder: ${sent} reminder(s) sent`);
  });
}
