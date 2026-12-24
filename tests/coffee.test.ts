import { Collection } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coffeeComponents } from "../src/components/coffee.js";
import { runCoffeeRoulette, runLateCoffee } from "../src/cron/coffeeRoulette.js";
import { matchFew, matchMembers, pickIcebreakers } from "../src/domain/coffeeMatching.js";
import type { CoffeeMember, PastPair } from "../src/domain/coffeeMatching.js";
import { ICEBREAKERS } from "../src/i18n/coffee.js";
import { db } from "../src/services/database.js";
import { confirmMeeting, createPairs, nudgePairs, runCoffeeRound, runLateRound } from "../src/services/roulette.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { COFFEE_ROULETTE_POINTS, XP_VALUES } from "../src/utils/constants.js";
import { dayKey } from "../src/utils/time.js";
import { fakeChannel, fakeInteraction } from "./helpers/discord.js";

const DAY = 86_400_000;
const WEEK = "2026-W28";
/** Friday, 12:00 in Baku. */
const FRIDAY = new Date("2026-07-10T08:00:00Z");

let seed = 1;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const member = (id: string, extra: Partial<CoffeeMember> = {}): CoffeeMember => ({
  id,
  isNewcomer: false,
  waiting: false,
  ...extra,
});
const members = (count: number) => Array.from({ length: count }, (_, i) => member(`m${i}`));
const key = ([a, b]: readonly string[]) => [a, b].sort().join("|");

/** Plays rounds one after another, as the weekly job would. */
function play(group: CoffeeMember[], rounds: number) {
  const history: { pairs: [string, string][]; sittingOut: string | null }[] = [];
  for (let round = 0; round < rounds; round++) {
    const past = history.flatMap((r, i): PastPair[] => r.pairs.map(([a, b]) => ({ a, b, weeksAgo: round - i })));
    const waitingId = history.at(-1)?.sittingOut;
    history.push(matchMembers(group.map((m) => ({ ...m, waiting: m.id === waitingId })), past, random));
  }
  return history;
}

describe("matching", () => {
  it("handles groups too small to pair", () => {
    expect(matchMembers([], [])).toEqual({ pairs: [], sittingOut: null });
    expect(matchMembers([member("a")], [])).toEqual({ pairs: [], sittingOut: "a" });
  });

  it.each([2, 3, 4, 5, 6, 11, 12, 31])("places all %i members exactly once", (count) => {
    const { pairs, sittingOut } = matchMembers(members(count), [], random);
    const placed = [...pairs.flat(), ...(sittingOut ? [sittingOut] : [])];
    expect(placed.sort()).toEqual(members(count).map((m) => m.id).sort());
    expect(sittingOut === null).toBe(count % 2 === 0);
  });

  it("introduces everyone to everyone before repeating in small groups", () => {
    for (const count of [4, 6]) {
      const met = play(members(count), 3).flatMap((round) => round.pairs.map(key));
      expect(new Set(met).size).toBe(met.length);
    }
  });

  it("repeats the pair that met longest ago", () => {
    const rounds = play(members(4), 6).map((round) => round.pairs.map(key).sort().join());
    expect(rounds.slice(3)).toEqual(rounds.slice(0, 3));
  });

  it("never lets the same person sit out twice in a row, and shares it evenly", () => {
    for (const count of [3, 5, 7]) {
      const out = play(members(count), count * 4).map((round) => round.sittingOut);
      out.forEach((id, i) => expect(id).not.toBe(out[i + 1]));
      const totals = members(count).map((m) => out.filter((id) => id === m.id).length);
      expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
    }
  });

  it("prefers newcomers with regulars, but a new face matters more", () => {
    const group = [member("n1", { isNewcomer: true }), member("n2", { isNewcomer: true }), member("r1"), member("r2")];
    const mixed = matchMembers(group, [], random).pairs;
    expect(mixed.every((pair) => pair.some((id) => id.startsWith("n")) && pair.some((id) => id.startsWith("r")))).toBe(true);
    const past = ["r1", "r2"].flatMap((r) => ["n1", "n2"].map((n) => ({ a: n, b: r, weeksAgo: 5 })));
    expect(matchMembers(group, past, random).pairs.map(key).sort()).toEqual(["n1|n2", "r1|r2"]);
  });

  it("is quick and finds only new pairs among 500 members", () => {
    const group = members(500).map((m, i) => ({ ...m, isNewcomer: i % 5 === 0 }));
    const past: PastPair[] = [];
    for (let weeksAgo = 1; weeksAgo <= 26; weeksAgo++) {
      for (const [a, b] of matchMembers(group, [], random).pairs) past.push({ a, b, weeksAgo });
    }
    const known = new Set(past.map(({ a, b }) => key([a, b])));
    const start = performance.now();
    const { pairs } = matchMembers(group, past, random);
    expect(performance.now() - start).toBeLessThan(1500);
    expect(pairs.filter((pair) => known.has(key(pair)))).toEqual([]);
  });

  it("offers one icebreaker per level, at least 24 per language", () => {
    for (const levels of Object.values(ICEBREAKERS)) {
      expect(new Set(levels.flat()).size).toBeGreaterThanOrEqual(24);
      const picked = pickIcebreakers(levels, 2951);
      picked.forEach((question, level) => expect(levels[level]).toContain(question));
      expect(picked).toHaveLength(3);
    }
  });
});

