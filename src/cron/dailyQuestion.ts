import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { catchUpDailyQuestion } from "../services/dailyQuestion.js";

/**
 * Posts at 10:00. The later hourly runs do nothing on a normal day; they retry
 * when Discord was unreachable or the channel was configured after 10:00.
 */
export function startDailyQuestion(client: Client): void {
  scheduleJob("dailyQuestion", "0 10-19 * * *", () =>
    catchUpDailyQuestion(client),
  );
}
