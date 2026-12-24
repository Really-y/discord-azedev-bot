import { daysBetween, weekdayIndex } from "../utils/time.js";

/**
 * Themes per weekday, Monday first. A fixed rhythm gives members something to
 * expect, and lighter days invite people who skip the technical ones. Topics are
 * prompts for the AI, so they are in English whatever the community language is.
 */
const TOPICS_BY_WEEKDAY: readonly (readonly string[])[] = [
  [
    "teamwork: code reviews, feedback and disagreements",
    "work habits: focus, planning and saying no",
    "communication between developers, designers and business people",
    "remote work compared with working in an office",
  ],
  [
    "software craft: code quality, testing and refactoring",
    "debugging stories and what they taught you",
    "choosing technologies, and the ones you changed your mind about",
    "developer tools and workflows you would not give up",
  ],
  [
    "AI tools in everyday work: what helps and what disappoints",
    "learning a new skill next to a full-time job",
    "how AI changes what a developer needs to know",
    "learning resources, mentors and learning by building",
  ],
  [
    "startups: finding an idea worth building",
    "startups: getting the first users and talking to customers",
    "career: interviews, salary talks and changing jobs",
    "side projects: starting, finishing and dropping them",
    "building products for a small market and going global",
  ],
  [
    "light and fun: harmless tech opinions people love to argue about",
    "light and fun: funny mistakes and strange bugs",
    "light and fun: a small win from this week",
    "light and fun: 'would you rather' for tech people",
  ],
  [
    "light: hobbies and life outside the screen",
    "light: games, films, books or music recommendations",
    "light: first computer, first program, first website",
    "light: food, coffee and working places",
  ],
  [
    "community: how people here can help each other",
    "failures: something that did not work and what came of it",
    "looking back: advice to yourself a few years ago",
    "looking ahead: something you want to try next week",
  ],
];

/** Friday to Sunday. */
export function isLightDay(day: string): boolean {
  return weekdayIndex(day) >= 4;
}

export function topicForDay(day: string): string {
  const topics = TOPICS_BY_WEEKDAY[weekdayIndex(day)];
  // 2024-01-01 was a Monday, so this advances once per calendar week.
  const week = Math.floor(daysBetween("2024-01-01", day) / 7);
  return topics[((week % topics.length) + topics.length) % topics.length];
}

/**
 * Picks a question that is not in `recent` (newest first). Once every question
 * has been used, returns the one used longest ago.
 */
export function pickFallback(
  pool: readonly string[],
  recent: readonly string[],
  random: () => number = Math.random,
): string {
  const unused = pool.filter((question) => !recent.includes(question));
  if (unused.length > 0) return unused[Math.floor(random() * unused.length)];
  return pool.reduce((oldest, question) =>
    recent.indexOf(question) > recent.indexOf(oldest) ? question : oldest,
  );
}

const MAX_QUESTION_LENGTH = 400;
const NO_QUESTION =
  /^([{[<]|əlbəttə|budur|buyur|sure\b|here\b|of course|certainly)/i;

/** Tidies AI output. Returns null when it is not usable as a single question. */
export function cleanQuestion(raw: string | null): string | null {
  if (!raw) return null;
  const text = raw
    .replace(/\s+/g, " ")
    .replace(/^["'“”«»„\s]+|["'“”«»„\s]+$/g, "");
  if (text.length > MAX_QUESTION_LENGTH) return null;
  // An error, a refusal, or an answer that starts with "Sure, here is...".
  if (!text.includes("?") || NO_QUESTION.test(text)) return null;
  return text;
}
