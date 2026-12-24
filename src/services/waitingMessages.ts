import { ChannelType, PermissionFlagsBits } from "discord.js";
import type { Guild, GuildMember, Message } from "discord.js";
import type { Prisma, WaitingMessage } from "@prisma/client";
import { closeCalls } from "./calls.js";
import { db, VISIBLE_MEMBER } from "./database.js";
import { isGreeting } from "./answers.js";
import { findIntros } from "./memberPosts.js";
import { firstMessagesOf, noteGreeting } from "./newcomers.js";
import { repliedMessageId } from "./replies.js";
import type { ReplyTarget } from "./replies.js";
import { joinTopics, parseTopics } from "../domain/helpTopics.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import {
  endsWithQuestion,
  isMeaningful,
  looksLikeQuestion,
  saysSolved,
  saysThanks,
  welcomes,
} from "../domain/messageQuality.js";
import { isNewcomer } from "../domain/newcomers.js";
import { hashSeed } from "../domain/quests.js";
import { isPublicChannel } from "./setup.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Before that, a message is not overlooked yet. */
const MIN_WAIT_MS = 30 * MINUTE_MS;
/**
 * How long after a question, or the bot's call for help, plain talk may be the
 * answer. In simulated months an hour lost more open questions than half an
 * hour, and spared no needless call for help.
 */
const SAME_TALK_MS = 30 * MINUTE_MS;
/** A question answered at once is a talk: it did not have to wait for help. */
const HELP_AFTER_MS = 10 * MINUTE_MS;
const MAX_AGE_MS = 7 * DAY_MS;
const MAX_LINKS = 2;
export const MAX_OVERLOOKED = 3;

/** Stored for a question that is about none of the topics. */
export const NO_TOPIC = "";

export interface WaitingEntry {
  channelId: string;
  messageId: string;
  createdAt: Date;
}

/** Lists a message as waiting. Does nothing for members who opted out. */
export async function addWaiting(
  discordId: string,
  message: Pick<WaitingEntry, "channelId" | "messageId"> & {
    topics?: HelpTopic[];
    isQuestion?: boolean;
  },
): Promise<void> {
  const user = await db.user.findFirst({
    where: { discordId, trackingOptOut: false },
    select: { id: true },
  });
  if (!user) return;
  const { channelId, messageId, topics = [], isQuestion } = message;
  await db.waitingMessage.upsert({
    where: { messageId },
    update: {},
    create: {
      messageId,
      channelId,
      userId: user.id,
      createdAt: new Date(),
      topics: joinTopics(topics) ?? (isQuestion ? NO_TOPIC : null),
    },
  });
}

/**
 * Whether what waits here is a question. Introductions have topics too, but
 * there a greeting is all that is needed.
 */
export async function isWaitingQuestion(messageId: string): Promise<boolean> {
  const found = await db.waitingMessage.findFirst({
    where: { messageId, topics: { not: null } },
  });
  return found !== null && !(await findIntros([found])).has(messageId);
}

/** Whether the message asks everyone, not someone in particular. */
export function asksEveryone(message: Message): boolean {
  const { channel } = message;
  // People who are replied to or named are notified by Discord.
  if (message.reference || message.mentions.users.size > 0) return false;
  // In a thread only the post that opened it, as in a forum.
  if (channel.isThread() && channel.id !== message.id) return false;
  // "Hi, how are you all?" is a greeting too.
  return looksLikeQuestion(message.content) && !isGreeting(message);
}

/** With the other parts of a question that was split over several messages. */
export function sameQuestion({
  channelId,
  userId,
  createdAt,
}: Pick<WaitingMessage, "channelId" | "userId" | "createdAt">) {
  const time = createdAt.getTime();
  return {
    channelId,
    userId,
    createdAt: {
      gte: new Date(time - SAME_TALK_MS),
      lte: new Date(time + SAME_TALK_MS),
    },
  } satisfies Prisma.WaitingMessageWhereInput;
}

/** What was said shortly before now, or called for by the bot. */
function justNow() {
  const recently = { gte: new Date(Date.now() - SAME_TALK_MS) };
  return [{ createdAt: recently }, { askedAt: recently }];
}

