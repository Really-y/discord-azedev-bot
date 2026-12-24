import {
  ChannelFlags,
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
} from "discord.js";
import type {
  Client,
  Guild,
  GuildBasedChannel,
  OverwriteResolvable,
  PermissionOverwrites,
  PermissionsBitField,
  Role,
  SendableChannels,
} from "discord.js";
import { homeGuildId, isHomeGuild } from "./homeGuild.js";
import {
  getSetting,
  setSetting,
  SETTING_KEYS,
  TURNED_OFF,
} from "./settings.js";
import { tAdmin } from "../i18n/admin.js";
import type { Lang } from "../i18n/translate.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";

/** `core` items are also created at startup when they are missing. */
export const CHANNEL_SPECS = [
  {
    type: "daily",
    name: "daily-question",
    key: SETTING_KEYS.dailyQuestionChannelId,
    core: true,
    private: false,
  },
  {
    type: "coffee",
    name: "coffee-roulette",
    key: SETTING_KEYS.coffeeRouletteChannelId,
    core: true,
    private: false,
  },
  {
    type: "leaderboard",
    name: "leaderboard",
    key: SETTING_KEYS.leaderboardChannelId,
    core: true,
    private: false,
  },
  {
    type: "welcome",
    name: "welcome",
    key: SETTING_KEYS.welcomeChannelId,
    core: false,
    private: false,
  },
  {
    type: "community",
    name: "community",
    key: SETTING_KEYS.communityChannelId,
    core: false,
    private: false,
  },
  {
    type: "admin_report",
    name: "admin-report",
    key: SETTING_KEYS.adminReportChannelId,
    core: false,
    private: true,
  },
] as const;

export const ROLE_SPECS = [
  {
    type: "activ",
    name: "Active Member",
    color: 0x57f287,
    key: SETTING_KEYS.activMemberRoleId,
    core: true,
  },
  {
    type: "veteran",
    name: "Veteran",
    color: 0x5865f2,
    key: SETTING_KEYS.veteranRoleId,
    core: true,
  },
  {
    type: "elit",
    name: "Elite",
    color: 0xeb459e,
    key: SETTING_KEYS.elitRoleId,
    core: true,
  },
  {
    type: "greeter",
    name: "Greeter",
    color: 0xfeeb56,
    key: SETTING_KEYS.greeterRoleId,
    core: false,
  },
  {
    type: "ping_role",
    name: "Daily Question",
    color: 0x3498db,
    key: SETTING_KEYS.pingRoleId,
    core: false,
  },
] as const;

type ChannelSpec = (typeof CHANNEL_SPECS)[number];
type RoleSpec = (typeof ROLE_SPECS)[number];

export type SetupStatus =
  "kept" | "linked" | "created" | "off" | "no_permission" | "failed";

export type SetupResult = { status: SetupStatus; id: string | null } & (
  | {
      kind: "channel";
      type: ChannelSpec["type"];
      problem: ChannelProblem | null;
    }
  | { kind: "role"; type: RoleSpec["type"]; problem: RoleProblem | null }
);

export type RoleProblem =
  "no_permission" | "managed" | "too_high" | "dangerous";

const STAFF_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ManageNicknames,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.ManageGuildExpressions,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MentionEveryone,
  PermissionFlagsBits.ViewAuditLog,
];

/**
 * Why the bot must not or cannot hand out this role. Staff roles are refused
 * because members could otherwise earn or buy their way to moderation powers.
 */
export function roleProblem(guild: Guild, role: Role): RoleProblem | null {
  if (role.managed || role.id === guild.id) return "managed";
  // A role made without a choice of permissions copies those of @everyone.
  const { permissions: usual } = guild.roles.everyone;
  const givesPower = (permissions: Readonly<PermissionsBitField>) =>
    STAFF_PERMISSIONS.some(
      (flag) => permissions.has(flag, false) && !usual.has(flag, false),
    );
  if (
    givesPower(role.permissions) ||
    overwritesOf(guild, role).some(({ allow }) => givesPower(allow))
  ) {
    return "dangerous";
  }
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return "no_permission";
  }
  return me.roles.highest.comparePositionTo(role) > 0 ? null : "too_high";
}

function overwritesOf(guild: Guild, role: Role): PermissionOverwrites[] {
  return [...guild.channels.cache.values()].flatMap((channel) => {
    if (!("permissionOverwrites" in channel)) return [];
    return channel.permissionOverwrites.cache.get(role.id) ?? [];
  });
}

