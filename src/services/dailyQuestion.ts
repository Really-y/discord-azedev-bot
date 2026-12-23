import { randomUUID } from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type {
  Client,
  EmbedBuilder,
  Message,
  SendableChannels,
} from "discord.js";
import { Prisma } from "@prisma/client";
import type { DailyQuestion } from "@prisma/client";
import { generateDailyQuestion } from "./ai.js";
import { db } from "./database.js";
import { ensureUser } from "./points.js";
import { isOptedOut } from "./progress.js";
import { getChannelIds, getLang, getPingRoleId } from "./settings.js";
import {
  cleanQuestion,
  isLightDay,
  pickFallback,
  topicForDay,
} from "../domain/dailyTopics.js";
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

/** Questions sent to the AI as "do not repeat". */
const RECENT_FOR_AI = 14;
/** Questions checked so that a fallback is not repeated. */
const RECENT_FOR_FALLBACK = 60;

/** Local hours in which a missed question is still worth posting. */
const CATCH_UP_HOURS = { from: 10, until: 20 };

/**
 * A question is current until the next one arrives, so yesterday's still
 * counts. Older ones do not: answering the whole archive would be farming.
 */
const ANSWER_WINDOW_DAYS = 1;

const THREAD_NAME_LIMIT = 100;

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

async function fetchSendable(
  client: Client,
  channelId: string | null,
): Promise<SendableChannels | null> {
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  return channel?.isSendable() ? channel : null;
}

async function chooseQuestion(
  lang: Lang,
  day: string,
): Promise<{ question: string; createdBy: string }> {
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
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Removes a question from the channel. A thread people wrote in is kept. */
async function removePost(
  client: Client,
  post: Pick<DailyQuestion, "channelId" | "messageId" | "threadId">,
): Promise<void> {
  try {
    if (post.threadId) {
      const thread = await client.channels
        .fetch(post.threadId)
        .catch(() => null);
      if (thread?.isThread() && thread.messageCount === 0) {
        await thread.delete();
      }
    }
    const channel = await fetchSendable(client, post.channelId);
    if (channel && post.messageId) {
      await channel.messages.delete(post.messageId);
    }
  } catch (error) {
    logger.warn("Daily question: could not remove a replaced question", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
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
 * True when nobody answered yesterday's question before today. It then stays
 * open another day, because a row of unanswered questions makes a channel look
 * empty. The day after that a new one is posted in any case.
 */
async function wasIgnoredYesterday(day: string): Promise<boolean> {
  const yesterday = await db.dailyQuestion.findUnique({
    where: { date: dayKeyToDate(addDays(day, -1)) },
    select: { messageId: true, participations: { select: { createdAt: true } } },
  });
  if (!yesterday?.messageId) return false;
  return yesterday.participations.every(
    ({ createdAt }) => dayKey(createdAt) === day,
  );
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
  if (!replace && (await wasIgnoredYesterday(day))) {
    return { status: "still_open" };
  }
  if (existing && existing._count.participations > 0) {
    return { status: "has_answers" };
  }

  const { dailyQuestion: channelId } = await getChannelIds();
  const channel = await fetchSendable(client, channelId);
  if (!channel) return { status: "no_channel" };

  const [lang, pingRoleId] = await Promise.all([getLang(), getPingRoleId()]);
  const { question, createdBy } = await chooseQuestion(lang, day);
  // A new ID even when replacing, so buttons on the old message stop working.
  const id = randomUUID();
  // A replacement does not notify people a second time.
  const ping = pingRoleId && !existing?.messageId ? pingRoleId : null;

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
      error: error instanceof Error ? error.message : String(error),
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
  logger.info("Daily question posted", { day, createdBy });
  return {
    status: "posted",
    question: await db.dailyQuestion.findUniqueOrThrow({ where: { id } }),
  };
}

/** Posts today's question if it was missed and the day is not over yet. */
export async function catchUpDailyQuestion(client: Client): Promise<void> {
  const hour = localHour();
  if (hour < CATCH_UP_HOURS.from || hour >= CATCH_UP_HOURS.until) return;
  const { status } = await postDailyQuestion(client);
  if (status === "no_channel") {
    logger.warn("Daily question: channel is not set or not reachable");
  }
}

/** The newest question that can still be answered. */
export function getOpenQuestion(): Promise<DailyQuestion | null> {
  return db.dailyQuestion.findFirst({
    where: {
      date: { gte: dayKeyToDate(addDays(dayKey(), -ANSWER_WINDOW_DAYS)) },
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

/** Whether answers to the question still count and are posted by the bot. */
export function isOpen(question: Pick<DailyQuestion, "date">): boolean {
  // `date` is UTC midnight of a day key, so its UTC date is that key.
  const day = question.date.toISOString().slice(0, 10);
  return daysBetween(day, dayKey()) <= ANSWER_WINDOW_DAYS;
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

/**
 * Posts an answer written in the modal where everyone can discuss it. Returns
 * the channel it went to, or null when the bot cannot write anywhere.
 */
export async function postAnswer(
  client: Client,
  question: DailyQuestion,
  discordId: string,
  text: string,
): Promise<string | null> {
  const lang = await getLang();
  const payload = {
    content: `<@${discordId}>`,
    embeds: [infoEmbed(tDaily(lang, "answer_title"), exposeLinks(text))],
    allowedMentions: { parse: [] },
  };
  for (const channelId of [question.threadId, question.channelId]) {
    const channel = await fetchSendable(client, channelId);
    if (!channel) continue;
    const reply =
      channelId === question.channelId && question.messageId
        ? {
            messageReference: question.messageId,
            failIfNotExists: false,
          }
        : undefined;
    try {
      await channel.send({ ...payload, reply });
      return channel.id;
    } catch (error) {
      logger.warn("Daily question: could not post an answer", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return null;
}

/**
 * Whose answer a message from `postAnswer` holds. Its content is one mention
 * and nothing else, unlike every other message of the bot.
 */
export function answerAuthor(content: string): string | null {
  return /^<@(\d+)>$/.exec(content)?.[1] ?? null;
}

/** True for the first reply to an answer posted in this channel or thread. */
export async function claimAnswerReply(
  discordId: string,
  channelId: string,
): Promise<boolean> {
  const { count } = await db.dailyParticipation.updateMany({
    where: {
      user: { discordId },
      question: { OR: [{ threadId: channelId }, { channelId }] },
      repliedAt: null,
    },
    data: { repliedAt: new Date() },
  });
  return count > 0;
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
  if (await isOptedOut(discordId)) return "untracked";
  if (!isOpen(question)) return "closed";

  await ensureUser(discordId, username);
  const user = await db.user.findUniqueOrThrow({ where: { discordId } });
  const answer = { userId: user.id, questionId: question.id };
  // Most messages in the thread come from people who have already answered.
  const answered = await db.dailyParticipation.findUnique({
    where: { userId_questionId: answer },
  });
  if (answered) return "already";
  try {
    await db.dailyParticipation.create({ data: { ...answer, response: "", createdAt: new Date() },
    });
    return "claimed";
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return "already";
    }
    throw error;
  }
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
      date: { gte: dayKeyToDate(addDays(dayKey(), -ANSWER_WINDOW_DAYS)) },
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
