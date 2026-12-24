import { db } from "./database.js";

/**
 * What a post by the bot stands for: an introduction or a daily answer that it
 * posted for the member, its call for help with their question, its alert about
 * a newcomer, or a notice about something they wrote.
 */
export type PostKind = "intro" | "answer" | "question" | "alert" | "message";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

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

export async function findMemberPost(
  messageId: string,
): Promise<{ discordId: string; kind: PostKind } | null> {
  const post = await db.memberPost.findUnique({
    where: { messageId },
    select: { kind: true, user: { select: { discordId: true } } },
  });
  return (
    post && { discordId: post.user.discordId, kind: post.kind as PostKind }
  );
}

/** True for exactly one caller: the one with the first reply. */
export async function claimPostReply(messageId: string): Promise<boolean> {
  const { count } = await db.memberPost.updateMany({
    where: { messageId, repliedAt: null },
    data: { repliedAt: new Date() },
  });
  return count === 1;
}

/** Replies this late are rare, and nobody waits for them any more. */
export async function forgetOldPosts(): Promise<void> {
  await db.memberPost.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } },
  });
}