/**
 * Channels the bot may not see. Discord tells neither their names nor which
 * roles open them.
 */
export function countHiddenChannels(guild: Guild): number {
  return [...guild.channels.cache.values()].filter((channel) =>
    channel.flags?.has(ChannelFlags.ChannelObfuscated),
  ).length;
}

/**
 * Whether the role is only a label. One that opens or closes anything, such as
 * a perk, a staff room or a mute, may only be chosen by someone who manages
 * roles in Discord. The same goes for every role while there are channels the
 * bot cannot see, because the role may open one of them.
 */
export function isPlainRole(guild: Guild, role: Role): boolean {
  const extra =
    role.permissions.bitfield & ~guild.roles.everyone.permissions.bitfield;
  return (
    extra === 0n &&
    countHiddenChannels(guild) === 0 &&
    overwritesOf(guild, role).every(
      ({ allow, deny }) => allow.bitfield === 0n && deny.bitfield === 0n,
    )
  );
}

/** A channel of this server, also one where the bot may only read. */
export async function fetchTextChannel(
  client: Client,
  channelId: string | null,
): Promise<SendableChannels | null> {
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isSendable()) return null;
  // Saved before the bot was moved to another server.
  const isElsewhere =
    !channel.isDMBased() && homeGuildId() && !isHomeGuild(channel.guildId);
  return isElsewhere ? null : channel;
}

export async function fetchSendable(
  client: Client,
  channelId: string | null,
): Promise<SendableChannels | null> {
  const channel = await fetchTextChannel(client, channelId);
  if (!channel || channel.isDMBased()) return channel;
  const { me } = channel.guild.members;
  const needed = [
    PermissionFlagsBits.ViewChannel,
    channel.isThread()
      ? PermissionFlagsBits.SendMessagesInThreads
      : PermissionFlagsBits.SendMessages,
  ];
  return !me || channel.permissionsFor(me).has(needed) ? channel : null;
}

export function isPublicChannel(
  guild: Guild,
  channel: GuildBasedChannel,
): boolean {
  return (
    channel
      .permissionsFor(guild.roles.everyone)
      ?.has(PermissionFlagsBits.ViewChannel) ?? false
  );
}

export type ChannelProblem = "missing" | "cannot_post" | "public";

/** Why a channel does not work for what it was chosen for. */
export function channelProblem(
  guild: Guild,
  channelId: string,
  isPrivate: boolean,
): ChannelProblem | null {
  const channel = guild.channels.cache.get(channelId);
  if (!channel) return "missing";
  const { me } = guild.members;
  const canPost =
    me &&
    channel
      .permissionsFor(me)
      .has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ]);
  if (!canPost) return "cannot_post";
  return isPrivate && isPublicChannel(guild, channel) ? "public" : null;
}

const UNKNOWN_CODES: readonly unknown[] = [
  10003, // Unknown Channel
  10011, // Unknown Role
  // A channel of another server, from before the bot was moved. Discord lists
  // every channel of this one, so those are found without asking.
  50001, // Missing Access
  "GuildChannelUnowned",
];

/**
 * Looks up a configured item. Only a clear "it is not here" gives null: a
 * network error must not lead to a duplicate being created.
 */
async function fetchExisting<T>(fetch: () => Promise<T | null>) {
  try {
    return await fetch();
  } catch (error) {
    if (UNKNOWN_CODES.includes((error as { code?: unknown }).code)) return null;
    throw error;
  }
}

