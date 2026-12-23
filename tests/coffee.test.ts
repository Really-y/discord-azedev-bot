import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coffeeComponents } from "../src/components/coffee.js";
import { matchMembers, pickIcebreakers } from "../src/domain/coffeeMatching.js";
import type { CoffeeMember, PastPair } from "../src/domain/coffeeMatching.js";
import { ICEBREAKERS } from "../src/i18n/coffee.js";
import { db } from "../src/services/database.js";
import { confirmMeeting, createPairs, nudgePairs, runCoffeeRound } from "../src/services/roulette.js";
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
      const picked = pickIcebreakers(levels, () => 0.999);
      picked.forEach((question, level) => expect(levels[level]).toContain(question));
      expect(picked).toHaveLength(3);
    }
  });
});

let counter = 0;
async function addUser(data: object = {}) {
  const discordId = `c${++counter}`;
  return db.user.create({ data: { discordId, username: `name-${discordId}`, lastActive: new Date(), ...data } });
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
    await addUser({ coffeeOptOut: true });
    await addUser({ trackingOptOut: true });
    await addUser({ leftAt: new Date() });
    await round();
    const pairs = await db.coffeePair.findMany();
    expect(pairs).toHaveLength(1);
    expect([pairs[0].user1Id, pairs[0].user2Id].sort()).toEqual(ok.map((u) => u.id).sort());
    expect(pairs[0].week).toBe(WEEK);
  });

  it("mentions only the pairs, never everyone, and gives each a private thread", async () => {
    const users = await Promise.all(Array.from({ length: 4 }, () => addUser()));
    const { channel, threads } = await round();
    expect(channel.sent).toHaveLength(1);
    const [message] = channel.sent;
    expect(message.content).not.toContain("@everyone");
    expect(message.content).not.toContain("name-");
    expect(message.allowedMentions.users.sort()).toEqual(users.map((u) => u.discordId).sort());
    expect(threads).toHaveLength(2);
    expect(threads[0].members.add).toHaveBeenCalledTimes(2);
    const text = JSON.stringify(threads[0].sent[0]);
    expect(text).toContain(`coffee:done:${WEEK}`);
    expect(text).toContain("coffee:leave");
    expect(text).toContain("**3.**");
    expect((await user(users[0].discordId)).azcPoints).toBe(0);
  });

  it("runs once per week", async () => {
    await Promise.all(Array.from({ length: 2 }, () => addUser()));
    const env = await round();
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(1);
    expect(env.threads).toHaveLength(1);
    expect(await db.coffeePair.count()).toBe(1);
  });

  it("announces stored pairs after a crash before posting", async () => {
    await Promise.all(Array.from({ length: 4 }, () => addUser()));
    await createPairs(WEEK);
    const env = await round();
    expect(await db.coffeePair.count()).toBe(2);
    expect(env.channel.sent).toHaveLength(1);
    expect(env.threads).toHaveLength(2);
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

  it("falls back to the channel without thread permission, then recovers", async () => {
    await Promise.all(Array.from({ length: 4 }, () => addUser()));
    const env = await round({ threads: false });
    expect(env.channel.sent).toHaveLength(2);
    expect(env.channel.sent[1].embeds[0].description).toContain("**1.**");
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(2);
    env.allowed.threads = true;
    await runCoffeeRound(env.client);
    expect(env.channel.sent).toHaveLength(2);
    expect(env.threads).toHaveLength(2);
  });

  it("splits long lists within Discord's limits", async () => {
    await db.user.createMany({
      data: Array.from({ length: 131 }, (_, i) => ({
        discordId: String(100000000000000000n + BigInt(i)),
        username: "x",
        lastActive: new Date(),
      })),
    });
    const { channel } = await round();
    expect(channel.sent).toHaveLength(3);
    for (const message of channel.sent) expect(message.allowedMentions.users.length).toBeLessThanOrEqual(100);
    expect(channel.sent.flatMap((m: any) => m.allowedMentions.users)).toHaveLength(130);
    expect(channel.sent[2].content).toContain("birinci növbə sənindir");
  });

  it("does nothing without a channel or without enough members", async () => {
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

  it("rejects outsiders and late confirmations", async () => {
    const { a, b } = await pair();
    const outsider = await addUser();
    expect((await click(outsider.discordId, `done:${WEEK}`)).last().embeds[0].title).toContain("cütlərin arasında deyilsən");
    vi.setSystemTime(Date.now() + 13 * DAY);
    expect(await confirmMeeting(a, WEEK)).toMatchObject({ status: "waiting" });
    vi.setSystemTime(Date.now() + 2 * DAY);
    expect((await click(b, `done:${WEEK}`)).last().embeds[0].title).toContain("Vaxt keçib");
    expect((await user(a)).azcPoints).toBe(0);
  });

  it("leaves on every click and offers a way back", async () => {
    const id = `new-${++counter}`;
    await click(id, "leave");
    const again = await click(id, "leave");
    expect((await user(id)).coffeeOptOut).toBe(true);
    expect(again.text()).toContain("coffee:join");
    await click(id, "join");
    expect((await user(id)).coffeeOptOut).toBe(false);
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

describe("Sunday reminder", () => {
  it("writes only to whoever has not confirmed, inside the thread", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const { client, channel, threads } = await round();
    await confirmMeeting(a.discordId, WEEK);
    vi.setSystemTime(new Date("2026-07-12T14:00:00Z"));
    await nudgePairs(client);
    expect(threads[0].sent).toHaveLength(2);
    expect(threads[0].sent[1].allowedMentions).toEqual({ users: [b.discordId] });
    expect(channel.sent).toHaveLength(1);
    await confirmMeeting(b.discordId, WEEK);
    await nudgePairs(client);
    expect(threads[0].sent).toHaveLength(2);
  });

  it("stays quiet for members who left and for pairs without a thread", async () => {
    const a = await addUser();
    await addUser();
    const env = await round();
    await db.user.update({ where: { id: a.id }, data: { leftAt: new Date() } });
    await nudgePairs(env.client);
    expect(env.threads[0].sent).toHaveLength(1);
    await db.user.update({ where: { id: a.id }, data: { leftAt: null } });
    await db.coffeePair.updateMany({ data: { threadId: env.channel.id } });
    await nudgePairs(env.client);
    expect(env.channel.sent).toHaveLength(1);
  });
});
