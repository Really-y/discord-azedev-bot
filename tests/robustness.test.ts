import { Collection, PermissionsBitField, Status } from "discord.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runCommunityGoal } from "../src/cron/communityGoal.js";
import { onceAWeek } from "../src/cron/onceAWeek.js";
import { runPulse } from "../src/cron/pulse.js";
import { runVoiceTick } from "../src/cron/voiceActivity.js";
import { getSlashCommand } from "../src/commands/index.js";
import { interactionCreateEvent } from "../src/events/interactionCreate.js";
import { guildMemberAddEvent } from "../src/events/guildMemberAdd.js";
import { ensureGoal } from "../src/services/communityGoal.js";
import { db } from "../src/services/database.js";
import { syncAllRoles } from "../src/services/gamification.js";
import { cleanUp, cleanUpIfMissed } from "../src/services/housekeeping.js";
import { noteReplyTo, recordJoin } from "../src/services/newcomers.js";
import { track } from "../src/services/progress.js";
import {
  addAdminUserId, clearSettingsCache, getAdminUserIds, removeAdminUserId, setSetting, SETTING_KEYS,
} from "../src/services/settings.js";
import { fetchSendable, fetchTextChannel } from "../src/services/setup.js";
import { fakeChannel, fakeGuild, fakeId, fakeMember, fakeUser } from "./helpers/discord.js";
import { dayKey } from "../src/utils/time.js";

const at = (time: string) => vi.setSystemTime(new Date(`${time}+04:00`));
const LONG_AGO = { joinedAt: new Date("2025-01-01"), firstMessageAt: new Date("2025-01-02") };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-23T12:00:00");
  await db.pulseResponse.deleteMany();
  await db.pulse.deleteMany();
  await db.communityGoal.deleteMany();
  await db.transaction.deleteMany();
  await db.user.deleteMany();
  await db.setting.deleteMany();
  clearSettingsCache();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** Nothing can be noted in the settings, as on a full disk. */
async function withFullDatabase(run: () => Promise<unknown>) {
  for (const event of ["INSERT", "UPDATE"]) {
    await db.$executeRawUnsafe(`CREATE TRIGGER full_${event} BEFORE ${event} ON Setting BEGIN SELECT RAISE(ABORT, 'disk is full'); END`);
  }
  // Prisma prints its errors as well.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await run();
  } finally {
    for (const event of ["INSERT", "UPDATE"]) await db.$executeRawUnsafe(`DROP TRIGGER full_${event}`);
  }
}

/** A community channel whose connection to Discord can be cut. */
async function community() {
  const channel = fakeChannel("community");
  channel.guild = fakeGuild();
  const edit = vi.fn(async () => ({}));
  channel.messages.fetch = vi.fn(async () => ({ edit }));
  const send = channel.send;
  const state = { up: true };
  channel.send = async (payload: unknown) => {
    if (!state.up) throw new Error("503");
    return send(payload);
  };
  await setSetting(SETTING_KEYS.communityChannelId, "community");
  return { channel, edit, state, client: { channels: { fetch: async () => channel } } as never };
}

it("posts nothing that it could not remember afterwards", async () => {
  const run = vi.fn(async () => true);
  await withFullDatabase(() => expect(onceAWeek("test", run)).rejects.toThrow("setting.upsert"));
  expect(run).not.toHaveBeenCalled();
  await onceAWeek("test", run);
  await onceAWeek("test", run);
  expect(run).toHaveBeenCalledTimes(1);
});

it("counts no voice time while the connection is lost", async () => {
  vi.stubEnv("DISCORD_GUILD_ID", "1");
  const guild = fakeGuild();
  const members = [fakeMember(), fakeMember()].map((member) => ({ ...member, voice: { deaf: false, mute: false } }));
  guild.channels.cache.set("v", { id: "v", isVoiceBased: () => true, members: new Map(members.map((m) => [m.id, m])) });
  const tick = (status: Status) =>
    runVoiceTick({ ws: { shards: new Collection([[0, { status }]]) }, guilds: { cache: new Map([["1", guild]]) } } as never);
  await tick(Status.Reconnecting);
  expect(await db.dailyActivity.count()).toBe(0);
  await tick(Status.Ready);
  expect((await db.dailyActivity.findMany()).map(({ voiceMinutes }) => voiceMinutes)).toEqual([5, 5]);
});

