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

const words = (list: string, flags: string) =>
  new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, flags);

const WELCOME =
  "(?:[çc]ox )?(?:xo[şs]|ho[şs]) (?:g[əe]l|g[öo]r(?:d[üu]|m[üu][şs]))\\p{L}*|welcome(?: (?:aboard|to the (?:server|club|community)))?|добро пожаловать";
const GREETING = words(
  `${WELCOME}|[əe]leyk[uüm]*(?: |-)?salam|salam(?:lar)?|sabah[ıi]n\\p{L}* xeyir|merhaba|привет|здравствуйте|hi(?: there)?|hello|hey`,
  "giu",
);
/** What goes with a greeting and says nothing about anybody's question. */
const SMALL_TALK = words(
  [
    "(?:[öo]z[üu]n )?(?:haral[ıi]|haradans[ıi])\\p{L}*|hans[ıi] [şs][əe]h[əe]rd[əe](?:n\\p{L}*| ya[şs]ay[ıi]rs\\p{L}*)|nec[əe]s[əei]\\p{L}*",
    "n[əe] (?:il[əe] m[əe][şs][ğg]uls|[üu]z[əe]rind[əe] i[şs]l[əe]yirs)\\p{L}*",
    "nerelisin|nas[ıi]ls[ıi]n|откуда ты|как дела|where are you from|how are you|what are you working on",
    // "Ask if you have a question."
    "sual\\p{L}* (?:olsa|varsa|olarsa)(?:,? [çc][əe]kinm\\p{L}*)?(?:,? (?:yaz|soru[şs]|ver)\\p{L}*)?",
    "(?:feel free to )?ask|if you have (?:any |a )?questions?",
    // Who and when.
    "haz[ıi]rda|indi|s[əe]n|siz|ham[ıi]n[ıi]z|ham[ıi]ya|dostlar|aram[ıi]za|serverimiz[əe]|everyone|all|now|these days|currently",
  ].join("|"),
  "giu",
);
/** A link, code or a figure is an answer, however short. */
const HAS_SUBSTANCE = /https?:\/\/|`|<#|\p{N}/u;

/**
 * "Hi, welcome! Where are you from?" is kind, but it answers no question. True
 * only when nothing else is said: an answer taken for a greeting is worse than
 * the opposite.
 */
export function onlyGreets(content: string): boolean {
  // Without this, "İ" is no "i" to a regular expression.
  const text = bareText(content).replace(/İ/g, "I");
  if (HAS_SUBSTANCE.test(content.replace(/<(?:@[!&]?|a?:\w+:)\d+>/g, ""))) {
    return false;
  }
  if (text.replace(/^[^\p{L}]+/u, "").search(GREETING) !== 0) return false;
  const rest = text.replace(GREETING, " ").replace(SMALL_TALK, " ");
  const [name, ...more] = rest.match(/\p{L}+/gu) ?? [];
  if (!name) return true;
  if (more.length > 0 || !/^\p{Lu}/u.test(name)) return false;
  // "Welcome, Ali!" and "Hi Ali!", but neither "Welcome! Yes" nor "Hi, yes".
  const before = `${GREETING.source}|${SMALL_TALK.source}`;
  const comma = words(WELCOME, "iu").test(text) ? ",?" : "";
  return new RegExp(`(?:${before})${comma} ${name}(?!\\p{L})`, "iu").test(text);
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
