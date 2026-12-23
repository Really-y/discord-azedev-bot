import type { Client } from "discord.js";
import { startCoffeeRoulette } from "./coffeeRoulette.js";
import { startCommunityGoal } from "./communityGoal.js";
import { startDailyQuestion } from "./dailyQuestion.js";
import { startHealthReport } from "./healthReport.js";
import { startHelpers } from "./helpers.js";
import { startHousekeeping } from "./housekeeping.js";
import { startInactivityReminder } from "./inactivityReminder.js";
import { startNewcomerAlerts } from "./newcomerAlerts.js";
import { startPulse } from "./pulse.js";
import { startVoiceActivity } from "./voiceActivity.js";
import { startWeeklyRecap } from "./weeklyRecap.js";

export function startAllCronJobs(client: Client): void {
  startDailyQuestion(client);
  startCoffeeRoulette(client);
  startNewcomerAlerts(client);
  startHelpers(client);
  startInactivityReminder(client);
  startVoiceActivity(client);
  startCommunityGoal(client);
  startPulse(client);
  startWeeklyRecap(client);
  startHealthReport(client);
  startHousekeeping();
}