it("uses only channels of its server in which it may write", async () => {
  const channel = fakeChannel();
  const client = { channels: { fetch: async () => channel } } as never;
  vi.stubEnv("DISCORD_GUILD_ID", "1");
  channel.guild = { members: { me: {} } };
  expect(await fetchSendable(client, channel.id)).toBe(channel);
  channel.permissionsFor = () => new PermissionsBitField(PermissionsBitField.Flags.ViewChannel);
  expect(await fetchSendable(client, channel.id)).toBeNull();
  expect(await fetchTextChannel(client, channel.id)).toBe(channel);
  vi.stubEnv("DISCORD_GUILD_ID", "2");
  expect(await fetchTextChannel(client, channel.id)).toBeNull();
});

it("takes admin rights away together with the line in .env", async () => {
  vi.stubEnv("ADMIN_USER_IDS", "1, 2");
  await addAdminUserId("3");
  await removeAdminUserId("4");
  expect(await getAdminUserIds()).toEqual(["1", "2", "3"]);
  vi.stubEnv("ADMIN_USER_IDS", "2");
  expect(await getAdminUserIds()).toEqual(["2", "3"]);
});

it("does not treat members who came back as newcomers", async () => {
  await db.user.create({ data: { discordId: "vet", username: "vet", ...LONG_AGO } });
  await db.communityGoal.create({
    data: { week: "2026-W52", metric: "dailyAnswers", target: 10, startDay: "2026-12-21", endDay: "2026-12-27" },
  });
  await recordJoin({ discordId: "vet", username: "vet", joinedAt: new Date() });
  expect(await noteReplyTo("vet")).toBe(false);
  at("2026-12-28T10:30:00");
  await ensureGoal(dayKey());
  expect(await db.communityGoal.findUnique({ where: { week: "2026-W53" } })).toMatchObject({ metric: "replies" });
});

it("forgets who thanked whom the following night, however late it was", async () => {
  const { id: userId } = await db.user.create({ data: { discordId: "r", username: "r" } });
  const thank = (time: string) =>
    db.transaction.create({
      data: { userId, amount: 5, type: "EARN", description: "Thanks received #abc", createdAt: new Date(`${time}+04:00`) },
    });
  await thank("2026-12-22T23:59:00");
  await thank("2026-12-23T00:01:00");
  at("2026-12-23T04:20:00");
  await cleanUp();
  const rows = await db.transaction.findMany({ orderBy: { createdAt: "asc" } });
  expect(rows.map((row) => row.description)).toEqual(["Thanks received", "Thanks received #abc"]);
});

it("forgets members half a year after they left, but not that someone opted out", async () => {
  const old = new Date("2026-06-20T00:00:00Z");
  const add = (discordId: string, leftAt: Date | null, trackingOptOut = false) =>
    db.user.create({ data: { discordId, username: "", leftAt, trackingOptOut, transactions: { create: { amount: 1, type: "EARN", description: "x" } } } });
  const [gone] = [await add("gone", old), await add("away", new Date("2026-07-01T00:00:00Z")), await add("here", null), await add("marked", old, true)];
  const here = await db.user.findUniqueOrThrow({ where: { discordId: "here" } });
  await db.coffeePair.create({ data: { week: "2026-W10", user1Id: gone.id, user2Id: here.id } });
  at("2026-12-23T04:20:00");
  await cleanUp();
  const left = await db.user.findMany({ where: { discordId: { in: ["gone", "away", "here", "marked"] } }, orderBy: { discordId: "asc" } });
  expect(left.map(({ discordId }) => discordId)).toEqual(["away", "here", "marked"]);
  expect(await db.coffeePair.count()).toBe(0);
});

it("cleans up at startup only when the night's run was missed", async () => {
  const rewrites = vi.spyOn(db, "$executeRaw");
  at("2026-12-23T04:20:00");
  await cleanUp();
  at("2026-12-23T15:00:00");
  await cleanUpIfMissed();
  expect(rewrites).toHaveBeenCalledTimes(1);
  at("2026-12-24T09:00:00");
  await cleanUpIfMissed();
  expect(rewrites).toHaveBeenCalledTimes(2);
  rewrites.mockRestore();
});

