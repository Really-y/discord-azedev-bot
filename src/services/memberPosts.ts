import type { Prisma } from "@prisma/client";
import { db } from "./database.js";

/**
 * What a post by the bot stands for: an introduction or a daily answer that it
 * posted for the member, its call for help with their question, its alert about
 * a newcomer, or a notice about something they wrote.
 */
export type PostKind = "intro" | "answer" | "question" | "alert" | "message";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 30 * DAY_MS;
/** No longer than the list of unanswered messages itself. */
const KEEP_CALLS_MS = 7 * DAY_MS;

/** Remembers whose post this is. Does nothing for members who opted out. */
export async function noteMemberPost(
  discordId: string,
  messageId: string,
  kind: PostKind,
  /** For a call to others: the message they should answer. */
  call?: { messageId: string; channelId: string },
): Promise<void> {
  const user = await db.user.findFirst({
    where: { discordId, trackingOptOut: false },
    select: { id: true },
  });
  if (!user) return;
  await db.memberPost.create({
    data: {
      messageId,
      kind,
      userId: user.id,
      createdAt: new Date(),
      callFor: call?.messageId,
      channelId: call?.channelId,
    },
  });
}

export async function findMemberPost(messageId: string): Promise<{
  discordId: string;
  kind: PostKind;
  /** For a call that is still open: the message it is about. */
  callFor: string | null;
} | null> {
  const post = await db.memberPost.findUnique({
    where: { messageId },
    select: {
      kind: true,
      callFor: true,
      user: { select: { discordId: true } },
    },
  });
  return (
    post && {
      discordId: post.user.discordId,
      kind: post.kind as PostKind,
      callFor: post.callFor,
    }
  );
}

/** Which of these messages are introductions that the bot posted. */
export async function findIntros(
  messages: readonly { messageId: string }[],
): Promise<Set<string>> {
  const posts = await db.memberPost.findMany({
    where: {
      kind: "intro",
      messageId: { in: messages.map(({ messageId }) => messageId) },
    },
  });
  return new Set(posts.map(({ messageId }) => messageId));
}

/** True for exactly one caller: the one with the first reply. */
export async function claimPostReply(messageId: string): Promise<boolean> {
  const { count } = await db.memberPost.updateMany({
    where: { messageId, repliedAt: null },
    data: { repliedAt: new Date() },
  });
  return count === 1;
}

/**
 * Forgets which messages these calls were about. Replies to the call itself
 * still reach the member.
 */
export async function forgetCalls(
  where: Prisma.MemberPostWhereInput,
): Promise<void> {
  await db.memberPost.updateMany({
    where: { ...where, NOT: { callFor: null } },
    data: { callFor: null, channelId: null },
  });
}

/** Replies this late are rare, and nobody waits for them any more. */
export async function forgetOldPosts(): Promise<void> {
  await forgetCalls({
    createdAt: { lt: new Date(Date.now() - KEEP_CALLS_MS) },
  });
  await db.memberPost.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } },
  });
}
