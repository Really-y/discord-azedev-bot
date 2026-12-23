import { scheduleJob } from "./schedule.js";
import { cleanUp } from "../services/housekeeping.js";

export function startHousekeeping(): void {
  scheduleJob("housekeeping", "20 4 * * *", cleanUp);
}
