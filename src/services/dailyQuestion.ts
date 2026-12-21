import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  TextChannel,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type { Client, Message } from "discord.js";
import { db } from "./database";
import { generateDailyQuestion } from "./ai";
import { awardPoints, ensureUser } from "./points";
import { awardDailyParticipationXp, syncRoles, type XpResult } from "./gamification";
import { getChannelIds, getPingRoleId } from "./settings";
import { dailyQuestionEmbed } from "../utils/embedBuilder";
import { logger } from "../utils/logger";
import {
  DAILY_ANSWER_MIN_LENGTH,
  DAILY_PARTICIPATION_POINTS,
  FALLBACK_DAILY_QUESTIONS,
} from "../utils/constants";
import { formatDayKey, localDayKey } from "../utils/time";

export const PING_TOGGLE_BUTTON_ID = "daily_ping_toggle";

export async function getTodayQuestion() {
  return db.dailyQuestion.findUnique({ where: { date: localDayKey() } });
}

async function pickQuestion(): Promise<{ question: string; createdBy: string }> {
  const recent = await db.dailyQuestion.findMany({
    orderBy: { date: "desc" },
    take: 14,
    select: { question: true },
  });
  const ai = await generateDailyQuestion(recent.map((q) => q.question));
  if (ai) return { question: ai, createdBy: "AI" };

  logger.warn("dailyQuestion: AI unavailable, using fallback");
  const used = new Set(recent.map((q) => q.question));
  const unused = FALLBACK_DAILY_QUESTIONS.filter((q) => !used.has(q));
  const pool = unused.length > 0 ? unused : FALLBACK_DAILY_QUESTIONS;
  return { question: pool[Math.floor(Math.random() * pool.length)], createdBy: "AI-fallback" };
}

export type PostResult =
  | { status: "posted"; question: string; channelId: string | null }
  | { status: "exists"; question: string };

/**
 * Creates today's question (unless one exists, or `replace` is set) and posts it
 * to the configured channel with a discussion thread. Used by both the cron job
 * and the admin `/daily trigger` command so they behave identically.
 */
export async function createAndPostDailyQuestion(
  client: Client,
  options: { replace?: boolean; createdBy?: string } = {},
): Promise<PostResult> {
  const dayKey = localDayKey();
  const existing = await db.dailyQuestion.findUnique({ where: { date: dayKey } });

  if (existing && !options.replace) {
    return { status: "exists", question: existing.question };
  }

  const picked = await pickQuestion();

  const created = await db.$transaction(async (tx) => {
    if (existing) {
      // Participations reference the question; remove them first so the delete can't fail.
      await tx.dailyParticipation.deleteMany({ where: { questionId: existing.id } });
      await tx.dailyQuestion.delete({ where: { id: existing.id } });
    }
    return tx.dailyQuestion.create({
      data: {
        question: picked.question,
        date: dayKey,
        createdBy: options.createdBy ? `${picked.createdBy}:${options.createdBy}` : picked.createdBy,
      },
    });
  });

  const { dailyQuestion: channelId } = await getChannelIds();
  if (!channelId) {
    logger.warn("dailyQuestion: no channel configured — question saved but not posted");
    return { status: "posted", question: created.question, channelId: null };
  }

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !(channel instanceof TextChannel)) {
    logger.warn("dailyQuestion: channel not found or not a text channel");
    return { status: "posted", question: created.question, channelId: null };
  }

  const pingRoleId = await getPingRoleId();
  const components = pingRoleId
    ? [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(PING_TOGGLE_BUTTON_ID)
            .setLabel("Gündəlik bildirişi aç / bağla")
            .setEmoji("🔔")
            .setStyle(ButtonStyle.Secondary),
        ),
      ]
    : [];

  const sent = await channel.send({
    content: pingRoleId ? `<@&${pingRoleId}>` : undefined,
    embeds: [dailyQuestionEmbed(created.question, created.date)],
    components,
    allowedMentions: { roles: pingRoleId ? [pingRoleId] : [] },
  });

  // A thread keeps answers together and makes other people's answers visible (social proof),
  // without flooding the main channel.
  await sent
    .startThread({
      name: `Cavablar — ${formatDayKey(created.date)}`,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
      reason: "Günün sualı üçün müzakirə",
    })
    .catch((error: unknown) => {
      logger.warn("dailyQuestion: could not create thread (missing permission?)", {
        error: error instanceof Error ? error.message : String(error),
      });
    });

  logger.info("dailyQuestion: posted to channel");
  return { status: "posted", question: created.question, channelId: channel.id };
}

/** True if the message was written in the daily question channel or one of its threads. */
async function isInDailyChannel(message: Message): Promise<boolean> {
  const { dailyQuestion: channelId } = await getChannelIds();
  if (!channelId) return false;
  if (message.channelId === channelId) return true;
  const ch = message.channel;
  return (
    (ch.type === ChannelType.PublicThread || ch.type === ChannelType.PrivateThread) &&
    ch.parentId === channelId
  );
}

/**
 * Rewards the first meaningful answer of the day. Returns the XP result when a
 * reward was granted, or null when the message doesn't count.
 * This fulfils the promise made in the question embed — previously answers earned nothing.
 */
export async function recordDailyAnswer(
  message: Message,
): Promise<(XpResult & { newRoleId: string | null }) | null> {
  if (!message.guild) return null;
  if (message.content.trim().length < DAILY_ANSWER_MIN_LENGTH) return null;
  if (!(await isInDailyChannel(message))) return null;

  const question = await getTodayQuestion();
  if (!question) return null;

  await ensureUser(message.author.id, message.author.username);
  const user = await db.user.findUnique({ where: { discordId: message.author.id } });
  if (!user) return null;

  const already = await db.dailyParticipation.findUnique({
    where: { userId_questionId: { userId: user.id, questionId: question.id } },
    select: { id: true },
  });
  if (already) return null;

  try {
    await db.dailyParticipation.create({
      data: {
        userId: user.id,
        questionId: question.id,
        response: message.content.slice(0, 2000),
      },
    });
  } catch {
    // Lost a race with a simultaneous message: already answered today, no second reward.
    return null;
  }

  await awardPoints(message.author.id, DAILY_PARTICIPATION_POINTS, "Günün sualına cavab", {
    type: "DAILY",
  });
  const xp = await awardDailyParticipationXp(message.author.id, message.author.username);
  const newRoleId = xp.leveledUp ? await syncRoles(message.guild, message.author.id, xp.newLevel) : null;
  return { ...xp, newRoleId };
}