let counter = 0;
async function addUser(data: object = {}) {
  const discordId = `c${++counter}`;
  return db.user.create({ data: { discordId, username: `name-${discordId}`, lastActive: new Date(), coffeeOptIn: true, ...data } });
}

function setup(options: { threads?: boolean } = {}) {
  const channel = fakeChannel();
  const known = new Map<string, any>([[channel.id, channel]]);
  const allowed = { threads: options.threads ?? true };
  channel.threads.create = vi.fn(async () => {
    if (!allowed.threads) throw new Error("Missing Permissions");
    const thread = fakeChannel();
    thread.isThread = () => true;
    known.set(thread.id, thread);
    channel.threadList.push(thread);
    return thread;
  });
  const client: any = { channels: { fetch: vi.fn(async (id: string) => known.get(id) ?? null) } };
  return { channel, client, allowed, threads: channel.threadList as any[] };
}

async function round(options?: { threads?: boolean }) {
  const env = setup(options);
  await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
  await runCoffeeRound(env.client);
  return env;
}

async function click(discordId: string, action: string, channel: any = fakeChannel()) {
  const interaction = fakeInteraction({ userId: discordId, customId: `coffee:${action}`, channel });
  await coffeeComponents.execute(interaction as never, action.split(":"));
  return interaction;
}

