import { readFileSync } from "node:fs";
import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ayarCommand } from "../src/commands/ayar.js";
import { shopCommand } from "../src/commands/shop.js";
import { celebrate } from "../src/services/celebrations.js";
import { db } from "../src/services/database.js";
import { roleForLevel, syncRoles } from "../src/services/gamification.js";
import { loadCommunityHealth } from "../src/services/health.js";
import { homeGuildId, isHomeGuild, resolveHomeGuild } from "../src/services/homeGuild.js";
import { cleanUp } from "../src/services/housekeeping.js";
import { giveThanks } from "../src/services/kudos.js";
import { deleteMemberData, resumeTracking } from "../src/services/memberData.js";
import { claimIntro } from "../src/services/newcomers.js";
import { preparePulse, votePulse } from "../src/services/pulse.js";
import { SETTING_KEYS, getPingRoleId, getRoleIds, setSetting } from "../src/services/settings.js";
import { ensureSetup } from "../src/services/setup.js";
import { addDays, dayKeyToDate } from "../src/utils/time.js";
import { exposeLinks, plainText } from "../src/utils/text.js";
import { emptyCounts } from "../src/domain/metrics.js";
import { fakeGuild, fakeId, fakeInteraction, fakeMember, fakeUser } from "./helpers/discord.js";

