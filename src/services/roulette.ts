import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type {
  AnyThreadChannel,
  Client,
  SendableChannels,
  TextChannel,
} from "discord.js";
import type { Prisma } from "@prisma/client";
import { VISIBLE_MEMBER, db, readNote, writeNote } from "./database.js";
import { getChannelIds, getLang } from "./settings.js";
import { fetchSendable } from "./setup.js";
import { isNewcomer } from "../domain/newcomers.js";
import {
  matchFew,
  matchMembers,
  pickIcebreakers,
} from "../domain/coffeeMatching.js";
import type { CoffeeMember, PastPair } from "../domain/coffeeMatching.js";
import { ICEBREAKERS, tCoffee } from "../i18n/coffee.js";
import type { Lang } from "../i18n/translate.js";
import {
  COFFEE_REWARD,
  ROULETTE_ACTIVE_WINDOW_DAYS,
} from "../utils/constants.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";
import {
  addDays,
  dayKey,
  daysBetween,
  isoWeek,
  weekNumber,
  weekStart,
} from "../utils/time.js";
import { errorText } from "../utils/errorText.js";

export const CONFIRM_DAYS = 14;

const DAY_MS = 86_400_000;
/** Pairs older than this may meet again as if they were new. */
const HISTORY_WEEKS = 26;
/** Keeps a message under 2000 characters and 100 mentioned members. */
const PAIRS_PER_MESSAGE = 30;

/** With fewer members than this, new pairs run out within weeks. */
const SMALL_GROUP = 4;
/** How long a small group waits for a repeated pair or another invitation. */
const SMALL_GROUP_WEEKS = 4;
const INVITED_KEY = "LAST_RUN:coffeeInvite";

/**
 * `CoffeePair.threadId` also records how far a pair got, so an interrupted round
 * continues where it stopped: null is not listed yet, the channel's own ID is
 * listed but not notified, a thread's ID or NO_THREAD is done.
 */
const NO_THREAD = "none";

/** Members the roulette may pair or address. */
const AVAILABLE = { ...VISIBLE_MEMBER, coffeeOptIn: true } as const;

const MEMBER = {
  id: true,
  discordId: true,
  username: true,
  trackingOptOut: true,
  leftAt: true,
} as const;
const WITH_MEMBERS = {
  user1: { select: MEMBER },
  user2: { select: MEMBER },
} as const;

type PairWithMembers = Prisma.CoffeePairGetPayload<{
  include: typeof WITH_MEMBERS;
}>;

const mention = (discordId: string) => `<@${discordId}>`;

export function joinButton(lang: Lang): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId("coffee:join")
    .setLabel(tCoffee(lang, "button_join"))
    .setEmoji("☕")
    .setStyle(ButtonStyle.Primary);
}

export function leaveButton(lang: Lang): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId("coffee:leave")
    .setLabel(tCoffee(lang, "button_leave"))
    .setStyle(ButtonStyle.Secondary);
}

export function coffeeButtons(
  week: string,
  lang: Lang,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`coffee:done:${week}`)
      .setLabel(tCoffee(lang, "button_done"))
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    leaveButton(lang),
  );
}

/** Members who were around for the previous round but got no pair in it. */
async function findWaiting(
  members: readonly { id: string; coffeeJoinedAt: Date | null }[],
  lastRound: { at: Date; paired: ReadonlySet<string> } | null,
): Promise<Set<string>> {
  if (!lastRound) return new Set();
  const { at, paired } = lastRound;
  const lastDay = dayKey(at);
  const active = await db.dailyActivity.findMany({
    where: {
      day: {
        gte: addDays(lastDay, -ROULETTE_ACTIVE_WINDOW_DAYS),
        lte: lastDay,
      },
    },
    distinct: ["userId"],
    select: { userId: true },
  });
  const wasActive = new Set(active.map((row) => row.userId));
  return new Set(
    members
      .filter(
        ({ id, coffeeJoinedAt }) =>
          wasActive.has(id) &&
          !paired.has(id) &&
          (coffeeJoinedAt === null || coffeeJoinedAt <= at),
      )
      .map(({ id }) => id),
  );
}

