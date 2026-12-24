import { MessageReferenceType } from "discord.js";
import type { Message } from "discord.js";
import { db } from "./database.js";
import {
  claimPostReply,
  findMemberPost,
  noteMemberPost,
} from "./memberPosts.js";
import type { PostKind } from "./memberPosts.js";
import { recordReply } from "./newcomers.js";
import { getLang } from "./settings.js";
import { tReplies } from "../i18n/replies.js";
import { logger } from "../utils/logger.js";

export interface ReplyTarget {
  discordId: string;
  /** "own" for a message the member sent themselves. */
  via: "own" | "welcome" | PostKind;
  /** For a reply to the bot's call: the message the call was about. */
  callFor?: string | null;
}

/** Members told about a reply to their welcome message since the last start. */
const toldAboutWelcome = new Set<string>();

/** The member greeted in one of the bot's welcome messages. */
function welcomedMember(original: Message): string | null {
  const isWelcome = JSON.stringify(original.components).includes(
    "welcome:intro",
  );
  return isWelcome ? (/<@(\d+)>/.exec(original.content)?.[1] ?? null) : null;
}

/** Whom a message the bot posted stands for. */
async function behindBot(
  message: Message,
  originalId: string,
): Promise<ReplyTarget | null> {
  const post = await findMemberPost(originalId);
  if (post) {
    const { discordId, kind, callFor } = post;
    return { discordId, via: kind, callFor };
  }
  const original = await message.fetchReference().catch(() => null);
  if (!original || original.author.id !== message.client.user.id) return null;
  const welcomed = welcomedMember(original);
  return welcomed ? { discordId: welcomed, via: "welcome" } : null;
}

/** The message this one replies to. A forward has a reference too. */
export function repliedMessageId(message: Message): string | null {
  const { reference } = message;
  if (!reference || reference.type === MessageReferenceType.Forward)
    return null;
  return reference.messageId ?? null;
}

/** The human being replied to, or null. */
export async function replyTarget(
  message: Message,
): Promise<ReplyTarget | null> {
  const originalId = repliedMessageId(message);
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

async function needsNotice(
  { discordId, via }: ReplyTarget,
  originalId: string,
): Promise<boolean> {
  if (via === "own") return false;
  const user = await db.user.findUnique({
    where: { discordId },
    select: { trackingOptOut: true, leftAt: true },
  });
  if (user?.trackingOptOut || user?.leftAt) return false;
  if (via !== "welcome") return claimPostReply(originalId);
  if (toldAboutWelcome.has(discordId)) return false;
  toldAboutWelcome.add(discordId);
  return true;
}

/**
 * Discord notifies the bot, not the member, about a reply to something it
 * posted for them. Without this the first answer a newcomer gets would go
 * unnoticed. Later replies are not announced. A newcomer counts as answered
 * whichever of their messages was replied to.
 */
export async function passOnReply(
  message: Message,
  target: ReplyTarget,
): Promise<void> {
  await recordReply(target.discordId);
  const originalId = repliedMessageId(message) ?? "";
  if (!(await needsNotice(target, originalId)) || target.via === "own") return;
  try {
    const post = await findMemberPost(originalId);
    const isIntro =
      post?.callFor && (await findMemberPost(post.callFor))?.kind === "intro";
    const notice = await message.reply({
      content: tReplies(await getLang(), isIntro ? "intro" : target.via, {
        user: `<@${target.discordId}>`,
        replier: `<@${message.author.id}>`,
      }),
      allowedMentions: { users: [target.discordId], repliedUser: false },
    });
    // The member may well answer by replying to the notice.
    await noteMemberPost(message.author.id, notice.id, "message");
  } catch (error) {
    logger.warn("Could not pass on a reply", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