const DAY = 86_400_000;
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
const rawDatabase = () => readFileSync((process.env.DATABASE_URL as string).slice("file:".length), "latin1");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await db.setting.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("erasing", () => {
  it("leaves no trace of deleted members in the database file", async () => {
    const ids = Array.from({ length: 40 }, fakeId);
    await db.user.createMany({ data: ids.map((discordId, i) => ({ discordId, username: `secretname${i}x` })) });
    for (const id of ids.slice(0, 20)) await deleteMemberData(id);
    await cleanUp();
    const raw = rawDatabase();
    for (let i = 0; i < 40; i++) expect(raw.includes(`secretname${i}x`)).toBe(i >= 20);
  });

  it("forgets who thanked whom after a day", async () => {
    const [giver, receiver] = [fakeUser(), fakeUser()];
    await giveThanks({ giver, receiver: { ...receiver, isMember: true } });
    const entry = () => db.transaction.findFirstOrThrow({ where: { user: { discordId: receiver.id } } });
    await cleanUp();
    expect((await entry()).description).toMatch(/^Thanks received #\w{16}$/);
    // The database sets this column with its own, real clock.
    await db.transaction.updateMany({ data: { createdAt: new Date(Date.now() - DAY - 60_000) } });
    await cleanUp();
    expect((await entry()).description).toBe("Thanks received");
  });

  it("takes back the vote in an open poll", async () => {
    const pulse = await preparePulse("c");
    const [leaves, stays] = [fakeId(), fakeId()];
    for (const id of [leaves, stays]) await votePulse(pulse!.id, id, 4);
    await deleteMemberData(leaves);
    expect(await db.pulseResponse.count()).toBe(1);
  });

  it("does not give a second introduction", async () => {
    const id = fakeId();
    expect((await claimIntro(id, "a")).status).toBe("claimed");
    await deleteMemberData(id);
    expect(await resumeTracking(id, "a")).toBe(true);
    expect(await resumeTracking(id, "a")).toBe(false);
    expect((await claimIntro(id, "a")).status).toBe("already_posted");
  });
});

it("pays for three thanks a day and still counts the rest", async () => {
  const receiver = { ...fakeUser(), isMember: true };
  for (let i = 0; i < 6; i++) {
    expect((await giveThanks({ giver: fakeUser(), receiver })).status).toBe("ok");
  }
  const row = await db.user.findUniqueOrThrow({ where: { discordId: receiver.id }, include: { activity: true, transactions: true } });
  expect(row.activity[0].thanksReceived).toBe(6);
  expect(row.transactions.filter(({ description }) => description?.startsWith("Thanks"))).toHaveLength(3);
});

it("does not let /health show which group a leaving member was in", async () => {
  const today = "2026-07-08";
  for (let i = 0; i < 12; i++) {
    const days = Array.from({ length: 6 }, (_, d) => addDays(today, -1 - d * 4));
    await db.user.create({
      data: {
        discordId: `r${i}`, username: "r", lastActive: dayKeyToDate(days[0]),
        activity: { create: days.map((day) => ({ ...emptyCounts(), messages: 1, day })) },
      },
    });
  }
  const before = await loadCommunityHealth();
  expect(before?.report.lifecycle).toMatchObject({ regular: 12, cooling: "few" });
  // The hidden group must not follow from the share either.
  expect(before?.report.coolingShare).toBe("few");
  await db.user.update({ where: { discordId: "r0" }, data: { leftAt: new Date() } });
  expect(await loadCommunityHealth()).toEqual(before);
  advance(DAY);
  expect((await loadCommunityHealth())?.report.lifecycle.regular).toBe(11);
});

describe("roles", () => {
  const everything = new PermissionsBitField(PermissionsBitField.All);
  /** A role without server permissions that has `allow` in one channel. */
  function guildWith(allow: bigint, isPrivate: boolean, deny = 0n) {
    const guild: any = fakeGuild();
    const role: any = { id: fakeId(), name: "Lounge", managed: false, permissions: new PermissionsBitField(0n) };
    guild.roles.cache.set(role.id, role);
    guild.roles.fetch = async (id: string) => guild.roles.cache.get(id) ?? null;
    guild.members.me = { permissions: everything, roles: { highest: { comparePositionTo: () => 1 } } };
    guild.channels.cache.set("room", {
      permissionsFor: () => new PermissionsBitField(isPrivate ? 0n : PermissionsBitField.All),
      permissionOverwrites: { cache: new Map([[role.id, { allow: new PermissionsBitField(allow), deny: new PermissionsBitField(deny) }]]) },
    });
    return { guild, role };
  }
  const choose = async ({ guild, role }: ReturnType<typeof guildWith>, admin: boolean) => {
    const interaction = fakeInteraction({ guild, admin, userId: "helper", options: { subcommand: "role", type: "ping_role", role } });
    await ayarCommand.execute(interaction as never);
    return (await getPingRoleId()) === role.id;
  };

  beforeEach(() => setSetting(SETTING_KEYS.adminUserIds, "helper"));

  it("refuses powers that come from channel permissions, for every admin", async () => {
    const staff = guildWith(PermissionFlagsBits.ManageMessages, false);
    expect(await choose(staff, false)).toBe(false);
    expect(await choose(staff, true)).toBe(false);
    expect(await choose(guildWith(0n, false), false)).toBe(true);
  });

  it("lets only those who manage roles offer more than a label", async () => {
    const lounge = guildWith(PermissionFlagsBits.ViewChannel, true);
    expect(await choose(lounge, false)).toBe(false);
    const sell = fakeInteraction({ guild: lounge.guild, userId: "helper", options: { subcommand: "add", name: "x", price: 1, role: lounge.role } });
    await shopCommand.execute(sell as never);
    expect(await db.shopItem.count()).toBe(0);
    expect(sell.text()).toContain("icazələri dəyişir");
    expect(await choose(lounge, true)).toBe(true);

    const muted = guildWith(0n, false, PermissionFlagsBits.SendMessages);
    expect(await choose(muted, false)).toBe(false);
    const wide = guildWith(0n, false);
    wide.role.permissions = new PermissionsBitField(PermissionFlagsBits.Connect | PermissionFlagsBits.PrioritySpeaker);
    expect(await choose(wide, false)).toBe(false);

    lounge.role.name = "Veteran";
    await ensureSetup(lounge.guild, "core", "az");
    expect((await getRoleIds()).veteran).not.toBe(lounge.role.id);
  });

  it("checks a level role again before giving it", async () => {
    for (const [allow, times] of [[0n, 1], [PermissionFlagsBits.ManageMessages, 0]] as const) {
      const { guild, role } = guildWith(allow, false);
      const member = fakeMember();
      guild.members.fetch = async () => Object.assign(member, { guild });
      await setSetting(SETTING_KEYS.veteranRoleId, role.id);
      await syncRoles(guild, member.id, 10);
      expect(member.roles.add).toHaveBeenCalledTimes(times);
    }
  });
});

it("gives the role of the highest level reached", async () => {
  const roles = { activ: "r5", veteran: "r10", elit: "r20" };
  await setSetting(SETTING_KEYS.activMemberRoleId, roles.activ);
  await setSetting(SETTING_KEYS.veteranRoleId, roles.veteran);
  await setSetting(SETTING_KEYS.elitRoleId, roles.elit);
  const expected = [[4, null], [5, "r5"], [9, "r5"], [10, "r10"], [19, "r10"], [20, "r20"], [50, "r20"]] as const;
  for (const [level, role] of expected) expect(await roleForLevel(level)).toBe(role);
});

it("hands out the role with the level, also to those who want no congratulations", async () => {
  await setSetting(SETTING_KEYS.activMemberRoleId, "r5");
  const guild = fakeGuild();
  const member = Object.assign(fakeMember(), { guild });
  guild.members.fetch = async () => member as never;
  const role = { id: "r5", managed: false, permissions: new PermissionsBitField(0n) };
  guild.members.me = { permissions: new PermissionsBitField(PermissionsBitField.All), roles: { highest: { comparePositionTo: () => 1 } } };
  guild.roles.fetch = async () => role;
  guild.roles.cache.set("r5", role);
  await db.user.create({ data: { discordId: member.id, username: "", levelUpNotices: false } });
  const send = vi.fn(async () => undefined);
  await celebrate(guild as never, { send }, member.id, [{ type: "achievement", key: "mentor", emoji: "", points: 1 }], "az");
  expect(member.roles.add).not.toHaveBeenCalled();
  await celebrate(guild as never, { send }, member.id, [{ type: "level_up", level: 5 }], "az");
  expect(member.roles.add).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();

  // Congratulations name only a role that the member really got.
  await db.user.updateMany({ where: { discordId: member.id }, data: { levelUpNotices: true } });
  const said = async (...events: Parameters<typeof celebrate>[3]) => {
    send.mockClear();
    await celebrate(guild as never, { send }, member.id, events, "az");
    return JSON.stringify(send.mock.calls);
  };
  const level = { type: "level_up", level: 5 } as const;
  const mentor = { type: "achievement", key: "mentor", emoji: "", points: 1 } as const;
  expect(await said(level)).toContain("yeni rol qazandı: <@&r5>");
  expect(await said(mentor)).toContain("başqalarına kömək edir");
  expect(await said({ type: "level_up", level: 6 })).toBe("[]");
  const { add } = member.roles;
  Object.assign(member, { pending: true });
  expect(await said(level, mentor)).toContain("yeni səviyyəyə çatdı");
  Object.assign(member, { pending: false });
  guild.members.me.roles.highest.comparePositionTo = () => -1;
  expect(await said(level)).toContain("yeni səviyyəyə çatdı");
  guild.members.me.roles.highest.comparePositionTo = () => 1;
  member.roles.add = vi.fn(async () => { throw new Error("no"); }) as never;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await said(level)).toContain("yeni səviyyəyə çatdı");
  member.roles.add = add;
});

