import {
  Collection,
  ActionRowBuilder,
  EmbedBuilder,
  ModalBuilder,
  PermissionsBitField,
} from "discord.js";
import { vi } from "vitest";

/**
 * Minimal stand-ins for discord.js objects. Everything sent is recorded in
 * `sent` after builders are serialised, which runs their length and shape
 * validation just as a real API call would.
 */
export interface SentPayload {
  method: string;
  content?: string;
  embeds: { title?: string; description?: string; fields?: { name: string; value: string }[] }[];
  components: unknown[];
  ephemeral: boolean;
  allowedMentions?: unknown;
}

export function serialise(method: string, payload: unknown): SentPayload {
  if (typeof payload === "string") {
    return { method, content: payload, embeds: [], components: [], ephemeral: false };
  }
  const options = (payload ?? {}) as Record<string, unknown>;
  const toJson = (value: unknown) =>
    value instanceof EmbedBuilder ||
    value instanceof ActionRowBuilder ||
    value instanceof ModalBuilder
      ? value.toJSON()
      : value;
  const embeds = ((options.embeds as unknown[]) ?? []).map(toJson) as SentPayload["embeds"];
  for (const embed of embeds) {
    const size =
      (embed.title?.length ?? 0) +
      (embed.description?.length ?? 0) +
      (embed.fields ?? []).reduce((sum, f) => sum + f.name.length + f.value.length, 0);
    if (size > 6000) throw new Error(`Embed is ${size} characters, limit is 6000`);
  }
  const content = options.content as string | undefined;
  if (content && content.length > 2000) {
    throw new Error(`Content is ${content.length} characters, limit is 2000`);
  }
  const components = ((options.components as unknown[]) ?? []).map(toJson);
  if (components.length > 5) throw new Error("More than 5 action rows");
  // An update keeps whatever it does not mention.
  if (method !== "update" && !content && embeds.length === 0 && components.length === 0 && method !== "deferReply" && method !== "deferUpdate" && method !== "showModal") {
    throw new Error(`${method} would send an empty message`);
  }
  return {
    method,
    content,
    embeds,
    components,
    ephemeral: options.ephemeral === true || options.flags === 64,
    allowedMentions: options.allowedMentions,
  };
}

let nextId = 1000;
export const fakeId = () => String(++nextId).padStart(18, "9");

export interface FakeInteractionOptions {
  userId?: string;
  username?: string;
  admin?: boolean;
  /** Slash command options by name; `subcommand` selects the subcommand. */
  options?: Record<string, unknown> & { subcommand?: string };
  customId?: string;
  values?: string[];
  fields?: Record<string, string>;
  /** The channel chosen in a modal, by the ID of its select menu. */
  chosen?: Record<string, unknown>;
  guild?: unknown;
  channel?: unknown;
  member?: unknown;
}

export function fakeUser(id = fakeId(), username = `user${id.slice(-4)}`, bot = false) {
  return {
    id,
    username,
    bot,
    displayName: username,
    tag: `${username}#0`,
    displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
    toString: () => `<@${id}>`,
    send: vi.fn(async () => ({})),
  };
}

/**
 * Works as a slash command, button, select or modal submission: set `customId`
 * for the component kinds. Read results from `sent`, `last()`.
 */
export function fakeInteraction(input: FakeInteractionOptions = {}) {
  const user = fakeUser(input.userId, input.username);
  const sent: SentPayload[] = [];
  const modals: unknown[] = [];
  const opts = input.options ?? {};
  const get = (name: string) => opts[name] ?? null;
  const interaction = {
    id: fakeId(),
    user,
    customId: input.customId ?? "",
    values: input.values ?? [],
    deferred: false,
    replied: false,
    guild: input.guild === undefined ? fakeGuild() : input.guild,
    guildId: "1",
    channel: input.channel ?? fakeChannel(),
    channelId: "1",
    member: input.member ?? fakeMember(user),
    message: { id: fakeId(), edit: vi.fn(async () => ({})) },
    memberPermissions: new PermissionsBitField(input.admin ? PermissionsBitField.All : PermissionsBitField.Flags.SendMessages),
    client: { users: { fetch: vi.fn(async (id: string) => fakeUser(id)) }, channels: { fetch: vi.fn(async () => null) } },
    options: {
      getSubcommand: () => opts.subcommand ?? null,
      getString: get,
      getInteger: get,
      getNumber: get,
      getBoolean: get,
      getUser: get,
      getRole: get,
      getChannel: get,
      getMember: get,
    },
    fields: {
      getTextInputValue: (name: string) => input.fields?.[name] ?? "",
      getSelectedChannels: (name: string) => (input.chosen?.[name] ? { first: () => input.chosen?.[name] } : null),
    },
    isRepliable: () => true,
    isChatInputCommand: () => !input.customId,
    isAutocomplete: () => false,
    isButton: () => Boolean(input.customId) && !input.values && !input.fields,
    isStringSelectMenu: () => Boolean(input.values),
    isModalSubmit: () => Boolean(input.fields),
    isMessageComponent: () => Boolean(input.customId) && !input.fields,
    isFromMessage: () => true,
    inGuild: () => input.guild !== null,
    inCachedGuild: () => input.guild !== null,
    async reply(payload: unknown) {
      if (interaction.replied || interaction.deferred) throw new Error("Already replied");
      sent.push(serialise("reply", payload));
      interaction.replied = true;
      return { id: fakeId(), createMessageComponentCollector: () => ({ on: vi.fn() }) };
    },
    async deferReply(payload?: unknown) {
      if (interaction.replied || interaction.deferred) throw new Error("Already replied");
      sent.push(serialise("deferReply", payload));
      interaction.deferred = true;
    },
    async deferUpdate() {
      if (interaction.replied || interaction.deferred) throw new Error("Already replied");
      interaction.deferred = true;
    },
    async update(payload: unknown) {
      if (interaction.replied || interaction.deferred) throw new Error("Already replied");
      sent.push(serialise("update", payload));
      interaction.replied = true;
    },
    async editReply(payload: unknown) {
      if (!interaction.replied && !interaction.deferred) throw new Error("Not replied yet");
      sent.push(serialise("editReply", payload));
      return { id: fakeId() };
    },
    async followUp(payload: unknown) {
      if (!interaction.replied && !interaction.deferred) throw new Error("Not replied yet");
      sent.push(serialise("followUp", payload));
      return { id: fakeId() };
    },
    async showModal(modal: ModalBuilder) {
      if (interaction.replied || interaction.deferred) throw new Error("Already replied");
      modals.push(modal.toJSON());
      interaction.replied = true;
    },
    sent,
    modals,
    last: () => sent[sent.length - 1],
    text: () => JSON.stringify(sent),
  };
  return interaction;
}