const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: FRIDAY });
  await db.coffeePair.deleteMany();
  await db.setting.deleteMany({ where: { key: { startsWith: "LAST_RUN:" } } });
  await db.user.updateMany({ data: { lastActive: null } });
  await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "");
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("weekly round", () => {
  it("pairs only active members who want to take part", async () => {
    const ok = [await addUser(), await addUser()];
    await addUser({ lastActive: new Date(Date.now() - 15 * DAY) });
    await addUser({ coffeeOptIn: false });
    await addUser({ trackingOptOut: true });
    await addUser({ leftAt: new Date() });
    await round();
    const pairs = await db.coffeePair.findMany();
    expect(pairs).toHaveLength(1);
    expect([pairs[0].user1Id, pairs[0].user2Id].sort()).toEqual(ok.map((u) => u.id).sort());
    expect(pairs[0].week).toBe(WEEK);
  });

  it("notifies whoever is left over, for whom this is the only message", async () => {
    const users = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    const { channel, threads } = await round();
    const paired = (threads[0].sent[0].allowedMentions!.users as string[]);
    const left = users.map(({ discordId }) => discordId).filter((id) => !paired.includes(id));
    expect(left).toHaveLength(1);
    expect(channel.sent[0].allowedMentions).toEqual({ parse: [], users: left });
  });

  it("lists the pairs silently and notifies each in a private thread", async () => {
    const users = await Promise.all(Array.from({ length: 4 }, () => addUser()));
    const { channel, threads } = await round();
    expect(channel.sent).toHaveLength(1);
    const [message] = channel.sent;
    expect(message.content).not.toContain("@everyone");
    expect(message.content).not.toContain("name-");
    for (const { discordId } of users) expect(message.content).toContain(`<@${discordId}>`);
    expect(message.allowedMentions).toEqual({ parse: [], users: [] });
    expect(JSON.stringify(message)).toContain("coffee:join");
    expect(JSON.stringify(message)).toContain("coffee:leave");
    expect(threads).toHaveLength(2);
    const notified = threads.flatMap((t: any) => t.sent[0].allowedMentions.users);
    expect(notified.sort()).toEqual(users.map(({ discordId }) => discordId).sort());
    expect(threads[0].members.add).toHaveBeenCalledTimes(2);
    const text = JSON.stringify(threads[0].sent[0]);
    expect(text).toContain(`coffee:done:${WEEK}`);
    expect(text).toContain("coffee:leave");
    expect(text).toContain("**3.**");
    expect((await user(users[0].discordId)).azcPoints).toBe(0);
  });

  it("brings a pair together in the channel when one cannot be added to the thread", async () => {
    const users = await Promise.all([addUser(), addUser()]);
    const env = setup();
    const create = env.channel.threads.create;
    const removed = vi.fn(async () => undefined);
    env.channel.threads.create = vi.fn(async () => {
      const thread: any = await (create as any)();
      thread.members.add = vi.fn(async (id: string) => {
        if (id === users[1].discordId) throw new Error("Missing Access");
      });
      thread.delete = removed;
      return thread;
    }) as never;
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    await runCoffeeRound(env.client);
    expect(env.threads[0].sent).toHaveLength(0);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(env.channel.sent).toHaveLength(2);
    expect([...env.channel.sent[1].allowedMentions!.users!].sort()).toEqual(users.map(({ discordId }) => discordId).sort());
  });

  it("runs once per week", async () => {
    await Promise.all(Array.from({ length: 2 }, () => addUser()));
    const env = await round();
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(1);
    expect(env.threads).toHaveLength(1);
    expect(await db.coffeePair.count()).toBe(1);
  });

  it("pairs on Saturday whoever joined late or was left over, once", async () => {
    const early = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    const env = await round();
    expect(env.channel.sent[0].content).toContain("qoşulsa");
    const friday = await db.coffeePair.findFirstOrThrow();
    const left = early.find(({ id }) => id !== friday.user1Id && id !== friday.user2Id)!;
    const late = await addUser();
    vi.setSystemTime(new Date(FRIDAY.getTime() + 24 * 3_600_000));
    await runLateCoffee(env.client);
    await runLateCoffee(env.client);
    expect(env.threads).toHaveLength(2);
    expect(env.channel.sent).toHaveLength(2);
    expect(env.channel.sent[1].embeds[0].title).toContain("Bu həftəyə qoşulan");
    expect(env.channel.sent[1].content).toContain(`<@${left.discordId}>`);
    expect(env.channel.sent[1].content).toContain(`<@${late.discordId}>`);
    expect(await db.coffeePair.count()).toBe(2);
  });

  it("pairs the one left over on Saturday also when two others join", async () => {
    const early = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    // Active members, so that only the time they joined tells them apart.
    const late = await Promise.all(Array.from({ length: 2 }, () => addUser({ coffeeOptIn: false, lastActive: null })));
    for (const { id } of [...early, ...late]) {
      await db.dailyActivity.create({ data: { userId: id, day: dayKey(), messages: 1 } });
    }
    const env = await round();
    const friday = await db.coffeePair.findFirstOrThrow();
    const left = early.find(({ id }) => id !== friday.user1Id && id !== friday.user2Id)!;
    vi.setSystemTime(new Date(FRIDAY.getTime() + 3_600_000));
    // Joining is enough to be drawn, also for someone who only reads.
    for (const { discordId } of late) await click(discordId, "join");
    vi.setSystemTime(new Date(FRIDAY.getTime() + 24 * 3_600_000));
    await runLateCoffee(env.client);
    expect(env.channel.sent).toHaveLength(2);
    expect(env.channel.sent[1].content).toContain(`<@${left.discordId}>`);
  });

  it("says nothing on Saturday when only one member is without a partner", async () => {
    await Promise.all(Array.from({ length: 3 }, () => addUser()));
    const env = await round();
    await runLateCoffee(env.client);
    expect(env.channel.sent).toHaveLength(1);
  });

  it("announces stored pairs after a crash before posting", async () => {
    await Promise.all(Array.from({ length: 4 }, () => addUser()));
    await createPairs(WEEK);
    const env = await round();
    expect(await db.coffeePair.count()).toBe(2);
    expect(env.channel.sent).toHaveLength(1);
    expect(env.threads).toHaveLength(2);
  });

  it("still tells whoever is left over when the first announcement fails", async () => {
    const users = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    await createPairs(WEEK);
    const pair = await db.coffeePair.findFirstOrThrow();
    const left = users.find(({ id }) => id !== pair.user1Id && id !== pair.user2Id)!;
    const { channel } = await round();
    expect(channel.sent[0].allowedMentions).toEqual({ parse: [], users: [left.discordId] });
    expect(channel.sent[0].content).toContain(`<@${left.discordId}>`);
  });

  it("tells whoever is left over on Saturday when nobody was drawn on Friday", async () => {
    const env = await round();
    const late = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    vi.setSystemTime(new Date(FRIDAY.getTime() + 24 * 3_600_000));
    await runLateRound(env.client as never);
    const pair = await db.coffeePair.findFirstOrThrow();
    const left = late.find(({ id }) => id !== pair.user1Id && id !== pair.user2Id)!;
    expect(env.channel.sent.at(-1)!.allowedMentions).toEqual({ parse: [], users: [left.discordId] });
    expect(env.channel.sent.at(-1)!.content).toContain("Gələn həftə birinci növbə sənindir");
  });

  it("catches up on Saturday when nothing could be posted on Friday", async () => {
    for (const extra of [1, 2]) {
      await db.coffeePair.deleteMany();
      await db.transaction.deleteMany();
      await db.user.deleteMany();
      vi.setSystemTime(FRIDAY);
      const early = await Promise.all(Array.from({ length: 3 }, () => addUser()));
      await createPairs(WEEK);
      const friday = await db.coffeePair.findFirstOrThrow();
      const left = early.find(({ id }) => id !== friday.user1Id && id !== friday.user2Id)!;
      const env = setup();
      await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
      if (extra === 1) await addUser({ coffeeJoinedAt: new Date(FRIDAY.getTime() + 3_600_000) });
      vi.setSystemTime(new Date(FRIDAY.getTime() + 24 * 3_600_000));
      await runLateRound(env.client as never);
      // Paired with whoever joined, or at least told.
      expect(env.channel.sent).toHaveLength(1);
      expect(env.channel.sent[0].content).toContain(`<@${left.discordId}>`);
      expect(await db.coffeePair.count()).toBe(extra === 1 ? 2 : 1);
      if (extra === 2) {
        expect(env.channel.sent[0].content).toContain("Gələn həftə birinci növbə sənindir");
        expect(env.channel.sent[0].content).not.toContain("Sabah");
        expect(env.channel.sent[0].allowedMentions).toEqual({ parse: [], users: [left.discordId] });
      }
    }
  });

  it("retries after a failed announcement", async () => {
    await Promise.all(Array.from({ length: 2 }, () => addUser()));
    const env = setup();
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    const send = env.channel.send;
    env.channel.send = vi.fn().mockRejectedValue(new Error("Discord is down"));
    await expect(runCoffeeRound(env.client)).rejects.toThrow();
    env.channel.send = send;
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(1);
    expect(await db.coffeePair.count()).toBe(1);
  });

  it("notifies in the channel, once, without thread permission", async () => {
    const users = await Promise.all(Array.from({ length: 4 }, () => addUser()));
    const env = await round({ threads: false });
    expect(env.channel.sent).toHaveLength(2);
    const [list, notice] = env.channel.sent;
    expect(list.allowedMentions).toEqual({ parse: [], users: [] });
    expect(notice.allowedMentions.users.sort()).toEqual(users.map((u) => u.discordId).sort());
    expect(notice.embeds[0].description).toContain("**1.**");
    expect(JSON.stringify(notice)).toContain(`coffee:done:${WEEK}`);
    // Threads now would notify the same people again.
    env.allowed.threads = true;
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(2);
    expect(env.threads).toHaveLength(0);
  });

  it("notifies in the channel only the pair whose thread failed", async () => {
    await Promise.all(Array.from({ length: 4 }, () => addUser()));
    const env = setup();
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    env.channel.threads.create.mockRejectedValueOnce(new Error("Discord is down"));
    await runCoffeeRound(env.client);
    expect(env.threads).toHaveLength(1);
    const added = env.threads[0].members.add.mock.calls.flat();
    const pinged = env.channel.sent[1].allowedMentions.users;
    expect(new Set([...added, ...pinged]).size).toBe(4);
    expect(pinged).toHaveLength(2);
  });

  it("still notifies pairs that were listed before a crash", async () => {
    await Promise.all(Array.from({ length: 2 }, () => addUser()));
    await createPairs(WEEK);
    const env = setup();
    await db.coffeePair.updateMany({ data: { threadId: env.channel.id } });
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(0);
    expect(env.threads[0].members.add).toHaveBeenCalledTimes(2);
  });

  it("splits long lists within Discord's limits", async () => {
    await db.user.createMany({
      data: Array.from({ length: 131 }, (_, i) => ({
        discordId: String(100000000000000000n + BigInt(i)),
        username: "x",
        lastActive: new Date(),
        coffeeOptIn: true,
      })),
    });
    const { channel } = await round({ threads: false });
    expect(channel.sent).toHaveLength(6);
    const notices = channel.sent.slice(3);
    for (const message of notices) expect(message.allowedMentions.users.length).toBeLessThanOrEqual(100);
    expect(notices.flatMap((m: any) => m.allowedMentions.users)).toHaveLength(130);
    expect(channel.sent[2].content).toContain("birinci növbə sənindir");
  });

  it("does nothing without a channel, and pairs nobody alone", async () => {
    const env = setup();
    await addUser();
    await runCoffeeRound(env.client);
    await round();
    expect(await db.coffeePair.count()).toBe(0);
  });

  it("guarantees a pair to whoever sat out, even if last week's pairs are gone", async () => {
    const users = await Promise.all(Array.from({ length: 3 }, () => addUser()));
    await db.dailyActivity.createMany({ data: users.map((u) => ({ userId: u.id, day: dayKey(), messages: 1 })) });
    const { sittingOut } = await createPairs(WEEK);
    expect(sittingOut).not.toBeNull();
    vi.setSystemTime(Date.now() + 7 * DAY);
    await db.user.update({ where: { discordId: sittingOut as string }, data: { lastActive: new Date() } });
    await db.user.updateMany({ where: { discordId: { not: sittingOut as string } }, data: { lastActive: null } });
    await addUser();
    await addUser();
    for (let i = 0; i < 10; i++) {
      await db.coffeePair.deleteMany({ where: { week: "2026-W29" } });
      expect((await createPairs("2026-W29")).sittingOut).not.toBe(sittingOut);
    }
  });
});