async function resolveItem<T extends { id: string }>(input: {
  spec: ChannelSpec | RoleSpec;
  fetch: (id: string) => Promise<T | null>;
  findByName: () => T | undefined;
  canCreate: boolean;
  create: () => Promise<T>;
}): Promise<{ status: SetupStatus; item: T | null }> {
  const { spec } = input;
  try {
    const configured = await getSetting(spec.key);
    if (configured === TURNED_OFF) return { status: "off", item: null };
    const current = configured
      ? await fetchExisting(() => input.fetch(configured))
      : null;
    if (current) return { status: "kept", item: current };

    const sameName = input.findByName();
    if (sameName) {
      await setSetting(spec.key, sameName.id);
      return { status: "linked", item: sameName };
    }
    if (!input.canCreate) return { status: "no_permission", item: null };

    const created = await input.create();
    await setSetting(spec.key, created.id);
    logger.info(`Setup created ${spec.name} (${created.id})`);
    return { status: "created", item: created };
  } catch (error) {
    logger.error(`Setup failed for ${spec.name}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return { status: "failed", item: null };
  }
}

/** Hidden from everyone except the bot and administrators. */
function privateOverwrites(guild: Guild): OverwriteResolvable[] {
  const overwrites: OverwriteResolvable[] = [
    {
      id: guild.id,
      type: OverwriteType.Role,
      deny: [PermissionFlagsBits.ViewChannel],
    },
  ];
  if (guild.members.me) {
    overwrites.push({
      id: guild.members.me.id,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ],
    });
  }
  return overwrites;
}

async function setupChannel(
  guild: Guild,
  spec: ChannelSpec,
  lang: Lang,
): Promise<SetupResult> {
  const { status, item } = await resolveItem<GuildBasedChannel>({
    spec,
    fetch: (id) => guild.channels.fetch(id),
    findByName: () =>
      [...guild.channels.cache.values()].find(
        (channel) =>
          channel.type === ChannelType.GuildText &&
          channel.name === spec.name &&
          !(spec.private && isPublicChannel(guild, channel)),
      ),
    canCreate:
      guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels) ??
      false,
    create: () =>
      guild.channels.create({
        name: spec.name,
        type: ChannelType.GuildText,
        topic: tAdmin(lang, `topic_${spec.type}`),
        reason: "Azedev OS setup",
        permissionOverwrites: spec.private
          ? privateOverwrites(guild)
          : undefined,
      }),
  });
  // One that was just created may not be in the cache yet.
  const isChecked = item && guild.channels.cache.has(item.id);
  return {
    kind: "channel",
    type: spec.type,
    status,
    id: item?.id ?? null,
    problem: isChecked ? channelProblem(guild, item.id, spec.private) : null,
  };
}

/**
 * Members may call the greeters. The question role is only for the bot, which
 * needs it open to everyone when it lacks the permission to mention any role.
 */
function isMentionable(guild: Guild, { type }: RoleSpec): boolean {
  if (type === "greeter") return true;
  const mayMentionAny = guild.members.me?.permissions.has(
    PermissionFlagsBits.MentionEveryone,
  );
  return type === "ping_role" && !mayMentionAny;
}

/**
 * What keeps a role from its purpose. Greeters are only mentioned: the bot
 * never hands that role out, so moderators may well be the greeters.
 */
export function specProblem(
  guild: Guild,
  { type }: Pick<RoleSpec, "type">,
  role: Role,
): RoleProblem | null {
  const problem = roleProblem(guild, role);
  return type === "greeter" && problem !== "managed" ? null : problem;
}

async function setupRole(guild: Guild, spec: RoleSpec): Promise<SetupResult> {
  const { status, item } = await resolveItem<Role>({
    spec,
    fetch: (id) => guild.roles.fetch(id),
    findByName: () =>
      [...guild.roles.cache.values()].find((role) => {
        if (role.name !== spec.name) return false;
        const problem = roleProblem(guild, role);
        const allowed = problem !== "managed" && problem !== "dangerous";
        return allowed && isPlainRole(guild, role);
      }),
    canCreate:
      guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles) ??
      false,
    create: () =>
      guild.roles.create({
        name: spec.name,
        color: spec.color,
        permissions: [],
        mentionable: isMentionable(guild, spec),
        reason: "Azedev OS setup",
      }),
  });
  return {
    kind: "role",
    type: spec.type,
    status,
    id: item?.id ?? null,
    problem: item && specProblem(guild, spec, item),
  };
}

/**
 * Makes sure the bot's channels and roles exist: keeps configured ones, adopts
 * ones with the same name, and creates the rest. Safe to run repeatedly.
 */
export function ensureSetup(
  guild: Guild,
  scope: "core" | "all",
  lang: Lang,
): Promise<SetupResult[]> {
  return withLock(`setup:${guild.id}`, async () => {
    const wanted = (spec: { core: boolean }) => scope === "all" || spec.core;
    const results: SetupResult[] = [];
    for (const spec of CHANNEL_SPECS.filter(wanted)) {
      results.push(await setupChannel(guild, spec, lang));
    }
    for (const spec of ROLE_SPECS.filter(wanted)) {
      results.push(await setupRole(guild, spec));
    }
    return results;
  });
}
