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

/**
 * Three equal answers of six come up for most people who answer at random (65%),
 * four for 15%. Whoever gets no result can still choose one themselves.
 */
export const MIN_PREFERRED = 4;

export interface QuizResult {
  /** Null when no kind stands out. */
  preferred: MotivationType | null;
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

/** Looks only at the answers, so no type is favoured by name. */
export function scoreQuiz(answers: readonly MotivationType[]): QuizResult {
  const counts = Object.fromEntries(
    MOTIVATION_TYPES.map((type) => [
      type,
      answers.filter((answer) => answer === type).length,
    ]),
  ) as Record<MotivationType, number>;
  const preferred = MOTIVATION_TYPES.find(
    (type) => counts[type] >= MIN_PREFERRED,
  );
  return { preferred: preferred ?? null, counts };
}