describe("a small group", () => {
  const nextFriday = async (weeks = 1) => {
    vi.setSystemTime(Date.now() + weeks * 7 * DAY);
    await db.user.updateMany({ where: { coffeeOptIn: true, lastActive: { not: null } }, data: { lastActive: new Date() } });
  };
  const invitations = (env: ReturnType<typeof setup>) =>
    env.channel.sent.filter((m: any) => m.embeds[0]?.title.includes("Hər cümə"));

  it("does not pair the same two people again for four weeks", async () => {
    await addUser();
    await addUser();
    const env = await round();
    const pairsAfter = [];
    for (let week = 1; week <= 4; week++) {
      await nextFriday();
      await runCoffeeRound(env.client);
      pairsAfter.push(await db.coffeePair.count());
    }
    expect(pairsAfter).toEqual([1, 1, 1, 2]);
  });

  it("finds the one pair of three that has not met", () => {
    const three = [member("a"), member("b"), member("c")];
    const past = [{ a: "a", b: "b", weeksAgo: 4 }, { a: "a", b: "c", weeksAgo: 3 }, { a: "b", b: "c", weeksAgo: 2 }];
    for (let i = 0; i < 20; i++) {
      const { pairs, sittingOut } = matchFew(three, past, 4, random);
      expect([pairs.map(key), sittingOut]).toEqual([["a|b"], "c"]);
    }
    const all = past.map((pair) => ({ ...pair, weeksAgo: 1 }));
    expect(matchFew(three, all, 4, random)).toEqual({ pairs: [], sittingOut: null });
    expect(matchFew([{ ...three[0], waiting: true }, three[1], three[2]], [], 4, random).sittingOut).not.toBe("a");
  });

  it("posts one invitation, then stays silent for four weeks", async () => {
    await addUser();
    const env = await round();
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(1);
    expect(env.channel.sent[0].allowedMentions).toEqual({ parse: [] });
    expect(JSON.stringify(env.channel.sent[0])).toContain("coffee:join");
    const sent = [];
    for (let week = 1; week <= 4; week++) {
      await nextFriday();
      await runCoffeeRound(env.client);
      sent.push(invitations(env).length);
    }
    expect(sent).toEqual([1, 1, 1, 2]);
  });

  it("tries the invitation again when it could not be sent", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    const { send } = env.channel;
    env.channel.send = vi.fn().mockRejectedValue(new Error("Discord is down"));
    await expect(runCoffeeRoulette(env.client)).rejects.toThrow();
    env.channel.send = send;
    await runCoffeeRoulette(env.client);
    expect(invitations(env)).toHaveLength(1);
  });

  it("does not draw again on the same Friday for those who just joined", async () => {
    const env = setup();
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, env.channel.id);
    await runCoffeeRoulette(env.client);
    await addUser();
    await addUser();
    await runCoffeeRoulette(env.client);
    expect(await db.coffeePair.count()).toBe(0);
    await nextFriday();
    await runCoffeeRoulette(env.client);
    expect(await db.coffeePair.count()).toBe(1);
    expect(invitations(env)).toHaveLength(1);
  });
});

