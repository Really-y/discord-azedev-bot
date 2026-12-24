import { ChannelFlags, ChannelFlagsBitField, ChannelType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ayarCommand } from "../src/commands/ayar.js";
import { notifyCommand, notifyComponents, readyAnnouncement } from "../src/commands/notify.js";
import { tAdmin } from "../src/i18n/admin.js";
import { db } from "../src/services/database.js";
import {
  clearSettingsCache,
  getAdminUserIds,
  getChannelIds,
  getDailyHour,
  getGreeterRoleId,
  getLang,
  getRoleIds,
  setSetting,
  SETTING_KEYS,
} from "../src/services/settings.js";
import { ensureSetup, isPlainRole, roleProblem } from "../src/services/setup.js";
import { fakeChannel, fakeGuild, fakeId, fakeInteraction, fakeUser } from "./helpers/discord.js";

interface GuildOptions {
  permissions?: bigint[];
}

function setupGuild({ permissions = [PermissionFlagsBits.Administrator] }: GuildOptions = {}) {
  const guild: any = fakeGuild();
  const fetchFrom = (cache: Map<string, unknown>, code: number) =>
    vi.fn(async (id: string) => {
      if (cache.has(id)) return cache.get(id);
      throw Object.assign(new Error("Unknown"), { code });
    });
  const { channels, roles } = guild;
  channels.fetch = fetchFrom(channels.cache, 10003);
  roles.fetch = fetchFrom(roles.cache, 10011);
  channels.create = vi.fn(async (input: any) => addChannel(guild, input.name, Boolean(input.permissionOverwrites)));
  roles.create = vi.fn(async (input: any) => addRole(guild, input.name));
  guild.members.me = {
    id: "bot",
    permissions: new PermissionsBitField(permissions),
    roles: { highest: { comparePositionTo: () => 1 } },
  };
  return guild;
}
function addChannel(guild: any, name: string, isPrivate = false) {
  const channel = fakeChannel();
  Object.assign(channel, {
    name,
    type: ChannelType.GuildText,
    permissionsFor: (target: { id: string }) =>
      new PermissionsBitField(target.id === guild.id && isPrivate ? 0n : PermissionsBitField.All),
  });
  guild.channels.cache.set(channel.id, channel);
  return channel;
}
function addRole(guild: any, name: string, permissions = 0n) {
  const role = { id: fakeId(), name, managed: false, permissions: new PermissionsBitField(permissions), members: new Map() };
  guild.roles.cache.set(role.id, role);
  return role;
}

beforeEach(async () => {
  await db.setting.deleteMany();
  clearSettingsCache();
  delete process.env.ADMIN_USER_IDS;
});

async function ayar(guild: unknown, options: Record<string, unknown>, who: { userId?: string; admin?: boolean } = { admin: true }) {
  const interaction = fakeInteraction({ guild, options, ...who });
  await ayarCommand.execute(interaction as never);
  expect(interaction.text()).not.toMatch(/\{\w+\}/);
  expect(interaction.sent[0]).toMatchObject({ method: "deferReply", ephemeral: true });
  return interaction.last();
}

