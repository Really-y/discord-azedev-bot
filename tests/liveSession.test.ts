import { ChannelType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveSessionComponents } from "../src/components/liveSession.js";
import { suggestsLiveSession } from "../src/domain/health.js";
import type { RuleKey } from "../src/domain/health.js";
import { parseStart, suggestTime } from "../src/domain/liveSession.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { localMoment } from "../src/utils/time.js";
import { fakeChannel, fakeGuild, fakeId, fakeInteraction } from "./helpers/discord.js";
import type { FakeInteractionOptions } from "./helpers/discord.js";

/** Monday, 13:00 in Baku. */
const NOW = new Date("2026-07-06T09:00:00Z");

describe("the time of a session", () => {
  it("reads clocks in Baku", () => {
    expect(localMoment("2026-07-09", "20:00")).toEqual(new Date("2026-07-09T16:00:00Z"));
    expect(localMoment("2026-01-01", "00:30")).toEqual(new Date("2025-12-31T20:30:00Z"));
  });

  it("suggests the liveliest hour three days ahead, or the evening", () => {
    expect(suggestTime("2026-07-06", 9)).toEqual({ date: "09.07.2026", time: "09:00" });
    expect(suggestTime("2026-12-30", null)).toEqual({ date: "02.01.2027", time: "20:00" });
    for (let hour = 0; hour < 24; hour++) expect(parseStart(suggestTime("2026-07-06", hour), NOW)).toBeInstanceOf(Date);
  });

  it("takes only real dates and times", () => {
    const parse = (date: string, time = "20:00") => parseStart({ date, time }, NOW);
    expect(parse(" 9.7.2026 ", "9:05")).toEqual(new Date("2026-07-09T05:05:00Z"));
    for (const date of ["", "sabah", "09/07/2026", "09.07.26", "31.02.2027", "00.07.2026", "09.13.2026", "2026-07-09", "09.07.2026 x"]) {
      expect(parse(date), date).toBe("date");
    }
    for (const time of ["", "axşam", "24:00", "20:60", "20", "20.00", "8:5", "8 PM"]) {
      expect(parse("09.07.2026", time), time).toBe("time");
    }
  });

  it("refuses the past and more than 60 days ahead", () => {
    const parse = (date: string, time: string) => parseStart({ date, time }, NOW);
    expect(parse("06.07.2026", "13:00")).toBe("past");
    expect(parse("06.07.2026", "13:01")).toBeInstanceOf(Date);
    expect(parse("04.09.2026", "23:59")).toBeInstanceOf(Date);
    expect(parse("05.09.2026", "00:00")).toBe("far");
  });
});

describe("the button under the report", () => {
  const plan = (step: RuleKey | null, later: RuleKey[] = []) =>
    ({ step: step && { key: step, value: 0, week: 1 }, later, followUps: [], given: [] });

  it("shows when a step is a live session, now or later", () => {
    expect(suggestsLiveSession(plan("weekly_drop"))).toBe(true);
    expect(suggestsLiveSession(plan("cooling", ["weekly_drop"]))).toBe(true);
    expect(suggestsLiveSession(plan("cooling", ["helping"]))).toBe(false);
    expect(suggestsLiveSession(plan(null))).toBe(false);
  });
});

