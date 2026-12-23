export const PREFIX = "!";

/** A whole number from the environment; anything else means the default. */
function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name] || fallback);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export const THANKS_POINTS = envNumber("THANKS_POINTS", 10);
export const DAILY_PARTICIPATION_POINTS = envNumber(
  "DAILY_PARTICIPATION_POINTS",
  5,
);
export const COFFEE_ROULETTE_POINTS = envNumber("COFFEE_ROULETTE_POINTS", 15);

export const XP_MESSAGE_COOLDOWN_MS = 60 * 1000;

export const XP_VALUES = {
  message: 5,
  thanksGiven: 5,
  thanksReceived: 20,
  dailyParticipation: 25,
  coffeeRoulette: 50,
  newcomerReply: 15,
  voiceTick: 3,
} as const;

/**
 * Message and voice XP stop here each day. Past this point more grinding earns
 * nothing, so the bot never rewards staying online for its own sake.
 */
export const DAILY_PASSIVE_XP_CAP = 150;

export const VOICE_TICK_MINUTES = 5;

/** Paid out when a streak reaches the given number of weeks. */
export const STREAK_MILESTONE_POINTS: Readonly<Record<number, number>> = {
  2: 10,
  4: 30,
  8: 60,
  12: 100,
  26: 250,
  52: 600,
};

/** Members count as newcomers for this long after joining. */
export const NEWCOMER_DAYS = 14;

export const ROLE_THRESHOLDS = {
  activ: 5,
  veteran: 10,
  elit: 20,
} as const;

export const TIMEZONE = process.env.TIMEZONE || "Asia/Baku";

export const LEADERBOARD_PAGE_SIZE = 10;

export const ROULETTE_ACTIVE_WINDOW_DAYS = 14;
export const INACTIVITY_THRESHOLD_DAYS = 7;

export const BOT_STATUS_TEXT = "Azedev Community";

/** What both members get once they confirm that they met. */
export const COFFEE_REWARD = {
  points: COFFEE_ROULETTE_POINTS,
  xp: XP_VALUES.coffeeRoulette,
};

/** What an answer to the daily question brings, in writing or by button. */
export const DAILY_ANSWER_REWARD = {
  xp: XP_VALUES.dailyParticipation,
  points: {
    amount: DAILY_PARTICIPATION_POINTS,
    reason: "Daily question answer",
  },
};
