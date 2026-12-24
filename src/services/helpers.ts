import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} from "discord.js";
import type { Client, GuildTextBasedChannel } from "discord.js";
import type { Prisma } from "@prisma/client";
import { answers, findAnswer, whoMayHaveAnswered } from "./answers.js";
import { db, VISIBLE_MEMBER } from "./database.js";
import { findIntros, noteMemberPost } from "./memberPosts.js";
import { getLang } from "./settings.js";
import { NO_TOPIC, sameQuestion } from "./waitingMessages.js";
import {
  chooseHelpers,
  parseTopics,
  TOPIC_EMOJI,
} from "../domain/helpTopics.js";
import type { Helper, HelpTopic } from "../domain/helpTopics.js";
import { tHelpers } from "../i18n/helpers.js";
import type { Lang } from "../i18n/translate.js";
import { logger } from "../utils/logger.js";
import { wasNotSent } from "../utils/outage.js";
import { dayKey, localHour, weekdayIndex } from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Most questions are answered by then without anyone being asked. */
const MIN_WAIT_MS = HOUR_MS;
const MAX_WAIT_MS = 2 * DAY_MS;
/** Someone who offered help and then went quiet should not be called back. */
const RECENTLY_ACTIVE_MS = 14 * DAY_MS;

/**
 * After this many calls without answering anyone, a helper is asked once a week.
 * They may be busy, and a call that is ignored helps nobody. Two are asked at a
 * time, so one or two without an answer say little.
 */
const MISSED_CALLS = 4;
const PAUSE_MS = 7 * DAY_MS;

const DAY_STARTS_AT = 9;
const WEEKEND_STARTS_AT = 11;
const DAY_ENDS_AT = 22;

export function topicLabel(topic: HelpTopic, lang: Lang): string {
  return `${TOPIC_EMOJI[topic]} ${tHelpers(lang, `topic_${topic}`)}`;
}

type Question = Prisma.WaitingMessageGetPayload<{
  include: { user: { select: { discordId: true } } };
}>;

/** Null when nobody can or should write there any more. */
async function findChannel(
  client: Client,
  channelId: string,
): Promise<GuildTextBasedChannel | null> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return null;
  if (channel.isThread() && (channel.archived || channel.locked)) return null;
  return channel;
}

/** Members who offered help and are still around. */
const offersHelp = () => ({
  ...VISIBLE_MEMBER,
  helpTopics: { not: null },
  lastActive: { gte: new Date(Date.now() - RECENTLY_ACTIVE_MS) },
});

/** Members who offered help, were not asked lately and can read the channel. */
async function availableHelpers(
  channel: GuildTextBasedChannel,
  authorId: string,
): Promise<(Helper & { discordId: string })[]> {
  const now = Date.now();
  const users = await db.user.findMany({
    where: {
      ...offersHelp(),
      id: { not: authorId },
      OR: [
        { helpAskedAt: null },
        {
          helpAskedAt: { lte: new Date(now - DAY_MS) },
          helpMissed: { lt: MISSED_CALLS },
        },
        { helpAskedAt: { lte: new Date(now - PAUSE_MS) } },
      ],
    },
    select: { id: true, discordId: true, helpTopics: true, helpAskedAt: true },
  });
  return users
    .filter(({ discordId }) => {
      const member = channel.guild.members.cache.get(discordId);
      return (
        member &&
        channel.permissionsFor(member).has(PermissionFlagsBits.ViewChannel)
      );
    })
    .map(({ helpTopics, helpAskedAt, ...user }) => ({
      ...user,
      topics: parseTopics(helpTopics),
      askedAt: helpAskedAt,
    }));
}

/** Which of these topics nobody who is still around has offered to help with. */
export async function topicsWithoutHelper(
  topics: readonly HelpTopic[],
): Promise<HelpTopic[]> {
  const helpers = await db.user.findMany({
    where: offersHelp(),
    select: { helpTopics: true },
  });
  const covered = new Set(
    helpers.flatMap(({ helpTopics }) => parseTopics(helpTopics)),
  );
  return [...new Set(topics)].filter((topic) => !covered.has(topic));
}

/** Whoever answers people again is asked as often as before. */
export async function noteHelperAnswered(discordId: string): Promise<void> {
  await db.user.updateMany({
    where: { discordId, helpMissed: { gt: 0 } },
    data: { helpMissed: 0 },
  });
}