describe("confirming", () => {
  async function pair() {
    const [a, b] = [await addUser(), await addUser()];
    const env = await round();
    return { ...env, a: a.discordId, b: b.discordId, thread: env.threads[0] };
  }

  it("pays both exactly once, and only after both confirm", async () => {
    const { a, b, thread } = await pair();
    const first = await click(a, `done:${WEEK}`, thread);
    expect(first.last().embeds[0].description).toContain(`<@${b}>`);
    await click(a, `done:${WEEK}`, thread);
    // The partner is told once, not on every click.
    expect(thread.sent.filter((m: any) => m.content?.includes("təsdiqlədi"))).toHaveLength(1);
    expect((await user(a)).azcPoints).toBe(0);

    await Promise.all([click(b, `done:${WEEK}`, thread), click(b, `done:${WEEK}`, thread), click(a, `done:${WEEK}`, thread)]);
    for (const id of [a, b]) {
      const ledger = await db.transaction.findMany({ where: { user: { discordId: id }, description: "Coffee Roulette" } });
      expect(ledger).toMatchObject([{ amount: COFFEE_ROULETTE_POINTS }]);
      expect((await user(id)).xp).toBe(XP_VALUES.coffeeRoulette);
      expect(await db.userAchievement.count({ where: { user: { discordId: id }, key: "first_coffee" } })).toBe(1);
    }
    expect((await db.coffeePair.findFirstOrThrow()).completedAt).not.toBeNull();
  });

  it("completes once when both click at the same moment", async () => {
    const { a, b } = await pair();
    const results = await Promise.all([confirmMeeting(a, WEEK), confirmMeeting(b, WEEK)]);
    expect(results.filter((r) => r.status === "completed")).toHaveLength(1);
  });

  it("pays later what a crash left unpaid, once", async () => {
    const { a, b } = await pair();
    await db.coffeePair.updateMany({ data: { user1Confirmed: true, user2Confirmed: true, completedAt: new Date() } });
    await Promise.all([click(a, `done:${WEEK}`), click(a, `done:${WEEK}`), click(b, `done:${WEEK}`)]);
    expect(await db.transaction.count({ where: { user: { discordId: { in: [a, b] } }, description: "Coffee Roulette" } })).toBe(2);
    expect((await click(b, `done:${WEEK}`)).text()).toContain("artıq təsdiqlənib");
    // Nothing is recorded for someone who opted out, so nothing is owed either.
    await db.transaction.deleteMany({ where: { user: { discordId: b } } });
    await db.user.update({ where: { discordId: b }, data: { trackingOptOut: true } });
    expect((await click(a, `done:${WEEK}`)).text()).toContain("artıq təsdiqlənib");
  });

  it("rejects outsiders and late confirmations", async () => {
    const { a, b } = await pair();
    const outsider = await addUser();
    expect((await click(outsider.discordId, `done:${WEEK}`)).last().embeds[0].title).toContain("Belə bir cütün yoxdur");
    vi.setSystemTime(Date.now() + 13 * DAY);
    expect(await confirmMeeting(a, WEEK)).toMatchObject({ status: "waiting" });
    vi.setSystemTime(Date.now() + 2 * DAY);
    expect((await click(b, `done:${WEEK}`)).last().embeds[0].title).toContain("Vaxt keçib");
    expect((await user(a)).azcPoints).toBe(0);
  });

  it("does not promise a reward when the partner has left", async () => {
    const { a, b, thread } = await pair();
    await db.user.update({ where: { discordId: b }, data: { leftAt: new Date() } });
    expect((await click(a, `done:${WEEK}`, thread)).last().embeds[0].description).toContain(`<@${b}> serverdən çıxıb`);
    expect(thread.sent.filter((m: any) => m.content?.includes("təsdiqlədi"))).toEqual([]);
  });

  it("lets nobody join from an old message once it is turned off, but lets them leave", async () => {
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "off");
    const { discordId } = await addUser({ coffeeOptIn: false });
    expect((await click(discordId, "join")).text()).toContain("Coffee Roulette bağlıdır");
    expect((await user(discordId)).coffeeOptIn).toBe(false);
    await db.user.update({ where: { discordId }, data: { coffeeOptIn: true } });
    await click(discordId, "leave");
    expect((await user(discordId)).coffeeOptIn).toBe(false);
  });

  it("joins and leaves in one click, however often it is pressed", async () => {
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "7");
    const id = `new-${++counter}`;
    const [joined] = await Promise.all([click(id, "join"), click(id, "join")]);
    expect((await user(id)).coffeeOptIn).toBe(true);
    expect(joined.last().ephemeral).toBe(true);
    expect(joined.text()).toContain("coffee:leave");
    await click(id, "leave");
    const left = await click(id, "leave");
    expect((await user(id)).coffeeOptIn).toBe(false);
    expect(left.text()).toContain("coffee:join");
  });

  it("records nothing for members who opted out of tracking", async () => {
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "7");
    const { discordId } = await addUser({ trackingOptOut: true, coffeeOptIn: false });
    const reply = await click(discordId, "join");
    expect(reply.text()).toContain("/mydata resume");
    expect((await user(discordId)).coffeeOptIn).toBe(false);
  });

  it("renders in English", async () => {
    await setSetting(SETTING_KEYS.language, "en");
    const { a, b, channel, thread } = await pair();
    await click(a, `done:${WEEK}`, thread);
    const done = await click(b, `done:${WEEK}`, thread);
    expect(channel.sent[0].embeds[0].title).toContain("coffee pairs");
    expect(done.text()).toContain("Meeting confirmed");
  });
});