describe("creating and announcing a session", () => {
  const { CreateEvents, ViewChannel, Connect } = PermissionFlagsBits;
  let community: ReturnType<typeof fakeChannel>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    await db.setting.deleteMany();
    community = fakeChannel();
    await setSetting(SETTING_KEYS.language, "en");
    await setSetting(SETTING_KEYS.communityChannelId, community.id);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const serverWith = (permissions: bigint = CreateEvents) => {
    const events = new Map<string, any>();
    const scheduledEvents = {
      create: vi.fn(async (options: any) => {
        const id = fakeId();
        const event = {
          id, name: options.name, status: 1, scheduledStartAt: options.scheduledStartTime,
          scheduledStartTimestamp: options.scheduledStartTime.getTime(), channelId: options.channel?.id ?? null,
          entityMetadata: options.entityMetadata ?? null, url: `https://discord.com/events/1/${id}`,
        };
        events.set(id, event);
        return event;
      }),
      fetch: vi.fn(async ({ guildScheduledEvent: id }: { guildScheduledEvent?: string }) => {
        if (!id) return { find: (matches: (event: unknown) => boolean) => [...events.values()].find(matches) };
        if (!events.has(id)) throw Object.assign(new Error("Unknown Event"), { code: 10070 });
        return events.get(id);
      }),
    };
    const guild = { ...fakeGuild(), scheduledEvents, client: { channels: { fetch: async () => community } } };
    Object.assign(guild.members, { me: { permissions: new PermissionsBitField(permissions) } });
    return { guild, events, scheduledEvents };
  };
  const voiceWith = (permissions: bigint) =>
    ({ ...fakeChannel(), type: ChannelType.GuildVoice, permissionsFor: () => new PermissionsBitField(permissions) });

  const run = async (guild: unknown, customId: string, extra: FakeInteractionOptions = {}) => {
    const interaction = fakeInteraction({ admin: true, guild, customId, ...extra });
    const [, ...args] = customId.split(":");
    await liveSessionComponents.execute(interaction as never, args);
    return interaction;
  };
  const FIELDS = { title: "What I'm working on", date: "09.07.2026", time: "20:00", place: "https://meet.example/abc" };
  const submit = (guild: unknown, fields: object = {}, chosen?: Record<string, unknown>) =>
    run(guild, "session:submit", { fields: { ...FIELDS, ...fields }, chosen });
  const announceId = (interaction: Awaited<ReturnType<typeof run>>) =>
    (interaction.last().components as any)[0].components[0].custom_id as string;

  it("asks for admin rights at every step", async () => {
    const { guild, scheduledEvents } = serverWith();
    for (const [customId, extra] of [["session:new:19", {}], ["session:submit", { fields: FIELDS }], ["session:announce:1", {}]] as const) {
      const denied = await run(guild, customId, { admin: false, ...extra });
      expect(denied.sent).toMatchObject([{ content: "Only bot admins can create a live session.", ephemeral: true }]);
      expect(denied.modals).toEqual([]);
    }
    expect(scheduledEvents.create).not.toHaveBeenCalled();
    expect(community.sent).toEqual([]);
  });

  it.each(["az", "en"] as const)("opens a valid form with a suggested time (%s)", async (lang) => {
    await setSetting(SETTING_KEYS.language, lang);
    const values = async (customId: string) =>
      ((await run(serverWith().guild, customId)).modals[0] as any).components.map(({ component }: any) => component.value);
    const title = lang === "az" ? "Nə üzərində işləyirəm" : "What I'm working on";
    expect(await values("session:new:19")).toEqual([title, "09.07.2026", "19:00", undefined, undefined]);
    // No known hour, and hours that no report would give.
    for (const hour of ["", "24", "x"]) expect((await values(`session:new:${hour}`))[2]).toBe("20:00");
  });

  it("names the missing permission before anyone fills in the form", async () => {
    const { guild } = serverWith(0n);
    const refused = await run(guild, "session:new:19");
    expect(refused.modals).toEqual([]);
    expect(refused.last()).toMatchObject({ ephemeral: true });
    expect(refused.text()).toContain("in the server: Create Events.");
  });

  it("creates an event outside of Discord's channels with a place and an end", async () => {
    const { guild, scheduledEvents } = serverWith();
    const reply = await submit(guild);
    expect(scheduledEvents.create).toHaveBeenCalledWith(expect.objectContaining({
      name: "What I'm working on", entityType: 3, privacyLevel: 2, entityMetadata: { location: FIELDS.place },
      scheduledStartTime: new Date("2026-07-09T16:00:00Z"), scheduledEndTime: new Date("2026-07-09T17:00:00Z"),
    }));
    expect(reply.sent[0].ephemeral).toBe(true);
    expect(reply.last().embeds[0].title).toContain("Session created");
    expect(reply.text()).toContain("https://discord.com/events/1/");
    // Nothing is posted before the admin asks for it.
    expect(community.sent).toEqual([]);
  });

  it("checks the voice channel and prefers it over a written place", async () => {
    const { guild, scheduledEvents } = serverWith();
    const closed = voiceWith(CreateEvents);
    const refused = await submit(guild, {}, { voice: closed });
    expect(refused.text()).toContain(`in <#${closed.id}>: View Channel, Connect.`);
    expect(scheduledEvents.create).not.toHaveBeenCalled();
    const voice = voiceWith(CreateEvents | ViewChannel | Connect);
    await submit(guild, {}, { voice });
    expect(scheduledEvents.create.mock.calls[0][0]).toMatchObject({ entityType: 2, channel: voice });
    expect(scheduledEvents.create.mock.calls[0][0]).not.toHaveProperty("entityMetadata");
  });

  it("gives the entered text back when something is wrong", async () => {
    const { guild, scheduledEvents } = serverWith();
    const cases = [
      [{ date: "31.02.2027" }, "for example 09.07.2026"], [{ time: "25:00" }, "Write it like 20:00"],
      [{ date: "01.07.2026" }, "already passed"], [{ date: "01.12.2026" }, "at most 60 days"], [{ place: " " }, "has no place"],
    ] as const;
    for (const [fields, reason] of cases) {
      const text = (await submit(guild, { title: "Kod gecəsi", ...fields })).last().embeds[0].description;
      expect(text).toContain(reason);
      expect(text).toContain("Name: Kod gecəsi");
      for (const value of Object.values(fields)) expect(text).toContain(value.trim());
    }
    expect(scheduledEvents.create).not.toHaveBeenCalled();
    scheduledEvents.create.mockRejectedValueOnce(new Error("Missing Access"));
    const failed = await submit(guild);
    expect(failed.text()).toContain("Discord did not accept the session");
    expect(failed.text()).toContain("Date: 09.07.2026");
  });

  it("creates the same session once, whoever submits it", async () => {
    const { guild, events } = serverWith();
    const replies = await Promise.all([submit(guild), submit(guild)]);
    expect(events.size).toBe(1);
    expect(replies.map((reply) => reply.last().embeds[0].title)).toEqual(["✅ Session created", "This session already exists"]);
    expect(announceId(replies[1])).toBe(announceId(replies[0]));
    await submit(guild, { time: "21:00" });
    expect(events.size).toBe(2);
  });

  it("announces once, without pinging anyone", async () => {
    const { guild } = serverWith();
    const created = await submit(guild, { title: "@everyone **gəlin**" });
    const presses = await Promise.all([1, 2].map(() => run(guild, announceId(created))));
    expect(community.sent).toHaveLength(1);
    expect(community.sent[0].allowedMentions).toEqual({ parse: [] });
    expect(community.sent[0].content).toContain("\\*\\*gəlin\\*\\*");
    expect(community.sent[0].content).toContain("<t:1783612800:F>");
    for (const press of presses) {
      expect(press.last()).toMatchObject({ components: [] });
      expect(press.text()).toContain("Announcement posted");
    }
  });

  it("keeps the button when the announcement fails, and says when the session is gone", async () => {
    const { guild, events } = serverWith();
    const button = announceId(await submit(guild));
    const { send } = community;
    community.send = async () => { throw new Error("Missing Permissions"); };
    const failed = await run(guild, button);
    expect(failed.sent).toMatchObject([{ method: "followUp", ephemeral: true }]);
    expect(failed.text()).toContain("could not write");
    community.send = send;
    events.clear();
    expect((await run(guild, button)).text()).toContain("no longer planned");
    expect(community.sent).toEqual([]);
  });

  it("offers no announcement without a community channel", async () => {
    await setSetting(SETTING_KEYS.communityChannelId, "off");
    const reply = await submit(serverWith().guild);
    expect(reply.last().components).toEqual([]);
    expect(reply.text()).toContain("/ayar channel");
  });
});
