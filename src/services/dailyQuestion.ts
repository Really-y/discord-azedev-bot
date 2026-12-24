import { randomUUID } from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type { Client, EmbedBuilder, Message } from "discord.js";
import { Prisma } from "@prisma/client";
import type { DailyQuestion } from "@prisma/client";
import { generateDailyQuestion } from "./ai.js";
import { db, checkWritable } from "./database.js";
import { noteMemberPost } from "./memberPosts.js";
import { ensureUser } from "./points.js";
import { isOptedOut } from "./progress.js";
import { fetchSendable, fetchTextChannel } from "./setup.js";
import { notePulseAsked, pulseQuestion } from "./pulse.js";
import {
  getChannelIds,
  getDailyHour,
  getLang,
  getPingRoleId,
} from "./settings.js";
import {
  cleanQuestion,
  isLightDay,
  pickFallback,
  topicForDay,
} from "../domain/dailyTopics.js";
import { isMeaningful } from "../domain/messageQuality.js";
import { FALLBACK_QUESTIONS, tDaily } from "../i18n/daily.js";
import type { Lang } from "../i18n/translate.js";
import { DAILY_PARTICIPATION_POINTS, XP_VALUES } from "../utils/constants.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";
import { exposeLinks } from "../utils/text.js";
import {
  addDays,
  dayKey,
  dayKeyToDate,
  daysBetween,
  localHour,
} from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

/** Questions sent to the AI as "do not repeat". */
const RECENT_FOR_AI = 14;
const MIN_ANSWERS = 3;
/** Questions checked so that a fallback is not repeated. */
const RECENT_FOR_FALLBACK = 60;

/** A missed question is still worth posting until this local hour. */
const LAST_POST_HOUR = 21;

/**
 * Yesterday's question still counts, and one that nobody answered stays open
 * until it is replaced two days later. Older ones do not count: answering the
 * whole archive would be farming.
 */
const ALWAYS_OPEN_DAYS = 1;
const LATEST_OPEN_DAYS = 2;

const THREAD_NAME_LIMIT = 100;

/** Messages looked through for someone's answer. */
const ANSWER_SEARCH_LIMIT = 50;

export type PostResult =
  | { status: "posted"; question: DailyQuestion }
  | { status: "already_posted" | "still_open" | "has_answers" | "no_channel" }
  | { status: "failed"; channelId: string };

export type ClaimResult = "claimed" | "already" | "closed" | "untracked";

export function questionEmbed(
  question: string,
  lang: Lang,
  how: "how_thread" | "how_channel" | "how_view",
): EmbedBuilder {
  return brandEmbed(tDaily(lang, "title"), `**${question}**`).addFields({
    name: tDaily(lang, "how_title"),
    value: tDaily(lang, how, {
      points: DAILY_PARTICIPATION_POINTS,
      xp: XP_VALUES.dailyParticipation,
    }),
  });
}

export function questionButtons(
  questionId: string,
  lang: Lang,
  withPing: boolean,
): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`daily:answer:${questionId}`)
      .setLabel(tDaily(lang, "button_answer"))
      .setEmoji("✍️")
      .setStyle(ButtonStyle.Primary),
  );
  if (withPing) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId("daily:ping")
        .setLabel(tDaily(lang, "button_ping"))
        .setEmoji("🔔")
        .setStyle(ButtonStyle.Secondary),
    );
  }
  return row;
}

async function chooseQuestion(
  lang: Lang,
  day: string,
): Promise<{ question: string; createdBy: string; pulseId?: string }> {
  const followUp = await pulseQuestion(lang);
  if (followUp) return { ...followUp, createdBy: "poll" };
  const rows = await db.dailyQuestion.findMany({
    orderBy: { date: "desc" },
    take: RECENT_FOR_FALLBACK,
    select: { question: true },
  });
  const recent = rows.map((row) => row.question);
  const generated = cleanQuestion(
    await generateDailyQuestion(
      lang,
      topicForDay(day),
      recent.slice(0, RECENT_FOR_AI),
    ),
  );
  if (generated) return { question: generated, createdBy: "AI" };
  const pool = FALLBACK_QUESTIONS[lang][isLightDay(day) ? "light" : "work"];
  return { question: pickFallback(pool, recent), createdBy: "fallback" };
}

