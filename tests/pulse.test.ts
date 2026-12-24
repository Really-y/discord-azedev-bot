import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pulseComponents } from "../src/components/pulse.js";
import { runPulse } from "../src/cron/pulse.js";
import {
  PULSE_DIMENSIONS,
  canOpenPulse,
  comparePulse,
  isPulseOver,
  nextDimension,
  summarisePulse,
} from "../src/domain/pulse.js";
import { db } from "../src/services/database.js";
import { postDailyQuestion } from "../src/services/dailyQuestion.js";
import { pulseQuestion } from "../src/services/pulse.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { fakeChannel, fakeId, fakeInteraction } from "./helpers/discord.js";

// Baku is UTC+4, so 12:00 there is 08:00 UTC. 2026-07-06 is a Monday.
const TUESDAY_NOON = "2026-07-07T08:00:00Z";
const THURSDAY_NOON = "2026-07-09T08:00:00Z";
const DAY = 86_400_000;

let channel: ReturnType<typeof fakeChannel>;
let edits: unknown[];
const client = () =>
  ({ channels: { fetch: vi.fn(async (id: string) => (id === channel.id ? channel : null)) } }) as never;
const at = (iso: string | number) => vi.setSystemTime(new Date(iso));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(TUESDAY_NOON) });
  await db.pulse.deleteMany();
  channel = fakeChannel();
  edits = [];
  channel.messages.fetch = vi.fn(async () => ({ edit: async (payload: unknown) => void edits.push(payload) }));
  await setSetting(SETTING_KEYS.communityChannelId, channel.id);
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

async function vote(pulseId: string, score: number | string, userId = fakeId()) {
  const customId = `pulse:vote:${pulseId}:${score}`;
  const interaction = fakeInteraction({ customId, userId });
  interaction.isButton = () => true;
  await pulseComponents.execute(interaction as never, customId.split(":").slice(1));
  return interaction.last();
}

const openPulse = async () => {
  await runPulse(client());
  return db.pulse.findFirstOrThrow({ where: { closedAt: null } });
};

describe("pulse rules", () => {
  it("rotates through all six dimensions", () => {
    let last: string | null = null;
    const seen = Array.from({ length: 7 }, () => (last = nextDimension(last)));
    expect(seen).toEqual([...PULSE_DIMENSIONS, "belonging"]);
    expect(nextDimension("retired")).toBe("belonging");
  });

  it("opens from Tuesday noon and, late, only in daytime until Wednesday noon", () => {
    const open: [string, number, boolean][] = [
      ["2026-07-07", 11, false], ["2026-07-07", 12, true], ["2026-07-07", 21, false],
      ["2026-07-08", 3, false], ["2026-07-08", 9, true], ["2026-07-08", 12, false], ["2026-07-06", 12, false],
    ];
    for (const [day, hour, expected] of open) expect(canOpenPulse(day, hour)).toBe(expected);
  });

  it("is over from Thursday noon on, also across a new year", () => {
    expect(isPulseOver("2026-07-06", "2026-07-09", 11)).toBe(false);
    expect(isPulseOver("2026-07-06", "2026-07-09", 12)).toBe(true);
    expect(isPulseOver("2026-07-07", "2026-07-10", 0)).toBe(true);
    expect(isPulseOver("2026-12-28", "2026-12-31", 11)).toBe(false);
    expect(isPulseOver("2026-12-28", "2027-01-01", 0)).toBe(true);
  });

  it("summarises five or more votes and refuses fewer", () => {
    expect(summarisePulse([5, 5, 5, 5])).toBeNull();
    expect(summarisePulse([1, 2, 3, 4, 5])).toEqual({ votes: 5, average: 3, distribution: [1, 1, 1, 1, 1] });
  });

  it("treats differences that may be chance as no change", () => {
    const result = (average: number, votes: number) => ({ average, votes });
    expect(comparePulse(result(3.6, 8), result(3.2, 8))).toBe("same");
    expect(comparePulse(result(3.6, 80), result(3.2, 80))).toBe("up");
    expect(comparePulse(result(4.4, 8), result(3.2, 8))).toBe("up");
    expect(comparePulse(result(3, 8), result(4.1, 8))).toBe("down");
    expect(comparePulse(result(3, 8), result(3, 8))).toBe("same");
  });
});

