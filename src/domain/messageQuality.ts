const MIN_LETTERS = 4;

/** Message text without mentions, custom emoji, links and code fences. */
export function plainText(content: string): string {
  return content
    .replace(/<a?:\w+:\d+>/g, " ")
    .replace(/<[@#][!&]?\d+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MIN_QUESTION_WORDS = 3;

/** Whether a message asks something that others could answer. */
export function looksLikeQuestion(content: string): boolean {
  const text = plainText(content.replace(/```[\s\S]*?```/g, " "));
  if (!/\?(\s|$|[)"”!?.]|\p{Extended_Pictographic})/u.test(text)) return false;
  const words = text.split(" ").filter((word) => /\p{L}/u.test(word));
  return words.length >= MIN_QUESTION_WORDS;
}

/**
 * Whether a message deserves XP. It filters only noise ("k", "...", "aaaaa"),
 * because judging anything finer would punish people who write briefly.
 */
export function isMeaningful(content: string): boolean {
  const letters = plainText(content).match(/[\p{L}\p{N}]/gu) ?? [];
  if (letters.length < MIN_LETTERS) return false;
  return new Set(letters.map((letter) => letter.toLowerCase())).size >= 3;
}
