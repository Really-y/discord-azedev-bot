import { INACTIVITY_THRESHOLD_DAYS } from "../utils/constants.js";

const DAY_MS = 86_400_000;

/** After a month away, a reminder is noise from a server they have left behind. */
const GIVE_UP_AFTER_DAYS = 30;
const DAYS_BETWEEN_REMINDERS = 7;
const QUESTION_MAX = 1000;

export const MAX_REMINDERS_PER_ABSENCE = 2;

/** Bounds for `lastActive` and `lastReminderAt` of members who may be reminded. */
export function reminderWindow(now: Date): {
  activeSince: Date;
  inactiveSince: Date;
  remindedBefore: Date;
} {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    activeSince: daysAgo(GIVE_UP_AFTER_DAYS),
    inactiveSince: daysAgo(INACTIVITY_THRESHOLD_DAYS),
    remindedBefore: daysAgo(DAYS_BETWEEN_REMINDERS),
  };
}

export interface PostedItem {
  guildId: string;
  channelId: string;
  messageId: string;
}

/** The single thing a reminder is about. */
export type ReminderTopic =
  | { kind: "question"; question: string; url: string }
  | { kind: "goal"; url: string };

function messageUrl({ guildId, channelId, messageId }: PostedItem): string {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

/**
 * Today's question, else this week's community goal. Null when there is nothing
 * concrete to point to: then no reminder is worth sending.
 */
export function pickReminderTopic(input: {
  question: (PostedItem & { text: string }) | null;
  goal: PostedItem | null;
}): ReminderTopic | null {
  const { question, goal } = input;
  if (question) {
    const text =
      question.text.length > QUESTION_MAX
        ? `${question.text.slice(0, QUESTION_MAX - 1)}…`
        : question.text;
    return { kind: "question", question: text, url: messageUrl(question) };
  }
  return goal ? { kind: "goal", url: messageUrl(goal) } : null;
}
