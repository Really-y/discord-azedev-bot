export const PREFIX = "!";

function intFromEnv(name: string, fallback: number): number {
  const parsed = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

// ── AzC Points ───────────────────────────────
export const THANKS_POINTS = intFromEnv("THANKS_POINTS", 10);
export const DAILY_PARTICIPATION_POINTS = intFromEnv("DAILY_PARTICIPATION_POINTS", 5);
export const COFFEE_ROULETTE_POINTS = intFromEnv("COFFEE_ROULETTE_POINTS", 15);

// ── Thanks limits (persisted, survive restarts) ──
/** The same person can thank the same person once per this window. */
export const THANKS_PAIR_COOLDOWN_MS = 12 * 60 * 60 * 1000;
/** How many thanks one person can give per rolling 24h. Keeps thanks meaningful. */
export const THANKS_DAILY_LIMIT = 5;
export const THANKS_REASON_MAX_LENGTH = 200;

// ── XP ───────────────────────────────────────
export const XP_MESSAGE_COOLDOWN_MS = 60 * 1000;

/**
 * XP values are sized so that the first level-up happens on day one
 * (≈20 messages), "Aktiv Üzv" takes a few weeks of real participation,
 * and helping others (thanks, daily answers, meetups) is worth far more
 * than chatting volume.
 */
export const XP_VALUES = {
  message: 5,
  thanksReceived: 25,
  dailyParticipation: 20,
  coffeeRoulette: 50,
} as const;

export const ROLE_THRESHOLDS = {
  activ: 5,
  veteran: 10,
  elit: 20,
} as const;

export const ROLE_DEFAULT_NAMES = {
  activ: "Aktiv Üzv",
  veteran: "Veteran",
  elit: "Elit",
} as const;

// ── Daily question ───────────────────────────
/** Answers shorter than this don't earn rewards (prevents "+1"/"ok" farming). */
export const DAILY_ANSWER_MIN_LENGTH = 15;
export const DAILY_QUESTION_HOUR_LABEL = "10:00";

export const TIMEZONE = process.env.TIMEZONE ?? "Asia/Baku";

export const LEADERBOARD_PAGE_SIZE = 10;
export const LEADERBOARD_WEEKLY_DAYS = 7;

// ── Coffee Roulette ──────────────────────────
export const ROULETTE_ACTIVE_WINDOW_DAYS = 14;
/** Don't pair the same two people again within this many weeks. */
export const ROULETTE_REPEAT_PAIR_WEEKS = 6;
/** Pairs can confirm their meeting until this many days after pairing. */
export const ROULETTE_CONFIRM_WINDOW_DAYS = 10;

// ── Inactivity reminders ─────────────────────
export const INACTIVITY_THRESHOLD_DAYS = 7;
/** After this long, a DM is more intrusive than helpful — we stop. */
export const INACTIVITY_GIVE_UP_DAYS = 45;

export const BOT_STATUS_TEXT = "Azedev icması";

export const FALLBACK_DAILY_QUESTIONS = [
  "Developer üçün hansı daha vacibdir — dərin texniki bilik, yoxsa yaxşı ünsiyyət? Öz təcrübəndən bir nümunə ilə izah et.",
  "Startap üçün ən böyük təhlükə hansıdır: məhsulun bazara uyğun olmaması, yoxsa komandadakı uyğunsuzluq?",
  "Kod yazarkən sürət ilə keyfiyyət arasında balansı necə qurursan? Son dəfə hansında güzəştə getdin?",
  "Open source layihələrə töhfə vermək karyerada real fayda verir, yoxsa sadəcə hobbidir?",
  "Yeni texnologiya öyrənərkən sənin üçün ən çətin mərhələ hansıdır və onu necə keçirsən?",
  "Son vaxtlar işində səni ən çox vaxt itirməyə məcbur edən şey nədir? Onu necə aradan qaldırmaq olar?",
  "Bir junior developer-ə yalnız bir məsləhət verə bilsəydin, nə deyərdin?",
];

export const USER_FACING_ERRORS = {
  generic: "Nəsə alınmadı — bu sənin günahın deyil. Bir az sonra yenidən yoxla.",
  selfThanks: "Özünə təşəkkür edə bilməzsən 🙂 Sənə kömək edən birini seç.",
  botThanks: "Botlara xal vermək olmur. Sənə kömək edən bir insanı qeyd et.",
  noMention:
    "Kimə təşəkkür etdiyini göstər: `!thanks @istifadəçi` yaz və ya həmin mesaja cavab (reply) olaraq `!thanks` yaz.",
  noPermission: "Bu əmr yalnız adminlər üçündür.",
  noQuestionToday: `Bugünkü sual hələ paylaşılmayıb. Sual hər gün saat ${DAILY_QUESTION_HOUR_LABEL}-da gəlir.`,
  serverOnly: "Bu əmr yalnız serverdə işləyir.",
} as const;