/** Who takes part and has no pair in this week yet. */
const findAvailable = (week: string) =>
  db.user.findMany({
    where: {
      ...AVAILABLE,
      lastActive: {
        gte: new Date(Date.now() - ROULETTE_ACTIVE_WINDOW_DAYS * DAY_MS),
      },
      coffeePairsAsUser1: { none: { week } },
      coffeePairsAsUser2: { none: { week } },
    },
    select: {
      id: true,
      discordId: true,
      joinedAt: true,
      firstMessageAt: true,
      coffeeJoinedAt: true,
    },
  });

/**
 * Who was left over when these pairs were drawn, for when the bot stopped before
 * it could say so.
 */
async function findLeftOver(week: string): Promise<string | null> {
  const pair = await db.coffeePair.findFirst({ where: { week } });
  if (!pair) return null;
  const left = (await findAvailable(week)).filter(
    ({ coffeeJoinedAt }) => !coffeeJoinedAt || coffeeJoinedAt <= pair.pairedAt,
  );
  return left.length === 1 ? left[0].discordId : null;
}

/**
 * Pairs everyone eligible who has no pair in `week` yet, and stores the new
 * pairs in one transaction.
 * A small group gets no pair when all of them have met recently. Returns the
 * Discord ID of the member left over, if any.
 */
export async function createPairs(
  week: string,
  random: () => number = Math.random,
): Promise<{ created: number; sittingOut: string | null }> {
  const now = Date.now();
  const thisWeek = weekStart(dayKey());
  const users = await findAvailable(week);
  if (users.length < 2) return { created: 0, sittingOut: null };

  const history = await db.coffeePair.findMany({
    where: { pairedAt: { gte: new Date(now - HISTORY_WEEKS * 7 * DAY_MS) } },
    orderBy: { pairedAt: "desc" },
    select: { user1Id: true, user2Id: true, pairedAt: true, week: true },
  });
  const last = history[0];
  const waiting = await findWaiting(
    users,
    last
      ? {
          at: last.pairedAt,
          paired: new Set(
            history
              .filter((pair) => pair.week === last.week)
              .flatMap((pair) => [pair.user1Id, pair.user2Id]),
          ),
        }
      : null,
  );

  const members = users.map((user): CoffeeMember => ({
    id: user.id,
    isNewcomer: isNewcomer(user),
    waiting: waiting.has(user.id),
  }));
  const past = history.map((pair): PastPair => ({
    a: pair.user1Id,
    b: pair.user2Id,
    weeksAgo: daysBetween(weekStart(dayKey(pair.pairedAt)), thisWeek) / 7,
  }));
  const { pairs, sittingOut } =
    members.length < SMALL_GROUP
      ? matchFew(members, past, SMALL_GROUP_WEEKS, random)
      : matchMembers(members, past, random);
  if (pairs.length === 0) return { created: 0, sittingOut: null };
  const pairedAt = new Date(now);
  await db.coffeePair.createMany({
    data: pairs.map(([user1Id, user2Id]) => ({
      user1Id,
      user2Id,
      week,
      pairedAt,
    })),
  });
  logger.info(`Coffee roulette: ${pairs.length} pairs for ${week}`);
  return {
    created: pairs.length,
    sittingOut: users.find((user) => user.id === sittingOut)?.discordId ?? null,
  };
}

const pairLine = ({ user1, user2 }: PairWithMembers) =>
  `☕ ${mention(user1.discordId)} + ${mention(user2.discordId)}`;

/** This week's pairs that got as far as `threadId`, in message-sized groups. */
async function pairsAt(
  week: string,
  threadId: string | null,
): Promise<PairWithMembers[][]> {
  const pairs = await db.coffeePair.findMany({
    where: { week, threadId },
    include: WITH_MEMBERS,
  });
  const groups: PairWithMembers[][] = [];
  for (let i = 0; i < pairs.length; i += PAIRS_PER_MESSAGE) {
    groups.push(pairs.slice(i, i + PAIRS_PER_MESSAGE));
  }
  return groups;
}

