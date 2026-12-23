import type { Client } from "discord.js";
import { scheduleJob } from "./schedule.js";
import { askAboutWaitingQuestions } from "../services/helpers.js";

export function startHelpers(client: Client): void {
  scheduleJob("helpers", "*/10 * * * *", () =>
    askAboutWaitingQuestions(client),
  );
}