async function askHelpers(
  client: Client,
  question: Question,
  isIntro: boolean,
): Promise<void> {
  const channel = await findChannel(client, question.channelId);
  if (!channel) return;
  const topics = parseTopics(question.topics);
  const available = await availableHelpers(channel, question.userId);
  // Tried again later: someone may offer help or be free tomorrow.
  if (chooseHelpers(topics, available).length === 0) return;

  const { messageId, channelId, userId, user } = question;
  const { discordId } = user;
  if (await findAnswer(channel, { messageId, discordId }, answers)) {
    await db.waitingMessage.deleteMany({ where: sameQuestion(question) });
    return;
  }
  const answered = await whoMayHaveAnswered(channel, { messageId, discordId });
  const others = chooseHelpers(
    topics,
    available.filter((helper) => !answered.has(helper.discordId)),
  );
  // Nobody else: they may as well have talked about something else.
  const isUnsure = others.length === 0;
  const chosen = isUnsure ? chooseHelpers(topics, available) : others;
  const sharedBy = (people: typeof chosen) =>
    topics.filter((topic) => people.every((one) => one.topics.includes(topic)));
  // An introduction is about what they have in common, so all of them must.
  const helpers =
    isIntro && sharedBy(chosen).length === 0 ? chosen.slice(0, 1) : chosen;
  const named = isIntro ? sharedBy(helpers) : topics;
  const askedAt = new Date();
  // With the earlier parts of a question that was split over several messages.
  const claimed = await db.waitingMessage.updateMany({
    where: { channelId, userId, askedAt: null, talkedAt: null },
    data: { askedAt },
  });
  if (claimed.count === 0) return;

  const lang = await getLang();
  const joinButton = new ButtonBuilder()
    .setCustomId("prefs:open")
    .setLabel(tHelpers(lang, "join"))
    .setStyle(ButtonStyle.Secondary);
  const call = {
    content: tHelpers(
      lang,
      isIntro ? "ask_intro" : isUnsure ? "ask_unsure" : "ask",
      {
        user: `<@${user.discordId}>`,
        helpers: helpers.map(({ discordId }) => `<@${discordId}>`).join(", "),
        topics: named.map((topic) => topicLabel(topic, lang)).join(", "),
      },
    ),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(joinButton),
    ],
    reply: { messageReference: messageId, failIfNotExists: true },
    allowedMentions: {
      users: helpers.map(({ discordId }) => discordId),
      repliedUser: false,
    },
  };
  const { id } = await channel.send(call).catch(async (error: unknown) => {
    if (wasNotSent(error)) {
      await db.waitingMessage.updateMany({
        where: { channelId, userId, askedAt },
        data: { askedAt: null },
      });
    }
    throw error;
  });
  // Helpers may reply to this message instead of the question.
  await noteMemberPost(user.discordId, id, "question", {
    messageId,
    channelId,
  });
  await db.user.updateMany({
    where: { id: { in: helpers.map(({ id }) => id) } },
    data: { helpAskedAt: askedAt, helpMissed: { increment: 1 } },
  });
}

/**
 * The latest question of each member in each channel, once it is due.
 * Introductions come first: a first answer decides whether someone stays.
 */
async function dueQuestions(): Promise<
  { question: Question; isIntro: boolean }[]
> {
  const now = Date.now();
  const questions = await db.waitingMessage.findMany({
    where: {
      // Not null: a question. Not empty: on a topic.
      topics: { not: null, notIn: [NO_TOPIC] },
      askedAt: null,
      talkedAt: null,
      createdAt: { gte: new Date(now - MAX_WAIT_MS) },
      user: VISIBLE_MEMBER,
    },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { discordId: true } } },
  });
  const latest = new Map(
    questions.map((question) => [
      `${question.userId}:${question.channelId}`,
      question,
    ]),
  );
  const due = [...latest.values()].filter(
    ({ createdAt }) => now - createdAt.getTime() >= MIN_WAIT_MS,
  );
  const [intros, reminded] = await Promise.all([
    findIntros(due),
    // The greeters were just told that they will not be reminded again.
    db.newcomerWatch.findMany({
      where: {
        messageId: { in: due.map(({ messageId }) => messageId) },
        remindedAt: { not: null },
      },
    }),
  ]);
  return due
    .filter(
      ({ messageId }) =>
        !reminded.some((watch) => watch.messageId === messageId),
    )
    .map((question) => ({ question, isIntro: intros.has(question.messageId) }))
    .sort((a, b) => Number(b.isIntro) - Number(a.isIntro));
}

/** Passes unanswered questions on to members who offered to help. */
export async function askAboutWaitingQuestions(client: Client): Promise<void> {
  const hour = localHour();
  const isWeekend = weekdayIndex(dayKey()) >= 5;
  const start = isWeekend ? WEEKEND_STARTS_AT : DAY_STARTS_AT;
  if (hour < start || hour >= DAY_ENDS_AT) return;
  for (const { question, isIntro } of await dueQuestions()) {
    try {
      await askHelpers(client, question, isIntro);
    } catch (error) {
      logger.warn("Could not ask helpers", {
        error: errorText(error),
      });
    }
  }
}