describe("setup", () => {
  it("creates only the original items at startup", async () => {
    const guild = setupGuild();
    await ensureSetup(guild, "core", "az");
    expect(guild.channels.create.mock.calls.map(([input]: any) => input.name)).toEqual([
      "daily-question", "coffee-roulette", "leaderboard",
    ]);
    expect(guild.roles.create.mock.calls.map(([input]: any) => input.name)).toEqual([
      "Active Member", "Veteran", "Elite",
    ]);
    expect(guild.channels.create.mock.calls[0][0].topic).toBe(tAdmin("az", "topic_daily"));
    expect((await getChannelIds()).community).toBe("");
  });

  it("adds the rest with /ayar setup and creates nothing twice", async () => {
    const guild = setupGuild();
    await ensureSetup(guild, "core", "az");
    await Promise.all([ayar(guild, { subcommand: "setup" }), ayar(guild, { subcommand: "setup" })]);
    await ayar(guild, { subcommand: "setup" });
    expect(guild.channels.create).toHaveBeenCalledTimes(6);
    expect(guild.roles.create).toHaveBeenCalledTimes(5);
    const report = guild.channels.create.mock.calls.find(([input]: any) => input.name === "admin-report")[0];
    expect(report.permissionOverwrites[0]).toMatchObject({ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] });
    expect(report.permissionOverwrites[1].id).toBe("bot");
    expect(await getGreeterRoleId()).not.toBe("");
  });

  it("keeps chosen channels whatever they are called, and replaces those of another server", async () => {
    const guild = setupGuild();
    const chosen = addChannel(guild, "suallar");
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, chosen.id);
    await setSetting(SETTING_KEYS.leaderboardChannelId, "elsewhere");
    const { fetch } = guild.channels;
    guild.channels.fetch = vi.fn(async (id: string) => {
      if (id === "elsewhere") throw Object.assign(new Error("Missing Access"), { code: 50001 });
      return fetch(id);
    });
    await ensureSetup(guild, "core", "az");
    expect(guild.channels.create.mock.calls.map(([input]: any) => input.name)).toEqual(["coffee-roulette", "leaderboard"]);
    const channels = await getChannelIds();
    expect(channels.dailyQuestion).toBe(chosen.id);
    expect(channels.leaderboard).not.toBe("elsewhere");
  });

  it("adopts same-named items, but no public report channel or staff role", async () => {
    const guild = setupGuild();
    const welcome = addChannel(guild, "welcome");
    const report = addChannel(guild, "admin-report");
    const veteran = addRole(guild, "Veteran");
    const elite = addRole(guild, "Elite", PermissionFlagsBits.Administrator);
    // Belongs to another bot, so nobody can be given it.
    const active = Object.assign(addRole(guild, "Active Member"), { managed: true });
    await ayar(guild, { subcommand: "setup" });
    const channels = await getChannelIds();
    const roles = await getRoleIds();
    expect(channels.welcome).toBe(welcome.id);
    expect(channels.adminReport).not.toBe(report.id);
    expect(roles.veteran).toBe(veteran.id);
    expect(roles.elit).not.toBe(elite.id);
    expect(roles.activ).not.toBe(active.id);
  });

  it("does not take over a role while there are channels it cannot see", async () => {
    const guild = setupGuild();
    const role = addRole(guild, "Veteran");
    const hidden = addChannel(guild, "___hidden___", true);
    (hidden as any).flags = new ChannelFlagsBitField(ChannelFlags.ChannelObfuscated);
    const results = await ensureSetup(guild, "core", "az");
    expect(results.find(({ type }) => type === "veteran")).toMatchObject({ status: "created" });
    expect((await getRoleIds()).veteran).not.toBe(role.id);
    // Neither may an admin who could not hand the role out in Discord.
    expect(isPlainRole(guild, role as never)).toBe(false);
    expect(JSON.stringify(await ayar(guild, { subcommand: "setup" }))).toContain("botun görmədiyi gizli kanallar");
  });

  it("replaces deleted items but not ones it merely failed to look up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const guild = setupGuild();
    await setSetting(SETTING_KEYS.dailyQuestionChannelId, "deleted");
    await ensureSetup(guild, "core", "en");
    expect(guild.channels.create).toHaveBeenCalledTimes(3);
    guild.channels.fetch = vi.fn(async () => Promise.reject(new Error("timeout")));
    const results = await ensureSetup(guild, "core", "en");
    expect(guild.channels.create).toHaveBeenCalledTimes(3);
    expect(results[0].status).toBe("failed");
  });

  it("reports missing permissions", async () => {
    const guild = setupGuild({ permissions: [] });
    const reply = await ayar(guild, { subcommand: "setup" });
    expect(reply.embeds[0].description).toContain("Manage Channels");
    expect(reply.embeds[0].description).toContain("Manage Roles");
    expect(guild.channels.create).not.toHaveBeenCalled();
  });
});