async function markPairs(
  pairs: readonly PairWithMembers[],
  threadId: string,
): Promise<void> {
  await db.coffeePair.updateMany({
    where: { id: { in: pairs.map((pair) => pair.id) } },
    data: { threadId },
  });
}

/**
 * Lists the pairs in the channel. Each pair is notified separately; this is the
 * only message for whoever is left over.
 */
async function announcePairs(
  channel: SendableChannels,
  week: string,
  lang: Lang,
  sittingOut: string | null,
  kind: "announce" | "late" = "announce",
): Promise<void> {
  const groups = await pairsAt(week, null);
  for (const [i, pairs] of groups.entries()) {
    const lines = pairs.map(pairLine);
    const leftOver = i === groups.length - 1 ? sittingOut : null;
    if (leftOver) {
      lines.push(
        "",
        tCoffee(lang, kind === "late" ? "sitting_out_late" : "sitting_out", {
          user: mention(leftOver),
        }),
      );
    }
    await channel.send({
      content: lines.join("\n"),
      embeds:
        i === 0
          ? [
              brandEmbed(
                tCoffee(lang, `${kind}_title`),
                tCoffee(lang, `${kind}_body`),
              ),
            ]
          : [],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          joinButton(lang),
          leaveButton(lang),
        ),
      ],
      allowedMentions: { parse: [], users: leftOver ? [leftOver] : [] },
    });
    await markPairs(pairs, channel.id);
  }
}

function startersText(lang: Lang): string {
  return pickIcebreakers(ICEBREAKERS[lang], weekNumber(dayKey()))
    .map((question, index) => `**${index + 1}.** ${question}`)
    .join("\n");
}

async function openThread(
  channel: SendableChannels,
  { id, user1, user2 }: PairWithMembers,
  week: string,
  lang: Lang,
): Promise<void> {
  const thread = await (channel as TextChannel).threads.create({
    name: tCoffee(lang, "thread_name", { week }),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
  });
  // Being added may be silent, so the greeting is what notifies them. A thread
  // that one of them cannot see is no use: they then meet in the channel.
  try {
    await thread.members.add(user1.discordId);
    await thread.members.add(user2.discordId);
  } catch (error) {
    await thread.delete().catch(() => undefined);
    throw error;
  }
  await thread.send({
    content: tCoffee(lang, "thread_hello", {
      user1: mention(user1.discordId),
      user2: mention(user2.discordId),
    }),
    embeds: [
      infoEmbed(
        tCoffee(lang, "starters_title"),
        tCoffee(lang, "thread_body", {
          questions: startersText(lang),
          ...COFFEE_REWARD,
        }),
      ),
    ],
    components: [coffeeButtons(week, lang)],
    allowedMentions: { users: [user1.discordId, user2.discordId] },
  });
  await db.coffeePair.update({
    where: { id },
    data: { threadId: thread.id },
  });
}

/**
 * Notifies every listed pair exactly once: in a private thread, or in the
 * channel when Discord refuses the thread (usually a missing permission).
 */
async function notifyPairs(
  channel: SendableChannels,
  week: string,
  lang: Lang,
): Promise<void> {
  for (const pair of (await pairsAt(week, channel.id)).flat()) {
    try {
      await openThread(channel, pair, week, lang);
    } catch (error) {
      logger.warn("Coffee roulette: could not open a private thread", {
        error: errorText(error),
      });
    }
  }
  for (const pairs of await pairsAt(week, channel.id)) {
    await channel.send({
      content: pairs.map(pairLine).join("\n"),
      embeds: [
        infoEmbed(
          tCoffee(lang, "starters_title"),
          tCoffee(lang, "channel_body", {
            questions: startersText(lang),
            ...COFFEE_REWARD,
          }),
        ),
      ],
      components: [coffeeButtons(week, lang)],
      allowedMentions: {
        users: pairs.flatMap(({ user1, user2 }) => [
          user1.discordId,
          user2.discordId,
        ]),
      },
    });
    await markPairs(pairs, NO_THREAD);
  }
}

