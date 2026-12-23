import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type { Client, SendableChannels, TextChannel } from "discord.js";
import { db } from "./database.js";
import { getChannelIds, getLang } from "./settings.js";
import { matchMembers, pickIcebreakers } from "../domain/coffeeMatching.js";
import type { CoffeeMember, PastPair } from "../domain/coffeeMatching.js";
import { ICEBREAKERS, tCoffee } from "../i18n/coffee.js";
import type { Lang } from "../i18n/translate.js";
import {
  COFFEE_ROULETTE_POINTS,
  NEWCOMER_DAYS,
  ROULETTE_ACTIVE_WINDOW_DAYS,
  XP_VALUES,
} from "../utils/constants.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import {
  addDays,
  dayKey,
  daysBetween,
  isoWeek,
  weekStart,
} from "../utils/time.js";

export const CONFIRM_DAYS = 14;

const DAY_MS = 86_400_000;
/** Pairs older than this may meet again as if they were new. */
const HISTORY_WEEKS = 26;
/** Keeps a message under 2000 characters and 100 mentioned members. */
const PAIRS_PER_MESSAGE = 30;

/** Members the roulette may pair or address. */
const AVAILABLE = {
  coffeeOptOut: false,
  trackingOptOut: false,
  leftAt: null,
} as const;

const WITH_MEMBERS = {
  user1: { select: { discordId: true, username: true } },
  user2: { select: { discordId: true, username: true } },
} as const;

const mention = (discordId: string) => `<@${discordId}>`;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const REWARD = {
  points: COFFEE_ROULETTE_POINTS,
  xp: XP_VALUES.coffeeRoulette,
};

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
    new ButtonBuilder()
      .setCustomId("coffee:leave")
      .setLabel(tCoffee(lang, "button_leave"))
      .setStyle(ButtonStyle.Secondary),
  );
}

/** Members who were around for the previous round but got no pair in it. */
async function findWaiting(
  memberIds: readonly string[],
  lastRound: { day: string; paired: ReadonlySet<string> } | null,
): Promise<Set<string>> {
  if (!lastRound) return new Set();
  const active = await db.dailyActivity.findMany({
    where: {
      day: {
        gte: addDays(lastRound.day, -ROULETTE_ACTIVE_WINDOW_DAYS),
        lte: lastRound.day,
      },
    },
    distinct: ["userId"],
    select: { userId: true },
  });
  const wasActive = new Set(active.map((row) => row.userId));
  return new Set(
    memberIds.filter((id) => wasActive.has(id) && !lastRound.paired.has(id)),
  );
}

/**
 * Pairs everyone eligible and stores the pairs for `week` in one transaction.
 * Returns the Discord ID of the member left over, if any.
 */
export async function createPairs(
  week: string,
  random: () => number = Math.random,
): Promise<{ created: number; sittingOut: string | null }> {
  const now = Date.now();
  const thisWeek = weekStart(dayKey());
  const users = await db.user.findMany({
    where: {
      ...AVAILABLE,
      lastActive: { gte: new Date(now - ROULETTE_ACTIVE_WINDOW_DAYS * DAY_MS) },
    },
    select: { id: true, discordId: true, joinedAt: true },
  });
  if (users.length < 2) return { created: 0, sittingOut: null };

  const history = await db.coffeePair.findMany({
    where: { pairedAt: { gte: new Date(now - HISTORY_WEEKS * 7 * DAY_MS) } },
    orderBy: { pairedAt: "desc" },
    select: { user1Id: true, user2Id: true, pairedAt: true, week: true },
  });
  const last = history[0];
  const waiting = await findWaiting(
    users.map((user) => user.id),
    last
      ? {
          day: dayKey(last.pairedAt),
          paired: new Set(
            history
              .filter((pair) => pair.week === last.week)
              .flatMap((pair) => [pair.user1Id, pair.user2Id]),
          ),
        }
      : null,
  );

  const newcomerSince = now - NEWCOMER_DAYS * DAY_MS;
  const members = users.map(
    (user): CoffeeMember => ({
      id: user.id,
      isNewcomer: (user.joinedAt?.getTime() ?? 0) >= newcomerSince,
      waiting: waiting.has(user.id),
    }),
  );
  const past = history.map(
    (pair): PastPair => ({
      a: pair.user1Id,
      b: pair.user2Id,
      weeksAgo: daysBetween(weekStart(dayKey(pair.pairedAt)), thisWeek) / 7,
    }),
  );
  const { pairs, sittingOut } = matchMembers(members, past, random);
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

/**
 * Lists this week's pairs in the channel. `threadId` doubles as the marker: null
 * means not announced yet, the channel's own ID means announced without a
 * thread. So an interrupted run continues where it stopped.
 */
async function announcePairs(
  channel: SendableChannels,
  week: string,
  lang: Lang,
  sittingOut: string | null,
): Promise<number> {
  const pairs = await db.coffeePair.findMany({
    where: { week, threadId: null },
    include: WITH_MEMBERS,
  });
  for (let i = 0; i < pairs.length; i += PAIRS_PER_MESSAGE) {
    const chunk = pairs.slice(i, i + PAIRS_PER_MESSAGE);
    const lines = chunk.map(
      ({ user1, user2 }) =>
        `☕ ${mention(user1.discordId)} + ${mention(user2.discordId)}`,
    );
    const isLast = i + PAIRS_PER_MESSAGE >= pairs.length;
    if (isLast && sittingOut) {
      lines.push(
        "",
        tCoffee(lang, "sitting_out", { user: mention(sittingOut) }),
      );
    }
    await channel.send({
      content: lines.join("\n"),
      embeds:
        i === 0
          ? [
              brandEmbed(
                tCoffee(lang, "announce_title"),
                tCoffee(lang, "announce_body", REWARD),
              ),
            ]
          : [],
      components: [coffeeButtons(week, lang)],
      allowedMentions: {
        users: chunk.flatMap(({ user1, user2 }) => [
          user1.discordId,
          user2.discordId,
        ]),
      },
    });
    await db.coffeePair.updateMany({
      where: { id: { in: chunk.map((pair) => pair.id) } },
      data: { threadId: channel.id },
    });
  }
  return pairs.length;
}

function startersText(lang: Lang): string {
  return pickIcebreakers(ICEBREAKERS[lang])
    .map((question, index) => `**${index + 1}.** ${question}`)
    .join("\n");
}

/**
 * Opens a private thread for every announced pair that has none. Returns false
 * when Discord refuses, which nearly always means a missing permission.
 */
async function openThreads(
  channel: SendableChannels,
  week: string,
  lang: Lang,
): Promise<boolean> {
  const pairs = await db.coffeePair.findMany({
    where: { week, threadId: channel.id, completedAt: null },
    include: WITH_MEMBERS,
  });
  for (const { id, user1, user2 } of pairs) {
    try {
      const thread = await (channel as TextChannel).threads.create({
        name: tCoffee(lang, "thread_name", { week }),
        type: ChannelType.PrivateThread,
        invitable: false,
        autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
      });
      await db.coffeePair.update({
        where: { id },
        data: { threadId: thread.id },
      });
      for (const { discordId } of [user1, user2]) {
        await thread.members.add(discordId).catch((error: unknown) =>
          logger.warn("Coffee roulette: could not add a member to a thread", {
            error: errorText(error),
          }),
        );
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
              ...REWARD,
            }),
          ),
        ],
        components: [coffeeButtons(week, lang)],
        // The announcement has just mentioned them.
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      logger.warn("Coffee roulette: could not open a private thread", {
        error: errorText(error),
      });
      return false;
    }
  }
  return true;
}

