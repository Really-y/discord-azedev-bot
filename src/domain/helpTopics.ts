import { plainText } from "./messageQuality.js";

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
 * Written without diacritics, like the text they are compared with.
 */
const SIGNS: Record<HelpTopic, { stems: string[]; words: string[] }> = {
  frontend: {
    stems: [
      "front-?end",
      "javascript",
      "typescript",
      "react(?! native)",
    ].concat(["angular", "svelte", "tailwind", "next\\.?js", "brauzer"]),
    words: ["css", "html", "js", "ts", "vue", "vite", "dom"],
  },
  backend: {
    stems: ["back-?end", "node\\.?js", "django", "laravel", "fastapi"].concat([
      "graphql",
      "golang",
      "python",
      "expressjs",
      "nestjs",
    ]),
    words: ["api", "node", "java", "php", "rust", "flask", "asp\\.net", "c#"],
  },
  mobile: {
    stems: ["android", "flutter", "kotlin", "react native", "mobil"],
    words: ["ios", "swift"],
  },
  data: {
    stems: [
      "postgres",
      "mysql",
      "sqlite",
      "mongo",
      "prisma",
      "database",
    ].concat(["redis", "melumat baza", "verilenler baza", "pandas"]),
    words: ["sql"],
  },
  devops: {
    stems: [
      "docker",
      "kubernetes",
      "nginx",
      "linux",
      "devops",
      "deploy",
    ].concat(["hosting", "terraform", "github", "ci/cd"]),
    words: ["git", "aws", "azure", "vps", "k8s"],
  },
  ai: {
    stems: ["chatgpt", "openai", "gemini", "claude", "suni intellekt"].concat([
      "machine learning",
      "neyron",
      "prompt",
    ]),
    words: ["ai", "ml", "llm", "rag", "gpt"],
  },
  design: {
    // "Sistem dizaynı" is about servers.
    stems: ["figma", "photoshop", "(?<!sistem |system )(?:dizayn|design)"],
    words: ["ui", "ux", "logo"],
  },
  startup: {
    stems: ["startap", "startup", "investor", "investisiya", "biznes"].concat([
      "musteri",
      "customer",
    ]),
    words: ["mvp", "pitch"],
  },
  marketing: {
    stems: ["marketin[gq]", "reklam", "auditoriya", "satis"],
    words: ["seo", "smm", "ads"],
  },
  career: {
    stems: ["musahibe", "interview", "vakansiya", "karyera", "career"]
      .concat([
        "is axtar",
        "is tap(?!s)",
        "maas",
        "salary",
        "frilans",
        "freelanc",
      ])
      .concat(["portfolio", "rezume", "internship"]),
    words: ["cv", "staj"],
  },
};

const PATTERNS = HELP_TOPICS.map((topic) => {
  const { stems, words } = SIGNS[topic];
  const pattern = `(?<![a-z0-9])(?:${stems.join("|")}|(?:${words.join("|")})(?![a-z0-9]))`;
  return { topic, pattern: new RegExp(pattern) };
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
  const text = fold(plainText(content));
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