describe("/ayar", () => {
  it("is for admins", async () => {
    const reply = await ayar(setupGuild(), { subcommand: "language", language: "en" }, {});
    expect(reply.embeds[0].title).toContain("İcazə yoxdur");
    expect(await getLang()).toBe("az");
  });

  it("switches language and answers in the new one", async () => {
    const reply = await ayar(setupGuild(), { subcommand: "language", language: "en" });
    expect(reply.embeds[0].title).toContain("Language changed");
    expect((await ayar(setupGuild(), { subcommand: "view" })).embeds[0].title).toBe("Bot settings");
  });

  it("changes when the daily question is posted", async () => {
    await ayar(setupGuild(), { subcommand: "daily-hour", hour: 9 });
    expect(JSON.stringify(await ayar(setupGuild(), { subcommand: "view" }))).toContain("09:00");
    // As a hand-written setting could be.
    for (const [value, hour] of [["8", 8], ["20", 20], ["7", 10], ["21", 10], ["9.5", 10], ["x", 10]] as const) {
      await setSetting(SETTING_KEYS.dailyQuestionHour, value);
      expect(await getDailyHour()).toBe(hour);
    }
    await setSetting(SETTING_KEYS.dailyQuestionHour, "");
  });

  it("sets channels and roles and shows them as mentions", async () => {
    const guild = setupGuild();
    const community = addChannel(guild, "general");
    const greeters = addRole(guild, "Helpers");
    await ayar(guild, { subcommand: "channel", type: "community", channel: community });
    await ayar(guild, { subcommand: "role", type: "greeter", role: greeters });
    const [channels, roles] = (await ayar(guild, { subcommand: "view" })).embeds[0].fields!;
    expect(channels.value).toContain(`<#${community.id}>`);
    expect(roles.value).toContain(`<@&${greeters.id}>`);
  });

  it("says what is wrong with each setting, and nothing when all is well", async () => {
    const guild = setupGuild();
    await ayar(guild, { subcommand: "setup" });
    const shown = async () => {
      const fields = (await ayar(guild, { subcommand: "view" })).embeds[0].fields!;
      return `${fields[0].value}\n${fields[1].value}`;
    };
    expect((await shown()).match(/⚠️/g)).toHaveLength(1); // no greeters yet
    guild.roles.cache.get(await getGreeterRoleId()).members.set("1", {});
    expect(await shown()).not.toContain("⚠️");

    const channels = await getChannelIds();
    guild.channels.cache.delete(channels.community);
    guild.channels.cache.get(channels.welcome).permissionsFor = () => new PermissionsBitField(0n);
    guild.roles.cache.delete((await getRoleIds()).veteran);
    const broken = await shown();
    expect(broken).toMatch(/İcma .*\n⚠️ Bu kanal silinib/);
    expect(broken).toMatch(/Yeni üzvlər.*\n⚠️ Botun bu kanalda/);
    expect(broken).toMatch(/Veteran .*\n⚠️ Bu rol silinib/);
    // Setup says so as well about a channel it only found.
    expect((await ayar(guild, { subcommand: "setup" })).embeds[0].description).toMatch(/Yeni üzvlər.*\n⚠️ Botun bu kanalda/);
  });

  it("fits every warning into the view", async () => {
    const guild = setupGuild();
    await ayar(guild, { subcommand: "setup" });
    for (const role of guild.roles.cache.values()) role.permissions = new PermissionsBitField(PermissionFlagsBits.Administrator);
    guild.roles.everyone.permissions = new PermissionsBitField(0n);
    const fields = (await ayar(guild, { subcommand: "view" })).embeds[0].fields!;
    expect(Math.max(...fields.map((field) => field.value.length))).toBeLessThanOrEqual(1024);
    expect(JSON.stringify(fields).match(/idarəetmə icazələri var/g)!.length).toBeGreaterThanOrEqual(4);
  });

  it("hands out a role that can only do what everyone can", () => {
    const guild = setupGuild();
    const { everyone } = guild.roles;
    everyone.permissions = new PermissionsBitField(PermissionFlagsBits.MentionEveryone);
    expect(roleProblem(guild, addRole(guild, "Active Member", PermissionFlagsBits.MentionEveryone) as never)).toBeNull();
    expect(roleProblem(guild, addRole(guild, "Staff", PermissionFlagsBits.BanMembers) as never)).toBe("dangerous");
    expect(roleProblem(guild, addRole(guild, "Admin", PermissionFlagsBits.Administrator) as never)).toBe("dangerous");
    everyone.permissions = new PermissionsBitField(0n);
    expect(roleProblem(guild, addRole(guild, "Pinger", PermissionFlagsBits.MentionEveryone) as never)).toBe("dangerous");
  });

  it("turns off roles too, and setup leaves them off", async () => {
    const guild = setupGuild();
    await ayar(guild, { subcommand: "setup" });
    for (const type of ["greeter", "veteran", "ping_role"]) await ayar(guild, { subcommand: "off", type });
    expect(await getGreeterRoleId()).toBe("");
    expect((await getRoleIds()).veteran).toBe("");
    const created = guild.roles.create.mock.calls.length;
    await ayar(guild, { subcommand: "setup" });
    expect(guild.roles.create.mock.calls.length).toBe(created);
  });

  it("warns about a public report channel and refuses staff roles", async () => {
    const guild = setupGuild();
    const reply = await ayar(guild, { subcommand: "channel", type: "admin_report", channel: addChannel(guild, "x") });
    expect(reply.embeds[0].description).toContain("bütün üzvlər görür");
    await ayar(guild, { subcommand: "role", type: "ping_role", role: addRole(guild, "Mod", PermissionFlagsBits.ManageGuild) });
    expect(await db.setting.findUnique({ where: { key: "PING_ROLE_ID" } })).toBeNull();
    // The bot only mentions greeters, so moderators may be the greeters.
    const mods = addRole(guild, "Mods", PermissionFlagsBits.ManageGuild);
    expect((await ayar(guild, { subcommand: "role", type: "greeter", role: mods })).embeds[0].description).not.toContain("söndür");
    expect(await getGreeterRoleId()).toBe(mods.id);
    const managed = addRole(guild, "Bot");
    managed.managed = true;
    await ayar(guild, { subcommand: "role", type: "greeter", role: managed });
    expect(await getGreeterRoleId()).toBe(mods.id);
  });

  it("lets only Administrators and env admins change the admin list", async () => {
    const guild = setupGuild();
    const change = (action: string, id: string, who: object) =>
      ayar(guild, { subcommand: "admin", action, user: fakeUser(id, id) }, who);
    process.env.ADMIN_USER_IDS = "owner";
    await change("add", "helper", { userId: "owner" });
    expect(await getAdminUserIds()).toContain("helper");
    await change("add", "friend", { userId: "helper" });
    expect(await getAdminUserIds()).not.toContain("friend");
    await change("remove", "owner", { admin: true });
    expect(await getAdminUserIds()).toContain("owner");
    await change("remove", "helper", { admin: true });
    expect(await getAdminUserIds()).not.toContain("helper");
    expect((await ayar(guild, { subcommand: "admin", action: "list" })).embeds[0].description).toContain("<@owner>");
  });
});