/** This bot, as the author of messages it posted. */
export const BOT_USER = fakeUser(fakeId(), "azedev-bot", true);

export function fakeMember(user = fakeUser(), joinedAt: Date | null = new Date()) {
  const roles = new Set<string>();
  // As in discord.js, a new role shows in the cache only after an event or a fetch.
  const granted = new Set<string>();
  const member = {
    id: user.id,
    user,
    joinedAt,
    displayName: user.username,
    permissions: new PermissionsBitField(0n),
    roles: {
      cache: roles,
      add: vi.fn(async (id: string) => void granted.add(id)),
      remove: vi.fn(async (id: string) => void roles.delete(id)),
    },
    fetch: async () => {
      granted.forEach((id) => roles.add(id));
      return member;
    },
    toString: () => `<@${user.id}>`,
  };
  return member;
}

export function fakeChannel(id = fakeId()) {
  const sent: SentPayload[] = [];
  const threads: ReturnType<typeof fakeChannel>[] = [];
  const makeThread = async () => {
    const thread = fakeChannel();
    threads.push(thread);
    return thread;
  };
  const channel: any = {
    id,
    sent,
    threadList: threads,
    isTextBased: () => true,
    isSendable: () => true,
    isThread: () => false,
    isDMBased: () => false,
    isVoiceBased: () => false,
    guild: { members: { me: null } },
    toString: () => `<#${id}>`,
    guildId: "1",
    permissionsFor: () => new PermissionsBitField(PermissionsBitField.All),
    members: { add: vi.fn(async () => undefined) },
    threads: { create: vi.fn(makeThread), cache: new Map() },
    messages: {
      fetch: vi.fn(async (what?: unknown): Promise<any> => (typeof what === "object" ? new Collection() : { edit: vi.fn(async () => ({})) })),
    },
    async send(payload: unknown) {
      sent.push(serialise("send", payload));
      return { id: fakeId(), channelId: id, startThread: vi.fn(makeThread), edit: vi.fn(async () => ({})) };
    },
  };
  return channel;
}

export function fakeGuild(members: ReturnType<typeof fakeMember>[] = []) {
  const map = new Map(members.map((member) => [member.id, member]));
  return {
    id: "1",
    name: "Azedev",
    memberCount: map.size,
    members: {
      cache: map,
      me: null,
      fetch: vi.fn(async (id: string) => {
        const member = map.get(id);
        if (!member) throw new Error("Unknown Member");
        return member;
      }),
    },
    channels: { cache: new Map(), fetch: vi.fn(async () => null) },
    roles: {
      cache: new Map(),
      everyone: { id: "1", permissions: new PermissionsBitField(PermissionsBitField.Default) },
      fetch: vi.fn(async (): Promise<unknown> => null),
    },
  };
}

export interface FakeMessageOptions {
  author?: ReturnType<typeof fakeUser>;
  content?: string;
  channel?: ReturnType<typeof fakeChannel>;
  repliedUser?: ReturnType<typeof fakeUser> | null;
  referenceId?: string;
  referenceContent?: string;
  referenceComponents?: unknown[];
  joinedAt?: Date | null;
  mentions?: ReturnType<typeof fakeUser>[];
  guild?: ReturnType<typeof fakeGuild>;
}

export function fakeMessage(input: FakeMessageOptions = {}) {
  const author = input.author ?? fakeUser();
  const channel = input.channel ?? fakeChannel();
  const replies: SentPayload[] = [];
  return {
    id: fakeId(),
    client: { user: BOT_USER },
    author,
    content: input.content ?? "Salam, necəsiniz?",
    system: false,
    channel,
    channelId: channel.id,
    guild: input.guild ?? fakeGuild(),
    member: fakeMember(author, input.joinedAt ?? null),
    attachments: new Map(),
    reference:
      input.referenceId || input.repliedUser
        ? { messageId: input.referenceId ?? fakeId() }
        : null,
    mentions: {
      repliedUser: input.repliedUser ?? null,
      users: { size: input.mentions?.length ?? 0, first: () => input.mentions?.[0], values: () => input.mentions ?? [] },
    },
    fetchReference: vi.fn(async () => ({
      author: input.repliedUser,
      content: input.referenceContent ?? "",
      components: input.referenceComponents ?? [],
    })),
    inGuild: () => true,
    replies,
    async reply(payload: unknown) {
      replies.push(serialise("reply", payload));
      return { id: fakeId() };
    },
    react: vi.fn(async () => undefined),
  };
}
