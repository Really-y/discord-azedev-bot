import { ChannelType } from "discord.js";
import type { Message } from "discord.js";
import { claimDailyAnswer } from "./dailyQuestion.js";
import { noteHelperAnswered } from "./helpers.js";
import { noteFirstMessage, noteReplyTo, recordReply } from "./newcomers.js";
import { isOptedOut, recordHour, track } from "./progress.js";
import type { ProgressEvent } from "./progress.js";
import { passOnReply, repliedMessageId, replyTarget } from "./replies.js";
import { addWaiting, asksEveryone, closeWaiting } from "./waitingMessages.js";
import { topicsOf } from "../domain/helpTopics.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import { bareText, isMeaningful } from "../domain/messageQuality.js";
import type { MetricDelta } from "../domain/metrics.js";
import {
  DAILY_ANSWER_REWARD,
  XP_MESSAGE_COOLDOWN_MS,
  XP_VALUES,
} from "../utils/constants.js";
import { dayKey, localHour } from "../utils/time.js";

/** Messages closer together than this count as one, so splitting lines pays nothing. */
const COUNT_SPACING_MS = 8_000;

interface MemberDay {
  day: string;
  people: Set<string>;
  helped: Set<string>;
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
      helped: new Set(),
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

/** What the question is about, or else what its channel is about. */
function questionTopics({ content, channel }: Message): HelpTopic[] {
  const topics = topicsOf(content);
  if (topics.length > 0 || channel.isDMBased()) return topics;
  const named = channel.isThread() ? channel.parent : channel;
  return topicsOf(named?.name ?? "");
}

export async function processMessage(
  message: Message,
): Promise<ProgressEvent[]> {
  const { id: discordId, username } = message.author;
  const { channelId } = message;
  // Even a "👋" from someone the bot keeps no record of is an answer.
  const target = await replyTarget(message);
  if (target) await passOnReply(message, target);
  for (const { id } of message.mentions.users.values()) {
    // Naming someone elsewhere is not a greeting: they may not even see it.
    if (id !== discordId) await recordReply(id, channelId);
  }
  const { isAnswer, helped } = await closeWaiting(message, target);

  if (await isOptedOut(discordId)) return [];
  if (!isMeaningful(message.content) && message.attachments.size === 0) {
    return [];
  }

  if (target || isAnswer) await noteHelperAnswered(discordId);

  const now = Date.now();
  const entry = memberDay(discordId);
  const text = bareText(message.content).toLowerCase();
  const repeated = text !== "" && text === entry.lastText;
  const counts = !repeated && now - entry.lastCountedAt >= COUNT_SPACING_MS;
  entry.lastText = text;

  // What two people write to each other in private is for nobody else to answer.
  const isPrivate = message.channel.type === ChannelType.PrivateThread;
  const isFirst =
    !isPrivate &&
    (await noteFirstMessage({
      discordId,
      username,
      joinedAt: message.member?.joinedAt ?? null,
      channelId,
      messageId: message.id,
    }));

  const isQuestion =
    !isPrivate && !isAnswer && !repeated && asksEveryone(message);
  if (isFirst || isQuestion) {
    await addWaiting(discordId, {
      channelId,
      messageId: message.id,
      isQuestion,
      topics: isQuestion ? questionTopics(message) : [],
    });
  }

  const metrics: MetricDelta = {};
  let xp = 0;
  let passiveXp = 0;

  if (counts) {
    entry.lastCountedAt = now;
    metrics.messages = 1;
    metrics.channelsUsed = addNew(entry.channels, channelId);
    if (now - entry.lastXpAt >= XP_MESSAGE_COOLDOWN_MS) {
      entry.lastXpAt = now;
      passiveXp = XP_VALUES.message;
    }
    await recordHour(dayKey(), localHour());
  }

  if (target && !repeated) {
    const firstToday = addNew(entry.people, target.discordId);
    const welcomed = await noteReplyTo(target.discordId);
    if (counts) metrics.replies = 1;
    metrics.peopleReached = firstToday;
    // Once per newcomer per day, so a long chat is not a stream of rewards.
    if (welcomed && firstToday) {
      metrics.newcomerReplies = 1;
      xp += XP_VALUES.newcomerReply;
    }
  }

  // A newcomer's message already counts, and for more. Once per member per day,
  // so that two people cannot collect it from each other.
  if (helped && !repeated && !metrics.newcomerReplies) {
    metrics.questionsAnswered = addNew(entry.helped, helped);
  }

  const answered = await claimDailyAnswer({
    discordId,
    username,
    channelId,
    referenceId: repliedMessageId(message),
  });
  if (answered) {
    metrics.dailyAnswers = 1;
    xp += DAILY_ANSWER_REWARD.xp;
  }

  return track({
    discordId,
    username,
    metrics,
    xp,
    passiveXp,
    points: answered ? DAILY_ANSWER_REWARD.points : undefined,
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
