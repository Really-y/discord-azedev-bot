const MIN_LETTERS = 4;

/** Message text without mentions, custom emoji, links and code fences. */
export function bareText(content: string): string {
  return content
    .replace(/<a?:\w+:\d+>/g, " ")
    .replace(/<[@#][!&]?\d+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function withoutCode(content: string): string {
  return content.replace(/```[\s\S]*?(?:```|$)/g, " ");
}

const MIN_QUESTION_WORDS = 3;

/** Whether a message asks something that others could answer. */
export function looksLikeQuestion(content: string): boolean {
  const text = bareText(withoutCode(content));
  if (!/\?(\s|$|[)"”!?.]|\p{Extended_Pictographic})/u.test(text)) return false;
  const words = text.split(" ").filter((word) => /\p{L}/u.test(word));
  return words.length >= MIN_QUESTION_WORDS;
}

/** "İndeks var? Yoxdursa, əlavə et" asks something too, but it is an answer. */
export function endsWithQuestion(content: string): boolean {
  return /\?[^\p{L}\p{N}]*$/u.test(bareText(withoutCode(content)));
}

const GREETING =
  /(?<!\p{L})(?:salam(?:lar)?|(?:çox )?xoş g[əe]l\p{L}*|(?:çox )?xoş gör\p{L}*|hi|hello|hey|welcome)(?!\p{L})/giu;

/**
 * "Hi, welcome! Where are you from?" is kind, but it answers no question. True
 * only when nothing else is said.
 */
export function onlyGreets(content: string): boolean {
  const sentences = bareText(content).match(/[^.!?]+[.!?]*/g) ?? [];
  const statements = sentences.filter((text) => !text.endsWith("?"));
  return (
    bareText(content).search(GREETING) === 0 &&
    !/\p{L}/u.test(statements.join(" ").replace(GREETING, ""))
  );
}

const SOLVED =
  /(?<!\p{L})(?:h[əe]ll oldu|h[əe]ll etdim|tapd[ıi]m|d[üu]z[əe]ldi|d[üu]z[əe]ltdim|al[ıi]nd[ıi]|solved|fixed)(?!\p{L})/iu;

/** Whether someone says that their own question is settled. */
export function saysSolved(content: string): boolean {
  return !content.includes("?") && SOLVED.test(content);
}

const THANKS =
  /(?<!\p{L})(?:sa[ğg] ?ol|t[əe][şs][əe]kk[üu]r|minn[əe]tdar|thanks|thank you|thx)/iu;

export function saysThanks(content: string): boolean {
  return !content.includes("?") && THANKS.test(content);
}

/**
 * Whether a message deserves XP. It filters only noise ("k", "...", "aaaaa"),
 * because judging anything finer would punish people who write briefly.
 */
export function isMeaningful(content: string): boolean {
  const letters = bareText(content).match(/[\p{L}\p{N}]/gu) ?? [];
  if (letters.length < MIN_LETTERS) return false;
  return new Set(letters.map((letter) => letter.toLowerCase())).size >= 3;
}