/**
 * A second, quiet draw the day after for whoever has no partner: members who
 * joined because they saw the pairs, and the one who was left over.
 */
export async function runLateRound(client: Client): Promise<boolean> {
  const channel = await fetchCoffeeChannel(client);
  if (!channel) return false;
  const lang = await getLang();
  const week = isoWeek(dayKey());
  const unannounced = await db.coffeePair.count({
    where: { week, threadId: null },
  });
  const { sittingOut } = await createPairs(week);
  // When nobody was drawn now, whoever is left over was told so yesterday, if
  // anything could be posted then.
  const leftOver =
    sittingOut ?? (unannounced > 0 ? await findLeftOver(week) : null);
  await announcePairs(channel, week, lang, leftOver, "late");
  await notifyPairs(channel, week, lang);
  return true;
}

/** Asks for more people, at most once in SMALL_GROUP_WEEKS. */
async function inviteMembers(
  channel: SendableChannels,
  lang: Lang,
): Promise<void> {
  const today = dayKey();
  const last = await readNote(INVITED_KEY);
  if (last && daysBetween(last, today) < SMALL_GROUP_WEEKS * 7) return;
  await channel.send({
    embeds: [
      brandEmbed(tCoffee(lang, "invite_title"), tCoffee(lang, "invite_body")),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(joinButton(lang)),
    ],
    allowedMentions: { parse: [] },
  });
  await writeNote(INVITED_KEY, today);
}

async function fetchCoffeeChannel(
  client: Client,
): Promise<SendableChannels | null> {
  const { coffeeRoulette } = await getChannelIds();
  if (!coffeeRoulette) return null;
  return fetchSendable(client, coffeeRoulette);
}

/**
 * Runs this week's round. Repeating it only does what is still missing. Returns
 * false when there is no channel to run it in.
 */
export async function runCoffeeRound(client: Client): Promise<boolean> {
  const channel = await fetchCoffeeChannel(client);
  if (!channel) {
    logger.warn("Coffee roulette: channel is not set or not reachable");
    return false;
  }
  const lang = await getLang();
  const week = isoWeek(dayKey());
  let sittingOut: string | null;
  if ((await db.coffeePair.count({ where: { week } })) === 0) {
    const round = await createPairs(week);
    if (round.created === 0) {
      logger.info("Coffee roulette: nobody to pair this week");
      await inviteMembers(channel, lang);
      return true;
    }
    sittingOut = round.sittingOut;
  } else {
    sittingOut = await findLeftOver(week);
  }
  await announcePairs(channel, week, lang, sittingOut);
  await notifyPairs(channel, week, lang);
  return true;
}

/** For confirming a meeting together with paying for it. */
export function withPairLock<T>(
  week: string,
  work: () => Promise<T>,
): Promise<T> {
  return withLock(`coffee-confirm:${week}`, work);
}

export const COFFEE_ENTRY = "Coffee Roulette";

async function unpaidMembers<T extends { id: string; trackingOptOut: boolean }>(
  { user1, user2 }: { user1: T; user2: T },
  completedAt: Date,
): Promise<T[]> {
  const paid = await db.transaction.findMany({
    where: {
      userId: { in: [user1.id, user2.id] },
      description: COFFEE_ENTRY,
      createdAt: { gte: completedAt },
    },
    select: { userId: true },
  });
  return [user1, user2].filter(
    ({ id, trackingOptOut }) =>
      !trackingOptOut && paid.every(({ userId }) => userId !== id),
  );
}

export type ConfirmResult =
  | { status: "not_member" | "expired" | "already_complete" }
  | {
      status: "waiting";
      partnerId: string;
      isPartnerGone: boolean;
      first: boolean;
    }
  | {
      status: "completed";
      members: { discordId: string; username: string }[];
    };

/**
 * Notes that a member met their partner in `week`. Whoever gets "completed" must
 * reward the members in it before anyone else confirms (see `withPairLock`).
 */