describe("weekly pulse", () => {
  it("is off without a community channel", async () => {
    await setSetting(SETTING_KEYS.communityChannelId, "");
    await runPulse(client());
    expect(await db.pulse.count()).toBe(0);
  });

  it("posts one question a week, however often the job runs", async () => {
    const pulse = await openPulse();
    at(Date.parse(TUESDAY_NOON) + 60 * 60_000);
    await runPulse(client());
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].components[0]).toMatchObject({ components: { length: 5 } });
    expect(pulse).toMatchObject({ week: "2026-W28", dimension: "belonging", channelId: channel.id });
    expect(pulse.messageId).not.toBeNull();
    expect(pulse.secret).toHaveLength(64);
  });

  it("closes the question but posts no result once the channel is off", async () => {
    const { id } = await openPulse();
    for (const score of [5, 4, 4, 3, 5]) await vote(id, score);
    await setSetting(SETTING_KEYS.communityChannelId, "off");
    at(THURSDAY_NOON);
    await runPulse(client());
    await runPulse(client());
    expect(channel.sent).toHaveLength(1);
    expect(edits).toHaveLength(1);
  });

  it("retries the same pulse when posting failed", async () => {
    const send = channel.send;
    channel.send = vi.fn(async () => {
      throw new Error("down");
    });
    await expect(runPulse(client())).rejects.toThrow("down");
    channel.send = send;
    await runPulse(client());
    expect(channel.sent).toHaveLength(1);
    expect(await db.pulse.count()).toBe(1);
  });

  it("lets members change their vote and never stores who they are", async () => {
    const { id } = await openPulse();
    const userId = fakeId();
    const first = await vote(id, 2, userId);
    expect(first).toMatchObject({ method: "reply", ephemeral: true });
    expect(first.content).toContain("2/5");
    await Promise.all([vote(id, 4, userId), vote(id, 4, userId)]);
    const responses = await db.pulseResponse.findMany({ where: { pulseId: id } });
    expect(responses.map((r) => r.score)).toEqual([4]);
    expect(JSON.stringify(responses)).not.toContain(userId);
    expect(await db.user.count({ where: { discordId: userId } })).toBe(0);
  });

  it("closes on Thursday, erases the secret and posts the result once", async () => {
    const { id } = await openPulse();
    for (const score of [5, 4, 4, 3, 5, 5, 5, 4, 4, 4]) await vote(id, score);
    at(Date.parse(THURSDAY_NOON) - 60_000);
    await runPulse(client());
    expect(await db.pulse.findUnique({ where: { id } })).toMatchObject({ closedAt: null });
    at(THURSDAY_NOON);
    await runPulse(client());
    await runPulse(client());
    const closed = await db.pulse.findUniqueOrThrow({ where: { id } });
    expect(closed.secret).toBeNull();
    expect(closed.closedAt).not.toBeNull();
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ components: [] });
    expect(channel.sent).toHaveLength(2);
    expect(channel.sent[1].embeds[0].description).toContain("4,3");
    expect((await vote(id, 1)).content).toBe("Bu sorğu artıq bağlanıb.");
  });

  it("gives no figure from which the last vote could be worked out", async () => {
    const { id } = await openPulse();
    for (const score of [1, 1, 1, 1, 4]) await vote(id, score);
    at(THURSDAY_NOON);
    await runPulse(client());
    const { description } = channel.sent[1].embeds[0];
    expect(description).toContain("**aşağı**");
    expect(description).not.toMatch(/1,6|5 cavab/);
  });

  it("continues in the next daily question, once, and only with a daily channel", async () => {
    await db.dailyQuestion.deleteMany();
    const talk = async () => {
      const { id } = await openPulse();
      for (const score of [5, 4, 4, 3, 5]) await vote(id, score);
      vi.setSystemTime(Date.now() + 2 * DAY);
      await runPulse(client());
      return channel.sent.at(-1)!.embeds[0].description!;
    };
    expect(await talk()).toContain("Söhbət üçün: ");
    expect(await pulseQuestion("az")).not.toBeNull();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "9");
    vi.setSystemTime(Date.now() + 5 * DAY);
    expect(await talk()).toContain("Növbəti günün sualı bu mövzuda olacaq");

    vi.setSystemTime(Date.now() + 22 * 3_600_000);
    const next = (await pulseQuestion("az"))!;
    expect(next.question).toMatch(/^\p{Lu}.*\?/u);
    await db.dailyQuestion.deleteMany();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, channel.id);
    await postDailyQuestion(client());
    expect((await db.dailyQuestion.findFirstOrThrow()).question).toBe(next.question);
    // An admin who replaces it does not want it back.
    for (let i = 0; i < 2; i++) {
      await postDailyQuestion(client(), { replace: true });
      expect((await db.dailyQuestion.findFirstOrThrow()).question).not.toBe(next.question);
    }
    await db.dailyQuestion.deleteMany();
    await db.setting.deleteMany({ where: { key: "PULSE_ASKED" } });
    vi.setSystemTime(Date.now() + 2 * DAY);
    expect(await pulseQuestion("az")).toBeNull();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "");
  });

  it("shows no numbers when fewer than five voted", async () => {
    const { id } = await openPulse();
    for (const score of [1, 1, 1, 1]) await vote(id, score);
    at(THURSDAY_NOON);
    await runPulse(client());
    expect(channel.sent).toHaveLength(1);
    expect(JSON.stringify(edits)).toContain("5-dən az cavab");
  });

  it("recovers from downtime: closes the old pulse before opening the next", async () => {
    const old = await openPulse();
    for (const score of [3, 3, 3, 3, 3]) await vote(old.id, score);
    at(Date.parse(TUESDAY_NOON) + 7 * DAY); // Tuesday noon of the next week
    await runPulse(client());
    const open = await db.pulse.findMany({ where: { closedAt: null } });
    expect(open.map((p) => p.dimension)).toEqual(["competence"]);
    expect(channel.sent.map((m: { embeds: { title?: string }[] }) => m.embeds[0].title)).toEqual([
      "📊 Həftənin sorğusu",
      "📊 Nəticə: mənsubluq hissi",
      "📊 Həftənin sorğusu",
    ]);
  });

  it("still closes and erases the secret when the feature was turned off", async () => {
    const { id } = await openPulse();
    await setSetting(SETTING_KEYS.communityChannelId, "");
    at(THURSDAY_NOON);
    await runPulse(client());
    expect(await db.pulse.findUnique({ where: { id } })).toMatchObject({ secret: null });
  });

  it("compares with the last time the same dimension was asked", async () => {
    const before = await db.pulse.create({
      data: { week: "2026-W20", dimension: "belonging", openedAt: new Date("2026-05-11"), closedAt: new Date("2026-05-14") },
    });
    await db.pulseResponse.createMany({
      data: [1, 2, 2, 2, 3, 1, 2, 2, 2, 3].map((score, i) => ({ pulseId: before.id, voterKey: String(i), score })),
    });
    await db.pulse.create({
      data: { week: "2026-W27", dimension: "usefulness", openedAt: new Date("2026-06-29"), closedAt: new Date("2026-07-02") },
    });
    const { id, dimension } = await openPulse();
    expect(dimension).toBe("belonging");
    for (let i = 0; i < 10; i++) await vote(id, 4);
    at(THURSDAY_NOON);
    await runPulse(client());
    expect(channel.sent[1].embeds[0].description).toContain("orta bal 2,0 idi, indi ondan yüksəkdir");
  });

  it.each(["az", "en"])("renders every dimension (%s)", async (lang) => {
    await setSetting(SETTING_KEYS.language, lang);
    for (let week = 0; week < 6; week++) {
      at(Date.parse(TUESDAY_NOON) + week * 7 * DAY);
      const { id } = await openPulse();
      for (const score of [1, 3, 4, 5, 5]) await vote(id, score);
      at(Date.parse(THURSDAY_NOON) + week * 7 * DAY);
      await runPulse(client());
    }
    expect(channel.sent).toHaveLength(12);
    expect(JSON.stringify([channel.sent, edits])).not.toMatch(/\{\w+\}|undefined|NaN/);
  });

  it("answers malformed and unknown buttons without storing anything", async () => {
    const { id } = await openPulse();
    for (const [pulseId, score] of [[id, "6"], [id, "0"], [id, ""], ["nope", "3"], ["", "3"]]) {
      expect((await vote(pulseId, score)).content).toBe("Bu sorğu artıq bağlanıb.");
    }
    expect(await db.pulseResponse.count()).toBe(0);
  });
});