/** Messages of others in the channel. */
const fromOthers = ({ channelId, author }: Message) =>
  // "NOT IN (one member)" is an index lookup; "<> author" reads every member.
  ({ channelId, NOT: { user: { discordId: author.id } } });

const saysSomething = ({ content, attachments }: Message): boolean =>
  isMeaningful(content) || attachments.size > 0;

/**
 * Which waiting messages this one clearly answers: `closed` as conditions,
 * `greeted` as the first messages of the newcomers it greets. `answered` is the
 * one it replies to, or whose thread it is in.
 */
async function whatItAnswers(
  message: Message,
  target: ReplyTarget | null,
): Promise<{
  closed: Prisma.WaitingMessageWhereInput[];
  greeted: string[];
  answered: WaitingMessage | null;
}> {
  const { channelId, author, content } = message;
  const others = fromOthers(message);
  const recent = justNow();
  const repliedMessage = repliedMessageId(message);
  // A thread has the ID of the message it was started from.
  const about = [channelId, repliedMessage, target?.callFor].filter(
    (id): id is string => Boolean(id),
  );
  const answered = await db.waitingMessage.findFirst({
    where: { messageId: { in: about }, NOT: others.NOT },
  });
  const closed: Prisma.WaitingMessageWhereInput[] = [];
  /** First messages of newcomers who are greeted by this message. */
  const greeted: string[] = [];
  if (answered && target?.via === "alert") {
    closed.push({ messageId: answered.messageId });
  } else if (answered) {
    closed.push(sameQuestion(answered));
  }
  const named = [...message.mentions.users.values()]
    .map(({ id }) => id)
    .filter((id) => id !== author.id && id !== target?.discordId);
  if (target) {
    // Whatever a newcomer is told in reply, they are no longer unanswered.
    const watch = await db.newcomerWatch.findFirst({
      where: { user: { discordId: target.discordId } },
      select: { messageId: true },
    });
    if (watch) greeted.push(watch.messageId);
    // A reply to something else they said answers only what is still fresh, and
    // one to a call for help only what the call was about.
    if (target.via !== "question" && target.via !== "alert") {
      closed.push({
        channelId,
        user: { discordId: target.discordId },
        OR: recent,
      });
    }
  }
  if (named.length > 0) {
    greeted.push(...(await firstMessagesOf(named, channelId)));
    // Hours later someone may still be answered by name, but not by a question.
    const today = { createdAt: { gte: new Date(Date.now() - DAY_MS) } };
    closed.push({
      channelId,
      user: { discordId: { in: named } },
      OR: endsWithQuestion(content) ? recent : [...recent, today],
    });
  }
  if (!repliedMessage && saysSomething(message)) {
    // A greeting by name is for that newcomer only.
    const people = await db.user.findMany({
      where: { discordId: { in: named } },
      select: { joinedAt: true, firstMessageAt: true },
    });
    if (!people.some((person) => isNewcomer(person))) {
      greeted.push(...(await noteGreeting(message)));
    }
    // Without "reply", whoever was called for help most likely answers it.
    const helper = await db.user.findUnique({
      where: { discordId: author.id },
      select: { helpAskedAt: true },
    });
    const askedAt = helper?.helpAskedAt;
    if (
      askedAt &&
      askedAt.getTime() >= Date.now() - SAME_TALK_MS &&
      !endsWithQuestion(content)
    ) {
      closed.push({ ...others, askedAt });
    }
  }
  // A greeting is no answer to a question.
  const intros = await findIntros(greeted.map((messageId) => ({ messageId })));
  closed.push({
    messageId: { in: greeted },
    OR: [{ topics: null }, { messageId: { in: [...intros] } }],
  });
  const own = { channelId, user: { discordId: author.id } };
  if (saysSolved(content)) {
    closed.push(own);
  } else if (target && target.via !== "welcome" && saysThanks(content)) {
    // "Thanks, checking" in reply to someone: the question has its answer.
    // Days later the thanks are for something else.
    closed.push({ ...own, createdAt: { gte: new Date(Date.now() - DAY_MS) } });
  }
  return { closed, greeted, answered };
}