export async function confirmMeeting(
  discordId: string,
  week: string,
): Promise<ConfirmResult> {
  const pair = await db.coffeePair.findFirst({
    where: { week, OR: [{ user1: { discordId } }, { user2: { discordId } }] },
    include: WITH_MEMBERS,
  });
  if (!pair) return { status: "not_member" };
  if (pair.completedAt) {
    // Without an entry in the ledger the bot stopped before it could pay.
    const unpaid = await unpaidMembers(pair, pair.completedAt);
    return unpaid.length > 0
      ? { status: "completed", members: unpaid }
      : { status: "already_complete" };
  }
  if (Date.now() - pair.pairedAt.getTime() > CONFIRM_DAYS * DAY_MS) {
    return { status: "expired" };
  }

  const isUser1 = pair.user1.discordId === discordId;
  const flag = isUser1 ? "user1Confirmed" : "user2Confirmed";
  const { count: first } = await db.coffeePair.updateMany({
    where: { id: pair.id, [flag]: false },
    data: { [flag]: true },
  });
  const { count: completed } = await db.coffeePair.updateMany({
    where: {
      id: pair.id,
      user1Confirmed: true,
      user2Confirmed: true,
      completedAt: null,
    },
    data: { completedAt: new Date() },
  });
  if (completed === 1) {
    return { status: "completed", members: [pair.user1, pair.user2] };
  }

  // The partner may have completed it between the two updates.
  const now = await db.coffeePair.findUnique({ where: { id: pair.id } });
  // One of the two has just deleted their data, and the pair with it.
  if (!now) return { status: "not_member" };
  if (now.completedAt) return { status: "already_complete" };
  const partner = isUser1 ? pair.user2 : pair.user1;
  return {
    status: "waiting",
    partnerId: partner.discordId,
    isPartnerGone: partner.leftAt !== null,
    first: first === 1,
  };
}

/** Who of the two has written there. */
async function whoWrote(
  thread: AnyThreadChannel,
  pair: string[],
): Promise<string[]> {
  const messages = await thread.messages
    .fetch({ limit: 100 })
    .catch(() => null);
  const writers = new Set(messages?.map(({ author }) => author.id));
  return pair.filter((id) => writers.has(id));
}

/**
 * Reminds pairs in their own thread. Runs once, on the round's Sunday. A pair is
 * left alone when either of the two is no longer available.
 */
export async function nudgePairs(client: Client): Promise<void> {
  const lang = await getLang();
  const week = isoWeek(dayKey());
  const pairs = await db.coffeePair.findMany({
    where: {
      week,
      completedAt: null,
      // Also excludes null.
      threadId: { not: NO_THREAD },
      user1: AVAILABLE,
      user2: AVAILABLE,
    },
    include: WITH_MEMBERS,
  });
  for (const pair of pairs) {
    const thread = await client.channels
      .fetch(pair.threadId as string)
      .catch(() => null);
    // A pair without a thread has only the public channel, where a reminder
    // would single them out.
    if (!thread?.isThread() || !thread.isSendable()) continue;

    const missing = [
      ...(pair.user1Confirmed ? [] : [pair.user1.discordId]),
      ...(pair.user2Confirmed ? [] : [pair.user2.discordId]),
    ];
    if (missing.length === 0) continue;
    const until = pair.pairedAt.getTime() + CONFIRM_DAYS * DAY_MS;
    const wrote = missing.length === 2 ? await whoWrote(thread, missing) : [];
    const waiting = wrote.length === 1 ? wrote[0] : null;
    const users = waiting ? missing.filter((id) => id !== waiting) : missing;
    const text = tCoffee(
      lang,
      waiting
        ? "nudge_answer"
        : missing.length === 1
          ? "nudge_one"
          : wrote.length === 2
            ? "nudge_talked"
            : "nudge_both",
      {
        users: users.map(mention).join(", "),
        partner: waiting ? mention(waiting) : "",
        date: `<t:${Math.floor(until / 1000)}:D>`,
      },
    );
    try {
      await thread.send({
        content: text,
        components: [coffeeButtons(week, lang)],
        allowedMentions: { users },
      });
    } catch (error) {
      logger.warn("Coffee roulette: could not remind a pair", {
        error: errorText(error),
      });
    }
  }
}
