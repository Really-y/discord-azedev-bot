import { MOTIVATION_TYPES } from "./motivation.js";
import type { MotivationType } from "./motivation.js";

/**
 * Which kind of participation stands behind each option, per question, in the
 * order shown. Every kind appears at most twice in any position, so always
 * picking "A" says nothing. The wording lives in i18n/quiz.ts.
 */
export const QUIZ_OPTIONS: readonly (readonly MotivationType[])[] = [
  ["explorer", "helper", "achiever", "connector"],
  ["connector", "explorer", "helper", "achiever"],
  ["achiever", "connector", "explorer", "helper"],
  ["helper", "achiever", "connector", "explorer"],
  ["connector", "achiever", "explorer", "helper"],
  ["explorer", "connector", "helper", "achiever"],
];

export const QUIZ_LENGTH = QUIZ_OPTIONS.length;

const CODES: Record<MotivationType, string> = {
  helper: "h",
  connector: "c",
  achiever: "a",
  explorer: "e",
};

/** Two of six answers happen by chance: less than this is no preference. */
export const MIN_PREFERRED = 3;

export interface QuizResult {
  /** Null when no kind stands out. */
  preferred: MotivationType | null;
  /** The kind picked most often, whether or not it stands out. */
  primary: MotivationType;
  /** Set only when it is nearly as strong as the primary type. */
  secondary: MotivationType | null;
  counts: Record<MotivationType, number>;
}

/** Answers as one letter each, short enough for a button's custom ID. */
export function encodeAnswers(answers: readonly MotivationType[]): string {
  return answers.map((answer) => CODES[answer]).join("");
}

/** Null for anything that is not a possible, non-empty list of answers. */
export function decodeAnswers(
  code: string | undefined,
): MotivationType[] | null {
  if (!code || code.length > QUIZ_LENGTH) return null;
  const answers = [...code].map((letter) =>
    MOTIVATION_TYPES.find((type) => CODES[type] === letter),
  );
  return answers.every((answer) => answer !== undefined)
    ? (answers as MotivationType[])
    : null;
}

/**
 * Counts the answers. Ties go to the type picked in the latest question: the
 * last one asks directly how the member would spend an hour here. The rule
 * looks only at the answers, so no type is favoured by name.
 */
export function scoreQuiz(answers: readonly MotivationType[]): QuizResult {
  const counts = Object.fromEntries(
    MOTIVATION_TYPES.map((type) => [
      type,
      answers.filter((answer) => answer === type).length,
    ]),
  ) as Record<MotivationType, number>;
  const [primary, second] = [...MOTIVATION_TYPES].sort(
    (a, b) =>
      counts[b] - counts[a] || answers.lastIndexOf(b) - answers.lastIndexOf(a),
  );
  const close = counts[second] >= 2 && counts[primary] - counts[second] <= 1;
  return {
    preferred: counts[primary] >= MIN_PREFERRED ? primary : null,
    primary,
    secondary: close ? second : null,
    counts,
  };
}
