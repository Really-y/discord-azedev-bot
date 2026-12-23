import { plainText, withoutCode } from "./messageQuality.js";

export const HELP_TOPICS = [
  "frontend",
  "backend",
  "mobile",
  "data",
  "devops",
  "ai",
  "design",
  "startup",
  "marketing",
  "career",
] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number];

export const TOPIC_EMOJI: Record<HelpTopic, string> = {
  frontend: "🖥️",
  backend: "⚙️",
  mobile: "📱",
  data: "🗄️",
  devops: "☁️",
  ai: "🤖",
  design: "🎨",
  startup: "💡",
  marketing: "📣",
  career: "💼",
};

/**
 * Words that point to a topic. `stems` also match longer words, because
 * Azerbaijani adds endings ("dizaynda"); `words` are too short for that.
 * Written like the folded text they are compared with. When a word is common
 * outside of a topic, it is left out: calling the wrong person costs more than
 * calling nobody.
 */
const SIGNS: Record<HelpTopic, { stems: string; words: string }> = {
  frontend: {
    stems:
      "front-?end|javascript|typescript|react(?! native|ion)|angular|svelte|tailwind|next\\.?js|flexbox|localstorage|redux|bootstrap|brauzer",
    words: "css|html|(?<!\\.)js|(?<!\\.)ts|vue|vite|dom|div",
  },
  backend: {
    stems:
      "back-?end|node\\.?js|express\\.?js|nestjs|django|laravel|fastapi|spring boot|graphql|golang|go(?=-d[ae]| ile )|python|discord\\.js|webhook|websocket|rabbitmq|kafka|(?:discord|telegram) bot|middleware|mi[ck]ros[ei]r?vi[cs]|design pattern|(?:sistem|system|api) (?:dizayn|design)",
    words: "api|jwt|node|express|java|php|rust|flask|(?:asp)?\\.net|c#|c\\+\\+",
  },
  mobile: {
    stems:
      "android|flutter|kotlin|react native|mobil tetbiq|telefon ucun tetbiq|mobile app|app store|google play|push notification",
    words: "ios|swift|apk",
  },
  data: {
    stems:
      "postgres|mysql|sqlite|mongo|prisma|redis|firebase|supabase|elasticsearch|database|pandas|power bi|(?<!musteri )baza(?=ya|ni|si|da|m)|баз[аеуы] данных",
    words: "sql|excel",
  },
  devops: {
    stems:
      "docker|kubernetes|nginx|linux|ubuntu|devops|deploy|деплой|задепло|hosting|terraform|github(?! profil)|vercel|hetzner|cloudflare|domen|merge conflict|ci/cd",
    words: "git|aws|azure|vps|k8s|ssl|dns",
  },
  ai: {
    stems:
      "chatgpt|openai|gemini|claude|copilot|suni intellekt|machine learning|neyron|embedding|(?<!command )prompt",
    words: "ai|ml|llm|rag|gpt|cursor",
  },
  design: {
    // Systems, databases and APIs are designed too, but not by designers.
    stems:
      "figma|photoshop|loqo|logo(?!ut)|srift|palitra|(?<!sistem |system |api |database |bazasinin )(?:dizayn|design)(?! pattern| an? (?:rest|api|database|schema|system))",
    words: "ui|ux|font|fonts",
  },
  startup: {
    stems:
      "startap|startup|investor|investisiya|biznes (?:plan|model|ideya|qur|ac)|musteri|customer|co-?founder",
    words: "mvp|pitch|voen",
  },
  marketing: {
    stems: "marketin[gq]|reklam(?!siz)|auditoriya|tiktok|satis(?:i|lar)",
    words: "seo|smm|ads",
  },
  career: {
    stems:
      "musahibe|interview|собеседован|vakansiya|karyera|career|is axtar|is tap(?!s)|maas|salary|frilans|freelanc|portfolio|rezume|резюме|linkedin|internship|staj|cv(?!s)",
    words: "junior",
  },
};

const PATTERNS = HELP_TOPICS.map((topic) => {
  const { stems, words } = SIGNS[topic];
  const pattern = `(?<![\\p{L}\\p{N}])(?:${stems}|(?:${words})(?![\\p{L}\\p{N}]))`;
  return { topic, pattern: new RegExp(pattern, "u") };
});

const FOLDED: Record<string, string> = {
  ə: "e",
  ı: "i",
  ö: "o",
  ü: "u",
  ş: "s",
  ç: "c",
  ğ: "g",
};

/** Lower case and without diacritics, since many people type "musahibe". */
function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u0307/g, "")
    .replace(/[əıöüşçğ]/g, (letter) => FOLDED[letter]);
}

/** What a question seems to be about. Empty when no known word appears. */
export function topicsOf(content: string): HelpTopic[] {
  const text = fold(plainText(withoutCode(content)));
  return PATTERNS.filter(({ pattern }) => pattern.test(text)).map(
    ({ topic }) => topic,
  );
}

/** Reads a stored list and drops topics that no longer exist. */
export function parseTopics(stored: string | null): HelpTopic[] {
  const keys = new Set(stored?.split(","));
  return HELP_TOPICS.filter((topic) => keys.has(topic));
}

export function joinTopics(topics: readonly string[]): string | null {
  return parseTopics(topics.join(",")).join(",") || null;
}

export interface Helper {
  id: string;
  topics: readonly HelpTopic[];
  askedAt: Date | null;
}

/** Two people share the question; more would each leave it to the others. */
const HELPERS_PER_QUESTION = 2;

/** Who to ask: whoever was asked longest ago, so that everyone gets a turn. */
export function chooseHelpers<T extends Helper>(
  topics: readonly HelpTopic[],
  helpers: readonly T[],
): T[] {
  return helpers
    .filter((helper) => helper.topics.some((topic) => topics.includes(topic)))
    .sort((a, b) => (a.askedAt?.getTime() ?? 0) - (b.askedAt?.getTime() ?? 0))
    .slice(0, HELPERS_PER_QUESTION);
}
