import { scheduleJob } from "./schedule.js";
import { cleanUpIfMissed } from "../services/housekeeping.js";

export function startHousekeeping(): void {
  scheduleJob("housekeeping", "20 4 * * *", cleanUpIfMissed);
}