async function isFromNewcomer({ author, member }: Message): Promise<boolean> {
  const user = await db.user.findUnique({
    where: { discordId: author.id },
    select: { joinedAt: true, firstMessageAt: true },
  });
  // Whoever joined while the bot was offline is not known yet.
  return isNewcomer({
    joinedAt: user?.joinedAt ?? member?.joinedAt ?? null,
    firstMessageAt: user?.firstMessageAt ?? null,
  });
}

const idOf = ({ messageId }: { messageId: string }) => messageId;

/** First messages that ask nothing, and introductions. */
async function withoutQuestions<
  T extends Pick<WaitingMessage, "messageId" | "topics">,
>(messages: T[]): Promise<T[]> {
  if (messages.length === 0) return [];
  const intros = await findIntros(messages);
  return messages.filter(
    ({ messageId, topics }) => topics === null || intros.has(messageId),
  );
}

/**
 * Takes messages off the list that this one answers, or may answer. `target` is
 * the member it replies to, also when the bot stood in between. `isAnswer` tells
 * whether there was anything to take off, `helped` who has clearly got help
 * they had to wait for.
 *
 * Without "reply" or a mention, a message counts as an answer only shortly
 * after the question or the bot's call for help. What is said hours later is
 * mostly about something else, and an open question that nobody is shown again
 * stays open forever.
 */
export async function closeWaiting(
  message: Message,
  target: ReplyTarget | null,
): Promise<{ isAnswer: boolean; helped: string | null }> {
  const { closed, greeted, answered } = await whatItAnswers(message, target);
  const repliedMessage = repliedMessageId(message);
  const greets = isGreeting(message);
  const matches = await db.waitingMessage.findMany({
    where: { OR: closed },
    select: {
      messageId: true,
      createdAt: true,
      topics: true,
      user: { select: { discordId: true } },
    },
  });
  // "Hi, where are you from?" leaves a newcomer's question open, whether it is
  // said in reply, by name or to the bot's call.
  const settledBy = greets ? withoutQuestions : async <T>(all: T[]) => all;
  const clear = await settledBy(matches);
  const isCallOpen =
    greets && target?.via === "question" && matches.length > clear.length;
  const answeredCalls =
    repliedMessage && target && !isCallOpen ? [repliedMessage] : [];
  const answeredIds = clear.map(idOf);
  await closeCalls(message.client, [...answeredIds, ...answeredCalls], greeted);
  await forgetWaiting(answeredIds);

  // Plain talk may be the answer, so the question is not shown again. It may as
  // well be about something else, so nobody is told that there is an answer. Two
  // people asking one after the other are not answering each other.
  const mayBeAnswer =
    !repliedMessage &&
    !endsWithQuestion(message.content) &&
    saysSomething(message);
  const nearby = mayBeAnswer
    ? await db.waitingMessage.findMany({
        where: { ...fromOthers(message), OR: justNow(), talkedAt: null },
      })
    : [];
  // Two newcomers saying hello, or who they are, are not welcoming each other.
  const kept =
    !welcomes(message.content) && (await isFromNewcomer(message))
      ? new Set((await withoutQuestions(nearby)).map(idOf))
      : new Set<string>();
  const settled = (await settledBy(nearby)).filter(
    ({ messageId }) => !kept.has(messageId),
  );
  if (settled.length > 0) {
    await db.waitingMessage.updateMany({
      where: { messageId: { in: settled.map(idOf) }, talkedAt: null },
      data: { talkedAt: new Date() },
    });
  }

  // Without a reply or a thread it may have been talk about something else.
  const isExplicit = target !== null || answered !== null;
  const fresh = Date.now() - HELP_AFTER_MS;
  const helped = clear.find(
    ({ createdAt, user }) =>
      user.discordId !== message.author.id && createdAt.getTime() <= fresh,
  );
  return {
    isAnswer: clear.length + settled.length > 0,
    helped: isExplicit && helped ? helped.user.discordId : null,
  };
}

/** For messages that were deleted or answered: nobody is sent to them. */
export async function forgetWaiting(messageIds: string[]): Promise<void> {
  await db.waitingMessage.deleteMany({
    where: { messageId: { in: messageIds } },
  });
}