/** Null when the bot may not create threads: answers then go to the channel. */
async function startDiscussion(
  message: Message,
  question: string,
): Promise<string | null> {
  try {
    const thread = await message.startThread({
      name:
        question.length > THREAD_NAME_LIMIT
          ? `${question.slice(0, THREAD_NAME_LIMIT - 1)}…`
          : question,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
    });
    return thread.id;
  } catch (error) {
    logger.warn("Daily question: could not start a thread", {
      error: errorText(error),
    });
    return null;
  }
}

/** Removes a question from the channel. A thread people wrote in is kept. */
async function removePost(
  client: Client,
  post: Pick<DailyQuestion, "channelId" | "messageId" | "threadId">,
): Promise<void> {
  const { channelId, messageId, threadId } = post;
  const attempt = (remove: () => Promise<unknown>) =>
    remove().catch((error: unknown) => {
      logger.warn("Daily question: could not remove a replaced question", {
        error: errorText(error),
      });
    });
  await attempt(async () => {
    const channel = await fetchTextChannel(client, channelId);
    if (channel && messageId) await channel.messages.delete(messageId);
  });
  // Separately, because it needs Manage Threads.
  await attempt(async () => {
    if (!threadId) return;
    const thread = await client.channels.fetch(threadId).catch(() => null);
    if (thread?.isThread() && thread.messageCount === 0) await thread.delete();
  });
}

/**
 * Creates and posts the question of the day. Safe to call repeatedly: it posts
 * once per day unless `replace` is set, and never replaces an answered question.
 * A row exists only for a question that reached the channel, so a failed run can
 * simply be repeated.
 */
export function postDailyQuestion(
  client: Client,
  options: { replace?: boolean } = {},
): Promise<PostResult> {
  return withLock("daily-question", () =>
    postLocked(client, options.replace ?? false),
  );
}

/**
 * True when nobody answered yesterday's question before today's was due. It then
 * stays open another day, because a row of unanswered questions makes a channel
 * look empty. An answer later today does not cut it short, and the day after a
 * new one is posted in any case.
 */
async function isStillOpen(
  client: Client,
  day: string,
  channelId: string,
): Promise<boolean> {
  const yesterday = await db.dailyQuestion.findUnique({
    where: { date: dayKeyToDate(addDays(day, -1)) },
    include: { participations: { select: { createdAt: true } } },
  });
  // In a channel that is no longer used, nobody will answer it.
  if (!yesterday?.messageId || yesterday.channelId !== channelId) return false;
  const hour = await getDailyHour();
  const isLate = (time: Date) =>
    dayKey(time) === day && localHour(time) >= hour;
  if (yesterday.participations.length > 0) {
    return yesterday.participations.every(({ createdAt }) => isLate(createdAt));
  }
  // Answers from while the bot was offline were not counted.
  const messages = await latestMessages(
    client,
    yesterday.threadId ?? yesterday.channelId,
  );
  return !messages.some(
    (message) =>
      answerAuthor(message, yesterday) !== null && !isLate(message.createdAt),
  );
}

async function latestMessages(
  client: Client,
  channelId: string,
): Promise<Message[]> {
  const channel = await fetchTextChannel(client, channelId);
  const messages = await channel?.messages
    .fetch({ limit: ANSWER_SEARCH_LIMIT })
    .catch(() => null);
  return messages ? [...messages.values()] : [];
}

/**
 * The previous version stored no message ID, and its dates depended on the
 * host's timezone. This matters only on the day of the update.
 */
