import type { Client } from "discord.js";
import { onceAWeek } from "./onceAWeek.js";
import { scheduleJob } from "./schedule.js";
import { nudgePairs, runCoffeeRound } from "../services/roulette.js";

/**
 * The later hourly runs do nothing unless an earlier one was missed or
 * interrupted: whoever joins after the draw waits for next Friday.
 */
export function runCoffeeRoulette(client: Client): Promise<void> {
  return onceAWeek("coffeeRoulette", () => runCoffeeRound(client));
}

export function runCoffeeNudge(client: Client): Promise<void> {
  return onceAWeek("coffeeNudge", async () => {
    await nudgePairs(client);
    return true;
  });
}

export function startCoffeeRoulette(client: Client): void {
  scheduleJob("coffeeRoulette", "0 12-20 * * 5", () =>
    runCoffeeRoulette(client),
  );
  scheduleJob("coffeeNudge", "0 18-21 * * 0", () => runCoffeeNudge(client));
}