async function fetchCoffeeChannel(
  client: Client,
): Promise<SendableChannels | null> {
  const { coffeeRoulette } = await getChannelIds();
  if (!coffeeRoulette) return null;
  const channel = await client.channels.fetch(coffeeRoulette).catch(() => null);
  return channel?.isSendable() ? channel : null;
}

/** Runs this week's round. Repeating it only does what is still missing. */
export async function runCoffeeRound(client: Client): Promise<void> {
  const channel = await fetchCoffeeChannel(client);
  if (!channel) {
    logger.warn("Coffee roulette: channel is not set or not reachable");
    return;
  }
  const lang = await getLang();
  const week = isoWeek(dayKey());
  let sittingOut: string | null = null;
  if ((await db.coffeePair.count({ where: { week } })) === 0) {
    const round = await createPairs(week);
    if (round.created === 0) {
      logger.info("Coffee roulette: fewer than two active members");
      return;
    }
    sittingOut = round.sittingOut;
  }

  const announced = await announcePairs(channel, week, lang, sittingOut);
  const threadsOpened = await openThreads(channel, week, lang);
  if (!threadsOpened && announced > 0) {
    await channel.send({
      embeds: [
        infoEmbed(
          tCoffee(lang, "starters_title"),
          tCoffee(lang, "channel_body", { questions: startersText(lang) }),
        ),
      ],
    });
  }
}

export type ConfirmResult =
  | { status: "not_member" | "expired" | "already_complete" }
  | { status: "waiting"; partnerId: string; first: boolean }
  | {
      status: "completed";
      members: { discordId: string; username: string }[];
    };

/**
 * Notes that a member met their partner in `week`. Exactly one call returns
 * "completed", and only that caller may hand out rewards.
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
  if (pair.completedAt) return { status: "already_complete" };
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
  const { completedAt } = await db.coffeePair.findUniqueOrThrow({
    where: { id: pair.id },
  });
  if (completedAt) return { status: "already_complete" };
  return {
    status: "waiting",
    partnerId: (isUser1 ? pair.user2 : pair.user1).discordId,
    first: first === 1,
  };
}

export async function setCoffeeOptOut(
  discordId: string,
  username: string,
  coffeeOptOut: boolean,
): Promise<{ trackingOptOut: boolean }> {
  return db.user.upsert({
    where: { discordId },
    // Not the username: this must also work for members who opted out of tracking.
    update: { coffeeOptOut },
    create: { discordId, username, coffeeOptOut },
    select: { trackingOptOut: true },
  });
}

/** Reminds pairs in their own thread. Runs once, on the round's Sunday. */
export async function nudgePairs(client: Client): Promise<void> {
  const lang = await getLang();
  const week = isoWeek(dayKey());
  const pairs = await db.coffeePair.findMany({
    where: {
      week,
      completedAt: null,
      threadId: { not: null },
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
    const text = tCoffee(
      lang,
      missing.length === 1 ? "nudge_one" : "nudge_both",
      {
        users: missing.map(mention).join(", "),
        date: `<t:${Math.floor(until / 1000)}:D>`,
      },
    );
    try {
      await thread.send({
        content: text,
        components: [coffeeButtons(week, lang)],
        allowedMentions: { users: missing },
      });
    } catch (error) {
      logger.warn("Coffee roulette: could not remind a pair", {
        error: errorText(error),
      });
    }
  }
}
