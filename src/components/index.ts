import { notifyComponents } from "../commands/notify.js";
import { profileComponents } from "../commands/profile.js";
import type { ComponentHandler } from "../types/index.js";
import { coffeeComponents } from "./coffee.js";
import { dailyComponents, legacyDailyPing } from "./daily.js";
import { insightsComponents } from "./insights.js";
import { leaderboardComponents } from "./leaderboard.js";
import { liveSessionComponents } from "./liveSession.js";
import { myDataComponents } from "./mydata.js";
import { onboardingComponents } from "./onboarding.js";
import { preferencesComponents } from "./preferences.js";
import { pulseComponents } from "./pulse.js";
import { questsComponents } from "./quests.js";
import { quizComponents } from "./quiz.js";
import { shopComponents } from "./shop.js";

/**
 * Handlers for buttons, select menus and modals. A custom ID is
 * "prefix:action:arg…"; the prefix selects the handler. Unlike collectors these
 * keep working after a restart, so anything posted publicly must use them.
 */
const handlers: ComponentHandler[] = [
  dailyComponents,
  legacyDailyPing,
  coffeeComponents,
  onboardingComponents,
  preferencesComponents,
  myDataComponents,
  quizComponents,
  insightsComponents,
  pulseComponents,
  questsComponents,
  leaderboardComponents,
  profileComponents,
  shopComponents,
  notifyComponents,
  liveSessionComponents,
];

const byPrefix = new Map(handlers.map((handler) => [handler.prefix, handler]));

export function findComponentHandler(
  customId: string,
): { handler: ComponentHandler; args: string[] } | null {
  const [prefix, ...args] = customId.split(":");
  const handler = byPrefix.get(prefix);
  return handler ? { handler, args } : null;
}
