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

export const QUESTS = [
  { key: "say_hi", metric: "messages", target: 3, slot: 0, points: 3, xp: 10, fits: ["connector"] },
  { key: "react_3", metric: "reactionsGiven", target: 3, slot: 0, points: 3, xp: 10, fits: ["connector", "helper"] },
  { key: "chat_8", metric: "messages", target: 8, slot: 0, points: 4, xp: 12, fits: ["achiever"] },
  { key: "two_channels", metric: "channelsUsed", target: 2, slot: 0, points: 3, xp: 10, fits: ["explorer"] },
  { key: "reply_2", metric: "replies", target: 2, slot: 1, points: 5, xp: 15, fits: ["helper", "connector"] },
  { key: "reach_3", metric: "peopleReached", target: 3, slot: 1, points: 6, xp: 18, fits: ["connector"] },
  { key: "thank_1", metric: "thanksGiven", target: 1, slot: 1, points: 5, xp: 15, fits: ["helper"] },
  { key: "reply_5", metric: "replies", target: 5, slot: 1, points: 7, xp: 20, fits: ["achiever"] },
  { key: "answer_daily", metric: "dailyAnswers", target: 1, slot: 2, points: 6, xp: 20, fits: ["explorer", "achiever"] },
  { key: "voice_15", metric: "voiceMinutes", target: 15, slot: 2, points: 8, xp: 25, fits: ["connector"] },
  { key: "welcome_1", metric: "newcomerReplies", target: 1, slot: 2, points: 8, xp: 25, fits: ["helper"] },
  { key: "three_channels", metric: "channelsUsed", target: 3, slot: 2, points: 6, xp: 20, fits: ["explorer"] },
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

/**
 * Picks the quest for a slot. The same member, day and slot always give the
 * same quest. Quests matching the member's stated motivation are three times as
 * likely, never guaranteed, so everyone still sees variety.
 */
export function pickQuest(
  seed: string,
  slot: QuestSlot,
  motivation: MotivationType | null,
  excluded: readonly string[] = [],
): QuestDefinition {
  const inSlot: QuestDefinition[] = QUESTS.filter((q) => q.slot === slot);
  const allowed = inSlot.filter((q) => !excluded.includes(q.key));
  const candidates = allowed.length > 0 ? allowed : inSlot;
  const weighted = candidates.flatMap((quest) =>
    motivation && quest.fits.includes(motivation)
      ? [quest, quest, quest]
      : [quest],
  );
  return weighted[hashSeed(`${seed}:${slot}`) % weighted.length];
}

export function questProgress(
  quest: QuestDefinition,
  counts: MetricCounts,
): { current: number; target: number; done: boolean } {
  const current = Math.min(counts[quest.metric], quest.target);
  return { current, target: quest.target, done: current >= quest.target };
}
