import type { Message } from "discord.js";
import { answerAuthor, claimDailyAnswer } from "./dailyQuestion.js";
import {
  newcomerForMessage,
  noteFirstMessage,
  noteReplyTo,
} from "./newcomers.js";
import { isOptedOut, recordHour, track } from "./progress.js";
import type { ProgressEvent } from "./progress.js";
import { isMeaningful, plainText } from "../domain/messageQuality.js";
import type { MetricDelta } from "../domain/metrics.js";
import {
  DAILY_PARTICIPATION_POINTS,
  XP_MESSAGE_COOLDOWN_MS,
  XP_VALUES,
} from "../utils/constants.js";
import { dayKey, localHour } from "../utils/time.js";

/** Messages closer together than this count as one, so splitting lines pays nothing. */
const COUNT_SPACING_MS = 8_000;

interface MemberDay {
  day: string;
  people: Set<string>;
  channels: Set<string>;
  reactedTo: Set<string>;
  lastCountedAt: number;
  lastXpAt: number;
  lastText: string;
}

/**
 * Today's distinct people, channels and reactions, in memory only. Who talked
 * to whom is never written to the database; only the resulting counts are.
 */
const memberDays = new Map<string, MemberDay>();
let currentDay = "";

function memberDay(discordId: string): MemberDay {
  const day = dayKey();
  if (day !== currentDay) {
    memberDays.clear();
    currentDay = day;
  }
  let entry = memberDays.get(discordId);
  if (!entry) {
    entry = {
      day,
      people: new Set(),
      channels: new Set(),
      reactedTo: new Set(),
      lastCountedAt: 0,
      lastXpAt: 0,
      lastText: "",
    };
    memberDays.set(discordId, entry);
  }
  return entry;
}

function addNew(set: Set<string>, value: string): number {
  if (set.has(value)) return 0;
  set.add(value);
  return 1;
}

/** The human being replied to, or null. */
async function repliedHuman(message: Message): Promise<string | null> {
  if (!message.reference?.messageId) return null;
  const author =
    message.mentions.repliedUser ??
    (await message.fetchReference().catch(() => null))?.author;
  if (!author) return null;
  const targetId = author.bot
    ? await writtenThroughBot(message, message.reference.messageId)
    : author.id;
  return targetId === message.author.id ? null : targetId;
}

/** Who wrote an introduction or a daily answer that the bot posted for them. */
async function writtenThroughBot(
  message: Message,
  originalId: string,
): Promise<string | null> {
  const newcomer = await newcomerForMessage(originalId);
  if (newcomer) return newcomer;
  const original = await message.fetchReference().catch(() => null);
  if (!original || original.author.id !== message.client.user.id) return null;
  return answerAuthor(original.content);
}

export async function processMessage(
  message: Message,
): Promise<ProgressEvent[]> {
  const { id: discordId, username } = message.author;
  if (await isOptedOut(discordId)) return [];
  if (!isMeaningful(message.content) && message.attachments.size === 0) {
    return [];
  }

  const now = Date.now();
  const entry = memberDay(discordId);
  const text = plainText(message.content).toLowerCase();
  const repeated = text !== "" && text === entry.lastText;
  const counts = !repeated && now - entry.lastCountedAt >= COUNT_SPACING_MS;
  entry.lastText = text;

  await noteFirstMessage({
    discordId,
    username,
    joinedAt: message.member?.joinedAt ?? null,
    channelId: message.channelId,
    messageId: message.id,
  });

  const metrics: MetricDelta = {};
  let xp = 0;
  let passiveXp = 0;

  if (counts) {
    entry.lastCountedAt = now;
    metrics.messages = 1;
    metrics.channelsUsed = addNew(entry.channels, message.channelId);
    if (now - entry.lastXpAt >= XP_MESSAGE_COOLDOWN_MS) {
      entry.lastXpAt = now;
      passiveXp = XP_VALUES.message;
    }
    await recordHour(dayKey(), localHour());
  }

  const targetId = await repliedHuman(message);
  if (targetId && !repeated) {
    const firstToday = addNew(entry.people, targetId);
    const welcomed = await noteReplyTo(targetId);
    if (counts) metrics.replies = 1;
    metrics.peopleReached = firstToday;
    // Once per newcomer per day, so a long chat is not a stream of rewards.
    if (welcomed && firstToday) {
      metrics.newcomerReplies = 1;
      xp += XP_VALUES.newcomerReply;
    }
  }

  const answered = await claimDailyAnswer({
    discordId,
    username,
    channelId: message.channelId,
    referenceId: message.reference?.messageId ?? null,
  });
  if (answered) {
    metrics.dailyAnswers = 1;
    xp += XP_VALUES.dailyParticipation;
  }

  return track({
    discordId,
    username,
    metrics,
    xp,
    passiveXp,
    points: answered
      ? { amount: DAILY_PARTICIPATION_POINTS, reason: "Daily question answer" }
      : undefined,
  });
}

/** Counts one reaction per message, so toggling a reaction earns nothing. */
export async function processReaction(input: {
  discordId: string;
  username: string;
  messageId: string;
  authorId: string | null;
}): Promise<ProgressEvent[]> {
  if (input.authorId === input.discordId) return [];
  if (await isOptedOut(input.discordId)) return [];
  if (!addNew(memberDay(input.discordId).reactedTo, input.messageId)) return [];
  return track({
    discordId: input.discordId,
    username: input.username,
    metrics: { reactionsGiven: 1 },
  });
}