it("posts a poll result once Discord is back, and only once", async () => {
  const { channel, edit, state, client } = await community();
  at("2026-12-22T12:00:00");
  await runPulse(client);
  const { id: pulseId } = await db.pulse.findFirstOrThrow();
  for (let i = 0; i < 6; i++) await db.pulseResponse.create({ data: { pulseId, voterKey: `k${i}`, score: 4 } });
  state.up = false;
  at("2026-12-24T12:00:00");
  await runPulse(client);
  expect(await db.pulse.findFirstOrThrow()).toMatchObject({ secret: null, closedAt: new Date() });
  expect(channel.sent).toHaveLength(1);
  state.up = true;
  // The question cannot be fetched: its buttons must not stay there.
  const { fetch } = channel.messages;
  channel.messages.fetch = async () => { throw Object.assign(new Error("Bad Gateway"), { status: 502 }); };
  await runPulse(client);
  channel.messages.fetch = fetch;
  expect(channel.sent).toHaveLength(1);
  // The result could not be noted as posted.
  await withFullDatabase(() => runPulse(client));
  expect(channel.sent).toHaveLength(1);
  for (const hour of [13, 14]) {
    at(`2026-12-24T${hour}:00:00`);
    await runPulse(client);
  }
  expect(channel.sent).toHaveLength(2);
  expect(edit).toHaveBeenCalled();
});

it("celebrates a goal once Discord is back, and pays once", async () => {
  const { channel, state, client } = await community();
  at("2026-12-21T10:30:00");
  await runCommunityGoal(client);
  const { metric, target } = await db.communityGoal.findFirstOrThrow();
  await track({ discordId: "x", username: "x", metrics: { [metric]: target } });
  state.up = false;
  at("2026-12-21T11:30:00");
  await runCommunityGoal(client);
  const points = async () => (await db.user.findUniqueOrThrow({ where: { discordId: "x" } })).azcPoints;
  const paid = await points();
  state.up = true;
  for (const hour of [12, 13]) {
    at(`2026-12-21T${hour}:30:00`);
    await runCommunityGoal(client);
  }
  expect(channel.sent).toHaveLength(2);
  expect(await points()).toBe(paid);
});

it("gives level roles to members who come back or were there before the role", async () => {
  await setSetting(SETTING_KEYS.activMemberRoleId, "role5");
  const guild = fakeGuild();
  const [late, back] = [fakeMember(fakeUser()), fakeMember(fakeUser())];
  const known = new Map([late, back].map((member) => [member.id, member]));
  guild.members.fetch = vi.fn(async (id: string) => known.get(id)!);
  guild.roles.fetch = vi.fn(async (id) => ({ id, managed: false, permissions: new PermissionsBitField() })) as never;
  let above = 1;
  guild.members.me = {
    permissions: new PermissionsBitField(PermissionsBitField.All),
    roles: { highest: { comparePositionTo: () => above } },
  } as never;
  const member = (discordId: string, level: number, leftAt: Date | null = null) =>
    db.user.create({ data: { discordId, username: discordId, level, ...LONG_AGO, leftAt } });
  await member(back.id, 7, new Date());
  await member(late.id, 5);
  await member(fakeId(), 2);

  // A role would let them skip the rules of the server.
  Object.assign(late, { pending: true });
  await syncAllRoles(guild as never);
  expect(late.roles.add).not.toHaveBeenCalled();
  Object.assign(late, { pending: false });
  await syncAllRoles(guild as never);
  expect(late.roles.add).toHaveBeenCalledWith("role5");
  expect(back.roles.add).not.toHaveBeenCalled();

  above = -1;
  Object.assign(back, { guild });
  await guildMemberAddEvent.execute(back as never);
  expect(back.roles.add).not.toHaveBeenCalled();
  above = 1;
  await guildMemberAddEvent.execute(back as never);
  expect(back.roles.add).toHaveBeenCalledWith("role5");
});

it("reports a failure where the member is looking", async () => {
  const command = vi.spyOn(getSlashCommand("help")!, "execute").mockRejectedValue(new Error("broken"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const failed = async (state: object) => {
    const calls: string[] = [];
    const answer = (name: string) => async () => void calls.push(name);
    await interactionCreateEvent.execute({
      commandName: "help", isChatInputCommand: () => true, inGuild: () => true, isRepliable: () => true,
      deferred: false, replied: false, ephemeral: null, ...state,
      reply: answer("reply"), editReply: answer("editReply"), followUp: answer("followUp"),
    } as never);
    return calls;
  };
  expect(await failed({})).toEqual(["reply"]);
  // Otherwise "thinking…" would stay.
  expect(await failed({ deferred: true, ephemeral: true })).toEqual(["editReply"]);
  expect(await failed({ deferred: true, ephemeral: false })).toEqual(["editReply"]);
  // The message with the button is not to be overwritten.
  expect(await failed({ deferred: true })).toEqual(["followUp"]);
  expect(await failed({ deferred: true, replied: true, ephemeral: true })).toEqual(["followUp"]);
  command.mockRestore();
});
