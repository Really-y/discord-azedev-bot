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
  | { kind: "read"; question: string; answers: number; url: string }
  | { kind: "goal"; url: string };

function messageUrl({ guildId, channelId, messageId }: PostedItem): string {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

function shorten(text: string): string {
  return text.length > QUESTION_MAX
    ? `${text.slice(0, QUESTION_MAX - 1)}…`
    : text;
}

/**
 * Today's question, else this week's community goal. Whoever did not come back
 * for that is offered a discussion to read instead (`isLast`). Null when there
 * is nothing concrete to point to: then no reminder is worth sending.
 */
export function pickReminderTopic(
  input: {
    question: (PostedItem & { text: string }) | null;
    /** The question of last week that most members answered. */
    read: (PostedItem & { text: string; answers: number }) | null;
    goal: PostedItem | null;
  },
  isLast: boolean,
): ReminderTopic | null {
  const { question, read, goal } = input;
  if (isLast && read) {
    const { text, answers } = read;
    const url = messageUrl(read);
    return { kind: "read", question: shorten(text), answers, url };
  }
  if (question) {
    return {
      kind: "question",
      question: shorten(question.text),
      url: messageUrl(question),
    };
  }
  return goal ? { kind: "goal", url: messageUrl(goal) } : null;
}
