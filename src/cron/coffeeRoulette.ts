import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { nudgePairs, runCoffeeRound } from "../services/roulette.js";

/**
 * Pairs are announced on Friday at 12:00. The later hourly runs do nothing
 * unless an earlier one was missed or interrupted.
 */
export function startCoffeeRoulette(client: Client): void {
  scheduleJob("coffeeRoulette", "0 12-20 * * 5", () => runCoffeeRound(client));
  scheduleJob("coffeeNudge", "0 18 * * 0", () => nudgePairs(client));
}
