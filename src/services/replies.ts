import type { Message } from "discord.js";
import { answerAuthor, claimAnswerReply } from "./dailyQuestion.js";
import { claimFirstReply, newcomerForMessage } from "./newcomers.js";
import { isOptedOut } from "./progress.js";
import { getLang } from "./settings.js";
import { tReplies } from "../i18n/replies.js";
import { logger } from "../utils/logger.js";

export interface ReplyTarget {
  discordId: string;
  /** "own" for a message the member sent themselves. */
  via: "own" | "intro" | "answer" | "welcome";
}

/** Members told about a reply to their welcome message since the last start. */
const toldAboutWelcome = new Set<string>();

/** The member greeted in one of the bot's welcome messages. */
function welcomedMember(original: Message): string | null {
  const isWelcome = JSON.stringify(original.components).includes(
    "welcome:intro",
  );
  return isWelcome
    ? (/<@(\d+)>/.exec(original.content)?.[1] ?? null)
    : null;
}

/** Whom a message the bot posted stands for. */
async function behindBot(
  message: Message,
  originalId: string,
): Promise<ReplyTarget | null> {
  const newcomer = await newcomerForMessage(originalId);
  if (newcomer) return { discordId: newcomer, via: "intro" };
  const original = await message.fetchReference().catch(() => null);
  if (!original || original.author.id !== message.client.user.id) return null;
  const author = answerAuthor(original.content);
  if (author) return { discordId: author, via: "answer" };
  const welcomed = welcomedMember(original);
  return welcomed ? { discordId: welcomed, via: "welcome" } : null;
}

/** The human being replied to, or null. */
export async function replyTarget(
  message: Message,
): Promise<ReplyTarget | null> {
  const originalId = message.reference?.messageId;
  if (!originalId) return null;
  const author =
    message.mentions.repliedUser ??
    (await message.fetchReference().catch(() => null))?.author;
  if (!author) return null;
  const target: ReplyTarget | null = author.bot
    ? await behindBot(message, originalId)
    : { discordId: author.id, via: "own" };
  return target?.discordId === message.author.id ? null : target;
}

async function isFirstReply(
  { discordId, via }: ReplyTarget,
  channelId: string,
): Promise<boolean> {
  const firstToNewcomer = await claimFirstReply(discordId);
  if (via === "intro") return firstToNewcomer;
  if (via === "answer") return claimAnswerReply(discordId, channelId);
  if (via === "own" || toldAboutWelcome.has(discordId)) return false;
  toldAboutWelcome.add(discordId);
  return !(await isOptedOut(discordId));
}

/**
 * Discord notifies the bot, not the member, about a reply to something it
 * posted for them. Without this the first answer a newcomer gets would go
 * unnoticed. Later replies are not announced.
 */
export async function passOnReply(
  message: Message,
  target: ReplyTarget,
): Promise<void> {
  if (!(await isFirstReply(target, message.channelId))) return;
  if (target.via === "own") return;
  try {
    await message.reply({
      content: tReplies(await getLang(), target.via, {
        user: `<@${target.discordId}>`,
        replier: `<@${message.author.id}>`,
      }),
      allowedMentions: { users: [target.discordId], repliedUser: false },
    });
  } catch (error) {
    logger.warn("Could not pass on a reply", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
