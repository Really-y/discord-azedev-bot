export const PREFIX = "!";

export const THANKS_POINTS = parseInt(process.env.THANKS_POINTS ?? "10", 10);
export const DAILY_PARTICIPATION_POINTS = parseInt(
  process.env.DAILY_PARTICIPATION_POINTS ?? "5",
  10);
export const COFFEE_ROULETTE_POINTS = parseInt(
  process.env.COFFEE_ROULETTE_POINTS ?? "15",
  10,
);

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

/** Paid out when a streak reaches the given day. */
export const STREAK_MILESTONE_POINTS: Readonly<Record<number, number>> = {
  3: 5,
  7: 15,
  14: 30,
  30: 75,
  60: 150,
  100: 300,
  200: 600,
  365: 1500,
};

/** Members count as newcomers for this long after joining. */
export const NEWCOMER_DAYS = 14;

export const ROLE_THRESHOLDS = {
  activ: 5,
  veteran: 10,
  elit: 20,
} as const;

export const TIMEZONE = process.env.TIMEZONE ?? "Asia/Baku";

export const LEADERBOARD_PAGE_SIZE = 10;

export const ROULETTE_ACTIVE_WINDOW_DAYS = 14;
export const INACTIVITY_THRESHOLD_DAYS = 7;

export const BOT_STATUS_TEXT = "Azedev Community";
