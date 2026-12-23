import type { ActivityMetric, MetricCounts } from "./metrics.js";
import type { MotivationType } from "./motivation.js";

export interface QuestDefinition {
  key: string;
  metric: ActivityMetric;
  target: number;
  /** 0 = warm-up, 1 = social, 2 = stretch. A day has one quest per slot. */
  slot: QuestSlot;
  points: number;
  xp: number;
  fits: readonly MotivationType[];
}

export type QuestSlot = 0 | 1 | 2;

export const QUEST_SLOTS: readonly QuestSlot[] = [0, 1, 2];

/**
 * Mostly actions that reach another person. Large counts and paid thanks are
 * left out on purpose: they reward volume, and a thank-you for points is empty.
 */
export const QUESTS = [
  {
    key: "say_hi",
    metric: "messages",
    target: 3,
    slot: 0,
    points: 3,
    xp: 10,
    fits: ["connector"],
  },
  {
    key: "react_3",
    metric: "reactionsGiven",
    target: 3,
    slot: 0,
    points: 3,
    xp: 10,
    fits: ["connector", "helper"],
  },
  {
    key: "two_channels",
    metric: "channelsUsed",
    target: 2,
    slot: 0,
    points: 3,
    xp: 10,
    fits: ["explorer", "achiever"],
  },
  {
    key: "reply_2",
    metric: "replies",
    target: 2,
    slot: 1,
    points: 5,
    xp: 15,
    fits: ["helper", "connector"],
  },
  {
    key: "reach_2",
    metric: "peopleReached",
    target: 2,
    slot: 1,
    points: 5,
    xp: 15,
    fits: ["connector", "explorer"],
  },
  {
    key: "answer_daily",
    metric: "dailyAnswers",
    target: 1,
    slot: 2,
    points: 6,
    xp: 20,
    fits: ["explorer", "achiever"],
  },
  {
    key: "voice_15",
    metric: "voiceMinutes",
    target: 15,
    slot: 2,
    points: 8,
    xp: 25,
    fits: ["connector"],
  },
  {
    key: "welcome_1",
    metric: "newcomerReplies",
    target: 1,
    slot: 2,
    points: 8,
    xp: 25,
    fits: ["helper"],
  },
  {
    key: "reach_3",
    metric: "peopleReached",
    target: 3,
    slot: 2,
    points: 7,
    xp: 20,
    fits: ["achiever", "connector"],
  },
] as const satisfies readonly QuestDefinition[];

export type QuestKey = (typeof QUESTS)[number]["key"];

export const ALL_QUESTS_BONUS = { points: 10, xp: 30 } as const;

export function questByKey(key: string): QuestDefinition | undefined {
  return QUESTS.find((quest) => quest.key === key);
}

/** FNV-1a. Small, stable across restarts, and good enough to vary quests. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Quests that a member should not get today. */
export interface QuestFit {
  /** Cannot be completed. Used only when a slot has nothing else. */
  impossible: readonly string[];
  /** Possible, but a poor choice while there is a better one. */
  unwanted: readonly string[];
}

/** Too much for someone who hardly knows anyone here yet, or rarely writes. */
const HARD_TO_START_WITH: readonly QuestKey[] = [
  "reach_3",
  "voice_15",
  "welcome_1",
];

/**
 * A quest nobody can complete, or one far above a member's level, discourages
 * instead of inviting, so newcomers and those who mostly read start with small steps.
 */
export function questFit(context: {
  hasDailyQuestion: boolean;
  /** Someone other than the member is new and has already written. */
  hasNewcomers: boolean;
  /** People have met in voice channels lately. */
  voiceInUse: boolean;
  isNewcomer: boolean;
  /** Hardly wrote lately. */
  isQuiet: boolean;
  yesterday: readonly string[];
}): QuestFit {
  const impossible: QuestKey[] = [];
  if (!context.hasDailyQuestion) impossible.push("answer_daily");
  if (!context.hasNewcomers) impossible.push("welcome_1");
  // Voice time needs company, which is unlikely where nobody uses it.
  if (!context.voiceInUse) impossible.push("voice_15");
  return {
    impossible,
    unwanted:
      context.isNewcomer || context.isQuiet
        ? HARD_TO_START_WITH
        : context.yesterday,
  };
}

const ANY_QUEST: QuestFit = { impossible: [], unwanted: [] };

/**
 * Picks the quest for a slot. The same input always gives the same quest.
 * Quests matching the member's stated motivation are three times as likely,
 * never guaranteed, so everyone still sees variety. `excluded` quests are only
 * returned when nothing else in the slot can be done.
 */
export function pickQuest(
  seed: string,
  slot: QuestSlot,
  motivation: MotivationType | null,
  { impossible, unwanted }: QuestFit = ANY_QUEST,
  excluded: readonly string[] = [],
): QuestDefinition {
  const inSlot: QuestDefinition[] = QUESTS.filter((q) => q.slot === slot);
  // Strongest first. A rule applies only while it leaves something to choose.
  let candidates = inSlot;
  for (const rule of [impossible, excluded, unwanted]) {
    const left = candidates.filter((q) => !rule.includes(q.key));
    if (left.length > 0) candidates = left;
  }
  const weighted = candidates.flatMap((quest) =>
    motivation && quest.fits.includes(motivation)
      ? [quest, quest, quest]
      : [quest],
  );
  return weighted[hashSeed(`${seed}:${slot}`) % weighted.length];
}

/** The day's quests for `slots`, measuring different things where possible. */
export function pickQuests(
  seed: string,
  slots: readonly QuestSlot[],
  motivation: MotivationType | null,
  fit: QuestFit = ANY_QUEST,
): QuestDefinition[] {
  const picked: QuestDefinition[] = [];
  for (const slot of slots) {
    const overlapping = QUESTS.filter((quest) =>
      picked.some((other) => other.metric === quest.metric),
    ).map((quest) => quest.key);
    picked.push(pickQuest(seed, slot, motivation, fit, overlapping));
  }
  return picked;
}

export function questProgress(
  quest: QuestDefinition,
  counts: MetricCounts,
): { current: number; target: number; done: boolean } {
  const current = Math.min(counts[quest.metric], quest.target);
  return { current, target: quest.target, done: current >= quest.target };
}
