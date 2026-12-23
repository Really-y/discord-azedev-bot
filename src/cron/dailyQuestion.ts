import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { catchUpDailyQuestion } from "../services/dailyQuestion.js";

/**
 * Posts at the hour from `/ayar daily-hour`. The later runs do nothing on a
 * normal day; they retry when Discord was unreachable or the channel was
 * configured later in the day.
 */
export function startDailyQuestion(client: Client): void {
  scheduleJob("dailyQuestion", "0 8-21 * * *", () =>
    catchUpDailyQuestion(client),
  );
}