describe("/notify", () => {
  const prepare = async (options: Record<string, unknown> = {}, admin = true) => {
    const guild = setupGuild();
    const channel = addChannel(guild, "news");
    const interaction = fakeInteraction({ guild, admin, options: { channel, ...options } });
    await notifyCommand.execute(interaction as never);
    const reply = interaction.last();
    const ids = reply.components.flatMap((row) =>
      (row as { components: { custom_id: string }[] }).components.map((b) => b.custom_id),
    );
    return { channel, reply, send: ids[0], cancel: ids[1] };
  };
  const press = async (customId: string, userId?: string) => {
    const interaction = fakeInteraction({ customId, userId, admin: userId === undefined });
    await notifyComponents.execute(interaction as never, customId.split(":").slice(1));
    return interaction;
  };

  it("previews without pinging and sends once", async () => {
    const { channel, reply, send } = await prepare({ message: "Salam" });
    expect(reply).toMatchObject({ ephemeral: true, allowedMentions: { parse: [] } });
    expect(channel.sent).toHaveLength(0);
    const [first] = await Promise.all([press(send), press(send)]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]).toMatchObject({
      content: "@everyone\n\nSalam", allowedMentions: { parse: ["everyone"] },
    });
    expect(first.last().embeds[0].title).toContain("Elan göndərildi");
  });

  it("sends nothing when cancelled, expired or refused", async () => {
    const cancelled = await prepare();
    await press(cancelled.cancel);
    expect((await press(cancelled.send)).last().embeds[0].title).toContain("vaxtı bitib");
    expect(cancelled.channel.sent).toHaveLength(0);

    vi.useFakeTimers({ toFake: ["Date"] });
    const expired = await prepare();
    vi.setSystemTime(Date.now() + 16 * 60_000);
    await press(expired.send);
    expect(expired.channel.sent).toHaveLength(0);
    vi.useRealTimers();

    expect((await prepare({}, false)).reply.components).toEqual([]);
  });

  it("refuses someone who lost the right after writing it", async () => {
    await setSetting(SETTING_KEYS.adminUserIds, "helper");
    const { channel, send } = await prepare({ message: "Salam" });
    await setSetting(SETTING_KEYS.adminUserIds, "");
    expect((await press(send, "helper")).last().embeds[0].title).toContain("İcazə yoxdur");
    await press(send);
    expect(channel.sent).toEqual([]);
  });

  it("reports a failed send and allows another try", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { channel, send } = await prepare({ message: "Salam" });
    const original = channel.send;
    channel.send = vi.fn(async () => Promise.reject(new Error("Missing Access")));
    expect((await press(send)).last().embeds[0].title).toContain("alınmadı");
    channel.send = original;
    await press(send);
    expect(channel.sent).toHaveLength(1);
  });

  it("checks the length, and the default text fits in both languages", async () => {
    expect((await prepare({ message: "a".repeat(1990) })).reply.embeds[0].title).toContain("çox uzundur");
    expect((await prepare({ message: "a".repeat(1989) })).send).toBeDefined();
    for (const lang of ["az", "en"] as const) {
      await setSetting(SETTING_KEYS.language, lang);
      const { reply } = await prepare();
      expect(reply.content).toContain("/quests");
      // Features that are off are not advertised.
      expect(reply.content).not.toMatch(/\{\w+\}|\0|\/goal|\/daily/);
    }
    for (const key of [SETTING_KEYS.dailyQuestionChannelId, SETTING_KEYS.coffeeRouletteChannelId, SETTING_KEYS.communityChannelId]) {
      await setSetting(key, "1");
    }
    for (const lang of ["az", "en"] as const) {
      const content = await readyAnnouncement(lang);
      expect(content).toMatch(/daily view[^]*Roulette[^]*goal/);
      expect(content).not.toMatch(/\{\w+\}|\0/);
      expect(content.length).toBeLessThan(1988);
    }
  });
});

describe("command definitions", () => {
  it("are accepted by Discord's builders", () => {
    for (const command of [ayarCommand, notifyCommand]) {
      expect(() => command.data.toJSON()).not.toThrow();
    }
  });
});