it("takes back the vote of someone whose data was already deleted", async () => {
  const id = fakeId();
  await deleteMemberData(id);
  await db.pulse.deleteMany();
  const pulse = await db.pulse.create({ data: { week: "2026-W01", dimension: "energy", openedAt: new Date(), secret: "s".repeat(64) } });
  await votePulse(pulse.id, id, 1);
  expect(await db.pulseResponse.count()).toBe(1);
  expect(await deleteMemberData(id)).toBe(false);
  expect(await db.pulseResponse.count()).toBe(0);
  await db.pulse.deleteMany();
});

describe("home server", () => {
  const client = (...ids: string[]) => {
    const cache = new Map(ids.map((id) => [id, { id }]));
    return { guilds: { cache: Object.assign(cache, { first: () => cache.values().next().value }) } } as never;
  };

  it("remembers the first server and ignores later ones", async () => {
    await resolveHomeGuild(client("a", "b"));
    expect(homeGuildId()).toBeNull();
    expect(isHomeGuild("a")).toBe(false);
    await resolveHomeGuild(client("a"));
    await resolveHomeGuild(client("b", "a"));
    expect([isHomeGuild("a"), isHomeGuild("b")]).toEqual([true, false]);
    // Removed from its server, the bot does not hand its data to another one.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await resolveHomeGuild(client("b"));
    expect(homeGuildId()).toBeNull();
    await resolveHomeGuild(client("b", "a"));
    expect(isHomeGuild("a")).toBe(true);
  });
});

it("shows where every link leads", () => {
  for (const text of ["[a](https://b) [c](https://d)", "[a](<https://b>)", "[[a]](https://b)"]) {
    expect(exposeLinks(text)).not.toContain("](");
    expect(plainText(text)).not.toContain("](");
  }
  expect(exposeLinks("`list[0]` və https://azedev.com")).toBe("`list[0]` və https://azedev.com");
});