export async function forgetOldWaiting(): Promise<void> {
  await db.waitingMessage.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - MAX_AGE_MS) } },
  });
}

function canAnswer(member: GuildMember, channelId: string): boolean {
  const channel = member.guild.channels.cache.get(channelId);
  if (!channel || channel.type === ChannelType.PrivateThread) return false;
  return channel
    .permissionsFor(member)
    .has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ReadMessageHistory,
      channel.isThread()
        ? PermissionFlagsBits.SendMessagesInThreads
        : PermissionFlagsBits.SendMessages,
    ]);
}

export interface OpenMessage extends WaitingEntry {
  /** Whether it is from a newcomer. */
  isNewcomer: boolean;
  topics: HelpTopic[];
  /** Topics of the message that the reading member offered to help with. */
  shared: HelpTopic[];
}

/**
 * Messages this member could answer: from newcomers first, then those on a
 * topic they offered to help with (`shared`). Each member gets a
 * different pick, so that not everyone is sent to the same one.
 */
export async function findWaiting(
  member: GuildMember,
  suits: (entry: OpenMessage) => boolean = () => true,
): Promise<OpenMessage[]> {
  const [entries, own] = await Promise.all([
    listWaiting(MIN_WAIT_MS, member.id),
    db.user.findUnique({
      where: { discordId: member.id },
      select: { helpTopics: true },
    }),
  ]);
  const known = parseTopics(own?.helpTopics ?? null);
  const rank = ({ isNewcomer, shared }: OpenMessage) =>
    isNewcomer ? 0 : shared.length > 0 ? 1 : 2;
  const order = ({ messageId }: OpenMessage) =>
    hashSeed(`${member.id}:${messageId}`);
  return entries
    .filter(({ channelId }) => canAnswer(member, channelId))
    .map((entry) => {
      const topics = parseTopics(entry.topics);
      return {
        ...entry,
        isNewcomer: isNewcomer(entry.user),
        topics,
        shared: topics.filter((topic) => known.includes(topic)),
      };
    })
    .filter(suits)
    .sort((a, b) => rank(a) - rank(b) || order(a) - order(b))
    .slice(0, MAX_LINKS);
}

export interface OverlookedMessage extends WaitingEntry {
  discordId: string;
  isNewcomer: boolean;
  /** Members who offered help were called, without success so far. */
  helpersAsked: boolean;
  topics: HelpTopic[];
}

/**
 * What everyone can see and nobody has answered for a day, for the admins:
 * newcomers first. Show no more than MAX_OVERLOOKED at once.
 */
export async function findOverlooked(
  guild: Guild,
): Promise<OverlookedMessage[]> {
  const entries = await listWaiting(DAY_MS);
  const visible = entries.filter(({ channelId }) => {
    const channel = guild.channels.cache.get(channelId);
    if (!channel || channel.type === ChannelType.PrivateThread) return false;
    return isPublicChannel(guild, channel);
  });
  return visible
    .map(({ channelId, messageId, createdAt, topics, askedAt, user }) => ({
      channelId,
      messageId,
      createdAt,
      discordId: user.discordId,
      isNewcomer: isNewcomer(user),
      helpersAsked: askedAt !== null,
      topics: parseTopics(topics),
    }))
    .sort((a, b) => Number(b.isNewcomer) - Number(a.isNewcomer));
}

type WaitingRow = Prisma.WaitingMessageGetPayload<{
  include: {
    user: {
      select: { discordId: true; joinedAt: true; firstMessageAt: true };
    };
  };
}>;

/** Messages that have waited for at least `waitMs`, the latest first. */
function listWaiting(waitMs: number, exceptOf = ""): Promise<WaitingRow[]> {
  const now = Date.now();
  return db.waitingMessage.findMany({
    where: {
      talkedAt: null,
      createdAt: {
        gte: new Date(now - MAX_AGE_MS),
        lte: new Date(now - waitMs),
      },
      user: { ...VISIBLE_MEMBER, discordId: { not: exceptOf } },
    },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: { discordId: true, joinedAt: true, firstMessageAt: true },
      },
    },
  });
}