it("answers calmly when the pair is deleted while someone confirms", async () => {
  const [a] = [await addUser(), await addUser()];
  await round();
  await db.$executeRawUnsafe('CREATE TRIGGER gone AFTER UPDATE ON "CoffeePair" BEGIN DELETE FROM "CoffeePair" WHERE id = NEW.id; END');
  try {
    expect(await confirmMeeting(a.discordId, WEEK)).toEqual({ status: "not_member" });
  } finally {
    await db.$executeRawUnsafe("DROP TRIGGER gone");
  }
});

describe("Sunday reminder", () => {
  it("writes only to whoever has not confirmed, inside the thread", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const { client, channel, threads } = await round();
    await confirmMeeting(a.discordId, WEEK);
    vi.setSystemTime(new Date("2026-07-12T14:00:00Z"));
    await nudgePairs(client);
    expect(threads[0].sent).toHaveLength(2);
    expect(threads[0].sent[1].allowedMentions).toEqual({ users: [b.discordId] });
    expect(threads[0].sent[1].content).toContain("həmsöhbətin artıq görüşü təsdiqləyib");
    expect(channel.sent).toHaveLength(1);
    await confirmMeeting(b.discordId, WEEK);
    await nudgePairs(client);
    expect(threads[0].sent).toHaveLength(2);
  });

  it("tells only the silent one when their partner has already written", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const { client, threads } = await round();
    const wrote = (...ids: string[]) =>
      (threads[0].messages.fetch = async () => new Collection(ids.map((id, i) => [String(i), { author: { id } }])));
    wrote("bot", a.discordId);
    await nudgePairs(client);
    expect(threads[0].sent[1].allowedMentions).toEqual({ users: [b.discordId] });
    expect(threads[0].sent[1].content).toContain(`<@${b.discordId}>, <@${a.discordId}> burada sənə yazıb`);
    wrote(a.discordId, b.discordId);
    await nudgePairs(client);
    expect(threads[0].sent[2].allowedMentions!.users).toHaveLength(2);
    expect(threads[0].sent[2].content).toContain("görüşəndən sonra ikiniz də");
    wrote("bot");
    await nudgePairs(client);
    expect(threads[0].sent[3].content).toContain("hələ görüşməmisinizsə");
  });

  it("stays quiet for members who left the server or the programme, and for pairs without a thread", async () => {
    const a = await addUser();
    await addUser();
    const env = await round();
    for (const gone of [{ leftAt: new Date() }, { coffeeOptIn: false }, { trackingOptOut: true }]) {
      await db.user.update({ where: { id: a.id }, data: gone });
      await nudgePairs(env.client);
      expect(env.threads[0].sent).toHaveLength(1);
      await db.user.update({ where: { id: a.id }, data: { leftAt: null, coffeeOptIn: true, trackingOptOut: false } });
    }
    await db.coffeePair.updateMany({ data: { threadId: env.channel.id } });
    await nudgePairs(env.client);
    expect(env.channel.sent).toHaveLength(1);
  });
});