async function postedByOldVersion(day: string): Promise<boolean> {
  const latest = await db.dailyQuestion.findFirst({
    where: { messageId: null },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return latest !== null && dayKey(latest.createdAt) === day;
}

async function postLocked(
  client: Client,
  replace: boolean,
): Promise<PostResult> {
  const day = dayKey();
  const date = dayKeyToDate(day);
  const existing = await db.dailyQuestion.findUnique({
    where: { date },
    include: { _count: { select: { participations: true } } },
  });
  if (!replace && (existing?.messageId || (await postedByOldVersion(day)))) {
    return { status: "already_posted" };
  }
  const { dailyQuestion: channelId } = await getChannelIds();
  if (!replace && (await isStillOpen(client, day, channelId))) {
    return { status: "still_open" };
  }
  if (existing && existing._count.participations > 0) {
    return { status: "has_answers" };
  }

  const channel = await fetchSendable(client, channelId);
  if (!channel) return { status: "no_channel" };

  const [lang, pingRoleId] = await Promise.all([getLang(), getPingRoleId()]);
  // In another channel than before, the question itself stays the same.
  const moved = existing?.messageId && existing.channelId !== channelId;
  const { question, createdBy, pulseId } = moved
    ? { ...existing, pulseId: undefined }
    : await chooseQuestion(lang, day);
  // A new ID even when replacing, so buttons on the old message stop working.
  const id = randomUUID();
  // A replacement does not notify people a second time.
  const ping = pingRoleId && !existing?.messageId ? pingRoleId : null;

  // A bot that cannot take notes would post it again every hour.
  await checkWritable();
  let message: Message;
  try {
    message = await channel.send({
      content: ping ? `<@&${ping}>` : undefined,
      embeds: [questionEmbed(question, lang, "how_thread")],
      components: [questionButtons(id, lang, Boolean(pingRoleId))],
      allowedMentions: { roles: ping ? [ping] : [] },
    });
  } catch (error) {
    logger.error("Daily question: could not post", {
      error: errorText(error),
    });
    return { status: "failed", channelId };
  }

  const threadId = await startDiscussion(message, question);
  if (!threadId) {
    await message
      .edit({ embeds: [questionEmbed(question, lang, "how_channel")] })
      .catch(() => undefined);
  }

  const post = { channelId, messageId: message.id, threadId };
  const data = { id, question, createdBy, ...post };
  try {
    if (existing) {
      const { count } = await db.dailyQuestion.updateMany({
        where: { id: existing.id, participations: { none: {} } },
        data,
      });
      // Someone answered the old question while the new one was being written.
      if (count === 0) {
        await removePost(client, post);
        return { status: "has_answers" };
      }
      await removePost(client, existing);
    } else {
      await db.dailyQuestion.create({ data: { ...data, date } });
    }
  } catch (error) {
    await removePost(client, post);
    throw error;
  }
  if (pulseId) await notePulseAsked(pulseId);
  logger.info("Daily question posted", { day, createdBy });
  return {
    status: "posted",
    question: await db.dailyQuestion.findUniqueOrThrow({ where: { id } }),
  };
}

/** Whether today's question can move here from the channel it was posted in. */
export async function canMoveTodaysQuestion(
  channelId: string,
): Promise<boolean> {
  const question = await db.dailyQuestion.findUnique({
    where: { date: dayKeyToDate(dayKey()) },
    include: { _count: { select: { participations: true } } },
  });
  return (
    question !== null &&
    question.messageId !== null &&
    question.channelId !== channelId &&
    question._count.participations === 0
  );
}

/**
 * The question with the most answers in these days, or null when fewer than a
 * handful of people answered: that is not a discussion worth pointing to.
 */
export async function mostAnswered(
  from: string,
  to: string,
): Promise<{ question: DailyQuestion; answers: number } | null> {
  const best = await db.dailyQuestion.findFirst({
    where: {
      date: { gte: dayKeyToDate(from), lte: dayKeyToDate(to) },
      channelId: { not: null },
      messageId: { not: null },
    },
    orderBy: [{ participations: { _count: "desc" } }, { date: "desc" }],
    include: { _count: { select: { participations: true } } },
  });
  if (!best || best._count.participations < MIN_ANSWERS) return null;
  return { question: best, answers: best._count.participations };
}

/** Posts today's question if it was missed and the day is not over yet. */
export async function catchUpDailyQuestion(client: Client): Promise<void> {
  const hour = localHour();
  if (hour < (await getDailyHour()) || hour > LAST_POST_HOUR) return;
  const { status } = await postDailyQuestion(client);
  if (status === "no_channel") {
    logger.warn("Daily question: channel is not set or not reachable");
  }
}

/** The newest question that can still be answered. */
export function getOpenQuestion(): Promise<DailyQuestion | null> {
  return db.dailyQuestion.findFirst({
    where: {
      date: { gte: dayKeyToDate(addDays(dayKey(), -LATEST_OPEN_DAYS)) },
      messageId: { not: null },
    },
    orderBy: { date: "desc" },
  });
}

export function getQuestion(id: string): Promise<DailyQuestion | null> {
  return db.dailyQuestion.findUnique({ where: { id } });
}

export function countAnswers(questionId: string): Promise<number> {
  return db.dailyParticipation.count({ where: { questionId } });
}

/** The open question, unless this member has answered it. */
export async function getUnanswered(
  discordId: string,
): Promise<DailyQuestion | null> {
  const question = await getOpenQuestion();
  if (!question) return null;
  const answers = await db.dailyParticipation.count({
    where: { questionId: question.id, user: { discordId } },
  });
  return answers > 0 ? null : question;
}

/** Whether answers to the question still count and are posted by the bot. */
export async function isOpen(
  question: Pick<DailyQuestion, "id" | "date">,
): Promise<boolean> {
  // `date` is UTC midnight of a day key, so its UTC date is that key.
  const day = question.date.toISOString().slice(0, 10);
  if (daysBetween(day, dayKey()) <= ALWAYS_OPEN_DAYS) return true;
  return (await getOpenQuestion())?.id === question.id;
}

/** Enough to correct or add something, too few to flood a thread. */
const MAX_POSTS_PER_QUESTION = 3;
const posts = new Map<string, number>();
let postsDay = "";

/** Counts a post by the bot for this member. False when they have used all. */
export function reservePost(questionId: string, discordId: string): boolean {
  const today = dayKey();
  if (today !== postsDay) {
    posts.clear();
    postsDay = today;
  }
  const key = `${questionId}:${discordId}`;
  const used = posts.get(key) ?? 0;
  if (used >= MAX_POSTS_PER_QUESTION) return false;
  posts.set(key, used + 1);
  return true;
}

/** Gives a post back that did not reach any channel. */
export function releasePost(questionId: string, discordId: string): void {
  const key = `${questionId}:${discordId}`;
  posts.set(key, Math.max(0, (posts.get(key) ?? 0) - 1));
}

/**
 * Posts an answer written in the modal in the first of these channels that the
 * bot can write in, and returns its ID. Null when there is none.
 */
export async function postAnswer(
  client: Client,
  question: DailyQuestion,
  places: string[],
  discordId: string,
  text: string,
): Promise<string | null> {
  const lang = await getLang();
  const payload = {
    content: `<@${discordId}>`,
    embeds: [infoEmbed(tDaily(lang, "answer_title"), exposeLinks(text))],
    allowedMentions: { parse: [] },
  };
  for (const channelId of places) {
    const channel = await fetchSendable(client, channelId);
    if (!channel) continue;
    const reply =
      channelId === question.channelId && question.messageId
        ? {
            messageReference: question.messageId,
            failIfNotExists: false,
          }
        : undefined;
    const post = await channel
      .send({ ...payload, reply })
      .catch((error: unknown) => {
        logger.warn("Daily question: could not post an answer", {
          error: errorText(error),
        });
        return null;
      });
    if (!post) continue;
    // Once posted it must not be posted again, noted or not.
    await noteMemberPost(discordId, post.id, "answer").catch(
      (error: unknown) => {
        logger.error("Daily question: could not note an answer", {
          error: errorText(error),
        });
      },
    );
    return channel.id;
  }
  return null;
}

/**
 * Whose answer this message is, null for anything else. In the thread an answer
 * replies to nothing; in the channel it replies to the question.
 */
function answerAuthor(
  message: Message,
  question: DailyQuestion,
): string | null {
  const isInThread = message.channelId === question.threadId;
  const repliedTo = message.reference?.messageId ?? null;
  if (repliedTo !== (isInThread ? null : question.messageId)) return null;
  if (!message.author.bot) {
    return isMeaningful(message.content) ? message.author.id : null;
  }
  // One the bot posted for a member.
  return /^<@(\d+)>$/.exec(message.content)?.[1] ?? null;
}

/**
 * Someone else's answer to talk about: the latest that nobody has replied to,
 * or else the latest. Null when there is none.
 */
export async function findFellowAnswer(
  client: Client,
  question: DailyQuestion,
  channelId: string,
  discordId: string,
): Promise<{ discordId: string; url: string } | null> {
  const messages = await latestMessages(client, channelId);
  const replied = new Set(
    messages.map(({ reference }) => reference?.messageId),
  );
  const answers = messages.flatMap((message) => {
    const author = answerAuthor(message, question);
    return author && author !== discordId ? [{ author, message }] : [];
  });
  const isAlone = ({ message }: (typeof answers)[number]) =>
    !replied.has(message.id);
  for (const { author, message } of [
    ...answers.filter(isAlone),
    ...answers.filter((answer) => !isAlone(answer)),
  ]) {
    const user = await db.user.findUnique({
      where: { discordId: author },
      select: { trackingOptOut: true, leftAt: true },
    });
    if (!user?.trackingOptOut && !user?.leftAt) {
      return { discordId: author, url: message.url };
    }
  }
  return null;
}

/**
 * Records a member's first answer to a question. The unique constraint decides,
 * so simultaneous answers cannot both be "claimed". The text is not stored.
 */
export async function claimAnswer(
  question: Pick<DailyQuestion, "id" | "date">,
  discordId: string,
  username: string,
): Promise<ClaimResult> {
  const claim = () => tryToClaim(question, discordId, username);
  return claim().catch((error: unknown) => {
    const code =
      error instanceof Prisma.PrismaClientKnownRequestError && error.code;
    if (code === "P2002") return "already";
    // Their data was deleted a moment ago: once more, as after the deletion.
    if (code === "P2003" || code === "P2025") return claim();
    throw error;
  });
}

async function tryToClaim(
  question: Pick<DailyQuestion, "id" | "date">,
  discordId: string,
  username: string,
): Promise<ClaimResult> {
  if (await isOptedOut(discordId)) return "untracked";
  if (!(await isOpen(question))) return "closed";

  await ensureUser(discordId, username);
  const user = await db.user.findUniqueOrThrow({ where: { discordId } });
  const answer = { userId: user.id, questionId: question.id };
  // Most messages in the thread come from people who have already answered.
  const answered = await db.dailyParticipation.findUnique({
    where: { userId_questionId: answer },
  });
  if (answered) return "already";
  await db.dailyParticipation.create({
    data: { ...answer, response: "", createdAt: new Date() },
  });
  return "claimed";
}

/**
 * Records that a member answered the question whose message or thread this is.
 * Returns true only for their first answer to that question.
 */
export async function claimDailyAnswer(input: {
  discordId: string;
  username: string;
  channelId: string;
  /** Message being replied to, if any. */
  referenceId: string | null;
}): Promise<boolean> {
  const question = await db.dailyQuestion.findFirst({
    where: {
      date: { gte: dayKeyToDate(addDays(dayKey(), -LATEST_OPEN_DAYS)) },
      OR: [
        { threadId: input.channelId },
        ...(input.referenceId ? [{ messageId: input.referenceId }] : []),
      ],
    },
    select: { id: true, date: true },
  });
  if (!question) return false;
  const result = await claimAnswer(question, input.discordId, input.username);
  return result === "claimed";
}
