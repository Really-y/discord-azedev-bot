import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";

/**
 * A small local Discord: enough REST and gateway for the real bot process to
 * log in, post, open threads and answer interactions. It rejects payloads that
 * Discord itself would reject, which unit test fakes cannot do.
 */
export const GUILD = "100000000000000001";
export const BOT = "100000000000000002";
const EPOCH = 1420070400000n;

let sequence = 0;
export function snowflake(at = Date.now()): string {
  sequence = (sequence + 1) % 4096;
  return (((BigInt(at) - EPOCH) << 22n) | BigInt(sequence)).toString();
}

export interface MockMessage {
  id: string;
  channel_id: string;
  content: string;
  embeds: any[];
  components: any[];
  allowed_mentions?: any;
  [key: string]: any;
}

export interface InteractionResult {
  /** Response type: 4 reply, 5 deferred reply, 6 deferred update, 7 update, 9 modal. */
  type: number;
  ephemeral: boolean;
  /** The latest visible payload, whether from the reply or a later edit. */
  body: any;
  followUps: any[];
}

interface PendingInteraction extends InteractionResult {
  answered: boolean;
}

/** Bit positions of the permissions that the mock enforces. */
const MAY = {
  manageChannels: 4n, view: 10n, send: 11n, readHistory: 16n, connect: 20n, manageRoles: 28n,
  manageThreads: 34n, createThreads: 35n, createPrivateThreads: 36n, sendInThreads: 38n, createEvents: 44n,
} as const;
type Permission = keyof typeof MAY;
const bits = (...names: Permission[]) => names.reduce((sum, name) => sum | (1n << MAY[name]), 0n);

/** What the invite link in the README grants, so that a missing one is noticed. */
const invited = readFileSync("README.md", "utf8").match(/permissions=(\d+)/)![1];

/** Discord gives out the whole member list this often. */
const MEMBER_LIST_MS = 30_000;

const user = (id: string, username: string, bot = false) => ({
  id, username, bot, discriminator: "0", global_name: null, avatar: null,
});

export class MockDiscord {
  readonly problems: string[] = [];
  readonly messages: MockMessage[] = [];
  /** The server that interactions claim to come from. */
  interactionGuild = GUILD;
  readonly channels = new Map<string, any>();
  readonly roles = new Map<string, any>();
  readonly members = new Map<string, any>();
  readonly events: any[] = [];
  commands: any[] = [];
  /** Registered for every server, as a bot without DISCORD_GUILD_ID does. */
  globalCommands: any[] = [];
  /** Drops every connection, like a network outage. */
  down = false;
  /** How long answers take to arrive after they took effect. */
  delayMs = 0;
  private readonly interactions = new Map<string, PendingInteraction>();
  private http!: Server;
  private sockets!: WebSocketServer;
  private socket: WebSocket | null = null;
  private eventNumber = 0;
  private memberListAt = 0;

  constructor() {
    this.addRole(GUILD, "@everyone", 0, bits("view", "send", "sendInThreads", "readHistory", "connect").toString());
    this.addRole("100000000000000003", "Azedev OS", 50, invited);
    this.addMember(BOT, "azedev-bot", { bot: true, roles: ["100000000000000003"] });
  }

  addRole(id: string, name: string, position: number, permissions: string) {
    const role = { id, name, position, permissions, color: 0, hoist: false, managed: false, mentionable: true, flags: 0 };
    this.roles.set(id, role);
    return role;
  }

  addMember(id: string, username: string, over: { bot?: boolean; roles?: string[]; joinedAt?: Date } = {}) {
    const member = {
      user: user(id, username, over.bot),
      roles: over.roles ?? [],
      joined_at: (over.joinedAt ?? new Date(Date.now() - 90 * 86_400_000)).toISOString(),
      deaf: false, mute: false, flags: 0, nick: null, avatar: null,
    };
    this.members.set(id, member);
    return member;
  }

  addChannel(name: string, extra: object = {}) {
    const channel = {
      id: snowflake(), guild_id: GUILD, type: 0, name, position: this.channels.size,
      permission_overwrites: [], nsfw: false, parent_id: null, ...extra,
    };
    this.channels.set(channel.id, channel);
    return channel;
  }

  /** Whether the bot itself may do this, in a channel or in the whole server. */
  private botMay(permission: Permission, channelId?: string): boolean {
    const { roles } = this.members.get(BOT);
    let granted = [GUILD, ...roles].reduce((sum, id) => sum | BigInt(this.roles.get(id)?.permissions ?? 0), 0n);
    const channel = this.channels.get(channelId ?? "");
    const place = [10, 11, 12].includes(channel?.type) ? this.channels.get(channel.parent_id) : channel;
    const apply = (ids: string[]) => {
      const found = (place?.permission_overwrites ?? []).filter(({ id }: any) => ids.includes(id));
      for (const { deny = 0 } of found) granted &= ~BigInt(deny);
      for (const { allow = 0 } of found) granted |= BigInt(allow);
    };
    apply([GUILD]);
    apply(roles);
    apply([BOT]);
    return (granted & bits(permission)) !== 0n;
  }

  /** What a bot is told about a channel: next to nothing when it cannot see it. */
  private asSeen(channel: any) {
    if (channel.type === 1 || this.botMay("view", channel.id)) return channel;
    const { id, type, position, parent_id, guild_id } = channel;
    return {
      id, type, position, parent_id, guild_id, name: "___hidden___", flags: 1 << 17,
      permission_overwrites: [{ id: GUILD, type: 0, allow: "0", deny: bits("view").toString() }],
    };
  }

  /** The permission that this request needs and the bot does not have. */
  private missing(method: string, path: string, body: any): Permission | null {
    const [, scope, id, ...rest] = path.split("/");
    const needs: Permission[] = [];
    const route = `${method} ${rest.join("/")}`;
    const isThread = [10, 11, 12].includes(this.channels.get(id)?.type);
    if (scope === "channels" && this.channels.has(id) && this.channels.get(id).type !== 1) {
      needs.push("view");
      if (route === "POST messages") needs.push(isThread ? "sendInThreads" : "send");
      if (route === "GET messages" || body.message_reference) needs.push("readHistory");
      if (/^POST messages\/\d+\/threads$/.test(route)) needs.push("createThreads");
      if (route === "POST threads") needs.push("createPrivateThreads");
      if (route === "DELETE ") needs.push(isThread ? "manageThreads" : "manageChannels");
    }
    if (scope === "guilds") {
      if (route === "POST channels") needs.push("manageChannels");
      if (route === "POST roles" || /^(PUT|DELETE) members\/\d+\/roles/.test(route)) needs.push("manageRoles");
      if (route === "POST scheduled-events") needs.push("createEvents");
    }
    return needs.find((permission) => !this.botMay(permission, scope === "channels" ? id : undefined)) ?? null;
  }

  async start(): Promise<string> {
    this.http = createServer((request, response) => {
      if (this.down) return void request.socket.destroy();
      void this.handle(request).then(
        async ({ status, body }) => {
          if (this.delayMs) await pause(this.delayMs);
          if (body === undefined) return void response.writeHead(status).end();
          response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
        },
        (error: Error) => {
          this.problems.push(`mock failure: ${error.stack}`);
          response.writeHead(500).end();
        },
      );
    });
    this.sockets = new WebSocketServer({ server: this.http });
    this.sockets.on("connection", (socket) => this.connect(socket));
    await new Promise<void>((resolve) => this.http.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.http.address() as AddressInfo).port}/api`;
  }

  async stop() {
    this.socket?.terminate();
    this.sockets.close();
    this.http.closeAllConnections();
    await new Promise((resolve) => this.http.close(resolve));
  }

  // ── Gateway ───────────────────────────────────────────

  /** Ends the connection the way Discord does, for example 4004 after a token reset. */
  closeConnection(code: number) {
    this.socket?.close(code);
  }

  private connect(socket: WebSocket) {
    this.socket = socket;
    socket.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 41_250 } }));
    socket.on("message", (raw) => {
      const { op, d } = JSON.parse(String(raw));
      if (op === 1) socket.send(JSON.stringify({ op: 11 }));
      if (op === 2) {
        this.dispatch("READY", {
          v: 10, user: user(BOT, "azedev-bot", true), guilds: [{ id: GUILD, unavailable: true }],
          session_id: "session", resume_gateway_url: this.gatewayUrl, application: { id: BOT, flags: 0 },
        });
        this.sendGuild();
      }
      if (op === 8) {
        const wait = this.memberListAt + MEMBER_LIST_MS - Date.now();
        if (wait > 0) {
          this.dispatch("RATE_LIMITED", { opcode: 8, retry_after: wait / 1000, meta: { guild_id: GUILD, nonce: d.nonce } });
          return;
        }
        this.memberListAt = Date.now();
        this.dispatch("GUILD_MEMBERS_CHUNK", {
          guild_id: GUILD, members: [...this.members.values()], chunk_index: 0, chunk_count: 1, nonce: d.nonce,
        });
      }
    });
  }

  private sendGuild() {
    this.dispatch("GUILD_CREATE", {
      ...this.guild(), unavailable: false, member_count: this.members.size, joined_at: new Date().toISOString(),
      large: false, channels: [...this.channels.values()].map((channel) => this.asSeen(channel)), threads: [], voice_states: [],
      presences: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [],
      // As on a real server, only the bot itself is certain to be cached.
      members: [this.members.get(BOT)],
    });
  }

  /** The server is out of reach for a while, and `leaver` goes meanwhile. */
  outage(leaver: string) {
    this.dispatch("GUILD_DELETE", { id: GUILD, unavailable: true });
    this.members.delete(leaver);
    this.memberListAt = 0;
    this.sendGuild();
  }

  private get gatewayUrl() {
    return `ws://127.0.0.1:${(this.http.address() as AddressInfo).port}`;
  }

  /** The bot is added to a second server that has one channel. */
  joinServer(id: string, channel: any) {
    this.channels.set(channel.id, channel);
    this.dispatch("GUILD_CREATE", {
      ...this.guild(), id, name: "Elsewhere", unavailable: false, member_count: 2, joined_at: new Date().toISOString(),
      large: false, channels: [channel], roles: [{ ...this.roles.get(GUILD), id }], threads: [], voice_states: [],
      presences: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [],
      members: [this.members.get(BOT)],
    });
  }

  private guild() {
    return {
      id: GUILD, name: "Azedev", owner_id: "1", roles: [...this.roles.values()], emojis: [], stickers: [],
      features: [], afk_channel_id: null, afk_timeout: 300, system_channel_id: null, premium_tier: 0,
      verification_level: 0, default_message_notifications: 0, explicit_content_filter: 0, mfa_level: 0,
      preferred_locale: "en-US", nsfw_level: 0, premium_progress_bar_enabled: false, system_channel_flags: 0,
    };
  }

  dispatch(event: string, data: unknown) {
    this.socket?.send(JSON.stringify({ op: 0, t: event, s: ++this.eventNumber, d: data }));
  }

  join(id: string, username: string) {
    this.dispatch("GUILD_MEMBER_ADD", { ...this.addMember(id, username, { joinedAt: new Date() }), guild_id: GUILD });
  }

  leave(id: string) {
    const { user: left } = this.members.get(id);
    this.members.delete(id);
    this.dispatch("GUILD_MEMBER_REMOVE", { guild_id: GUILD, user: left });
  }

  say(authorId: string, channelId: string, content: string, replyTo?: MockMessage): MockMessage {
    const member = this.members.get(authorId);
    const mentions = [...content.matchAll(/<@(\d+)>/g)].map(([, id]) => this.members.get(id).user);
    if (replyTo) mentions.push(replyTo.author);
    const message: MockMessage = {
      ...this.baseMessage(channelId), author: member.user, content, mentions,
      type: replyTo ? 19 : 0,
      ...(replyTo && {
        message_reference: { message_id: replyTo.id, channel_id: channelId, guild_id: GUILD },
        referenced_message: replyTo,
      }),
    };
    this.messages.push(message);
    const { user: _user, ...partialMember } = member;
    this.dispatch("MESSAGE_CREATE", { ...message, guild_id: GUILD, member: partialMember });
    return message;
  }

  react(userId: string, message: MockMessage) {
    this.dispatch("MESSAGE_REACTION_ADD", {
      user_id: userId, channel_id: message.channel_id, message_id: message.id, guild_id: GUILD,
      member: this.members.get(userId), emoji: { id: null, name: "👍" }, burst: false, type: 0,
    });
  }

  speak(userId: string, channelId: string | null) {
    this.dispatch("VOICE_STATE_UPDATE", {
      guild_id: this.interactionGuild, channel_id: channelId, user_id: userId, member: this.members.get(userId),
      session_id: `voice-${userId}`, deaf: false, mute: false, self_deaf: false, self_mute: false,
      self_video: false, suppress: false, request_to_speak_timestamp: null,
    });
  }

  private baseMessage(channelId: string) {
    return {
      id: snowflake(), channel_id: channelId, content: "", embeds: [] as any[], components: [] as any[],
      attachments: [], mentions: [] as any[], mention_roles: [], mention_everyone: false, pinned: false, tts: false,
      timestamp: new Date().toISOString(), edited_timestamp: null, type: 0, flags: 0,
      author: user(BOT, "azedev-bot", true),
    };
  }

  // ── Interactions ──────────────────────────────────────

  private async interact(userId: string, channelId: string, payload: object, admin: boolean): Promise<InteractionResult> {
    const id = snowflake();
    const token = `token-${id}`;
    const pending: PendingInteraction = { type: 0, ephemeral: false, body: null, followUps: [], answered: false };
    this.interactions.set(token, pending);
    const permissions = admin ? "8" : ((1n << 10n) | (1n << 11n)).toString();
    this.dispatch("INTERACTION_CREATE", {
      id, token, application_id: BOT, version: 1, guild_id: this.interactionGuild, channel_id: channelId,
      channel: this.channels.get(channelId), locale: "en-US", guild_locale: "en-US", app_permissions: "0",
      entitlements: [], authorizing_integration_owners: {}, context: 0, attachment_size_limit: 1e7,
      member: { ...this.members.get(userId), permissions }, ...payload,
    });
    const started = Date.now();
    while (!pending.answered) {
      if (Date.now() - started > 3000) {
        throw new Error(`No response within 3 s: ${JSON.stringify(payload).slice(0, 200)}`);
      }
      await pause(5);
    }
    // A deferred response is complete once it has been filled in.
    while (pending.type === 5 && pending.body === null) {
      if (Date.now() - started > 6000) throw new Error("Deferred reply was never completed");
      await pause(5);
    }
    // Let edits and follow-ups that are part of the same handler arrive.
    await pause(60);
    return pending;
  }

  command(
    userId: string, channelId: string, name: string,
    options: { sub?: string; values?: Record<string, string | number | boolean>; admin?: boolean } = {},
  ) {
    const definition = this.commands.find((command) => command.name === name);
    if (!definition) throw new Error(`/${name} is not registered`);
    const scope = options.sub
      ? definition.options.find((option: any) => option.name === options.sub)
      : definition;
    const resolved: any = { users: {}, members: {}, roles: {}, channels: {} };
    const values = Object.entries(options.values ?? {}).map(([key, value]) => {
      const option = (scope.options ?? []).find((candidate: any) => candidate.name === key);
      if (!option) throw new Error(`/${name} has no option ${key}`);
      if (option.type === 6) {
        const { user: target, ...member } = this.members.get(String(value));
        resolved.users[target.id] = target;
        resolved.members[target.id] = { ...member, permissions: "0" };
      }
      if (option.type === 7) resolved.channels[String(value)] = { ...this.channels.get(String(value)), permissions: "0" };
      if (option.type === 8) resolved.roles[String(value)] = this.roles.get(String(value));
      return { name: key, type: option.type, value };
    });
    return this.interact(userId, channelId, {
      type: 2,
      data: {
        id: snowflake(), name, type: 1, resolved,
        options: options.sub ? [{ name: options.sub, type: 1, options: values }] : values,
      },
    }, options.admin ?? false);
  }

  /** Presses a button. `source` is the message or interaction body holding it. */
  press(userId: string, channelId: string, source: any, customId: string, admin = false) {
    const button = buttonsOf(source).find((candidate) => candidate.custom_id === customId);
    if (!button) throw new Error(`No button ${customId} in ${JSON.stringify(buttonsOf(source))}`);
    if (button.disabled) throw new Error(`Button ${customId} is disabled`);
    return this.interact(userId, channelId, {
      type: 3, message: { ...this.baseMessage(channelId), ...source },
      data: { custom_id: customId, component_type: 2 },
    }, admin);
  }

  select(userId: string, channelId: string, source: any, customId: string, values: string[]) {
    return this.interact(userId, channelId, {
      type: 3, message: { ...this.baseMessage(channelId), ...source },
      data: { custom_id: customId, component_type: 3, values },
    }, false);
  }

  submit(userId: string, channelId: string, source: any, modal: any, values: Record<string, string>, admin = false) {
    const inputs = modal.components.flatMap((row: any) => row.components ?? [row.component]);
    for (const input of inputs) {
      const value = values[input.custom_id] ?? "";
      if (input.required !== false && !value) throw new Error(`Modal field ${input.custom_id} is required`);
    }
    const channels: Record<string, any> = {};
    const answer = ({ type, custom_id }: any) => {
      const value = values[custom_id] ?? "";
      if (type !== 8) return { type, custom_id, value };
      if (value) channels[value] = { ...this.channels.get(value), permissions: "0" };
      return { type, custom_id, values: value ? [value] : [] };
    };
    return this.interact(userId, channelId, {
      type: 5, message: source ? { ...this.baseMessage(channelId), ...source } : undefined,
      data: {
        custom_id: modal.custom_id,
        components: modal.components.map((row: any) =>
          row.component ? { type: 18, component: answer(row.component) } : { type: 1, components: row.components.map(answer) }),
        resolved: { channels },
      },
    }, admin);
  }

  // ── REST ──────────────────────────────────────────────

  private async handle(request: IncomingMessage): Promise<{ status: number; body?: unknown }> {
    const url = new URL(request.url ?? "/", "http://mock");
    const path = decodeURIComponent(url.pathname).replace(/^\/api\/v10/, "");
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = parseBody(Buffer.concat(chunks), request.headers["content-type"] ?? "");
    const route = `${request.method} ${path}`;
    const reject = (message: string) => {
      this.problems.push(`${route}: ${message}`);
      return { status: 400, body: { code: 50035, message } };
    };
    let match: RegExpMatchArray | null;

    const missing = this.missing(request.method ?? "", path, body);
    if (missing) {
      this.problems.push(`${route}: the bot lacks ${missing}`);
      return { status: 403, body: { code: missing === "view" ? 50001 : 50013, message: "Missing Permissions" } };
    }

    if (route === "GET /gateway/bot") {
      return ok({
        url: this.gatewayUrl, shards: 1,
        session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 },
      });
    }
    if ((match = path.match(/^\/applications\/\d+\/commands(?:\/(\w+))?$/)) && request.method !== "PUT") {
      if (request.method === "GET") return ok(this.globalCommands);
      this.globalCommands = this.globalCommands.filter(({ id }) => id !== match![1]);
      return { status: 204 };
    }
    if (request.method === "PUT" && path.endsWith("/commands")) {
      this.commands = body;
      const problem = body.map(commandProblem).find(Boolean);
      return problem ? reject(problem) : ok(body);
    }
    if ((match = route.match(/^POST \/interactions\/\d+\/(token-\d+)\/callback$/))) {
      const pending = this.interactions.get(match[1])!;
      if (pending.answered) return reject("interaction answered twice");
      const data = body.data ?? {};
      if (body.type === 4 || body.type === 7) {
        const problem = messageProblem(data, body.type === 7);
        if (problem) return reject(problem);
        pending.body = data;
      }
      if (body.type === 9) {
        if (data.title.length > 45) return reject("modal title too long");
        pending.body = data;
      }
      pending.type = body.type;
      pending.ephemeral = Boolean((data.flags ?? 0) & 64);
      pending.answered = true;
      return url.searchParams.get("with_response") === "true"
        ? ok({ interaction: { id: "1", type: 2 }, resource: { type: body.type, message: { ...this.baseMessage("1"), ...data } } })
        : { status: 204 };
    }
    if ((match = path.match(/^\/webhooks\/\d+\/(token-\d+)(\/messages\/@original)?$/))) {
      const pending = this.interactions.get(match[1])!;
      if (!pending.answered) return reject("interaction followed up before it was answered");
      if (request.method === "GET") return ok({ ...this.baseMessage("1"), ...pending.body });
      const problem = messageProblem(body, request.method === "PATCH");
      if (problem) return reject(problem);
      if (match[2]) pending.body = { ...pending.body, ...body };
      else pending.followUps.push(body);
      return ok({ ...this.baseMessage("1"), ...body });
    }
    if (route === "POST /users/@me/channels") {
      const recipient = this.members.get(body.recipient_id).user;
      const channel = { id: `dm-${recipient.id}`, type: 1, recipients: [recipient] };
      this.channels.set(channel.id, channel);
      return ok(channel);
    }
    if ((match = route.match(/^POST \/channels\/((?:dm-)?\d+)\/messages$/))) {
      if (!this.channels.has(match[1])) return { status: 404, body: { code: 10003, message: "Unknown Channel" } };
      const problem = messageProblem(body);
      if (problem) return reject(problem);
      const message = { ...this.baseMessage(match[1]), ...body, id: snowflake() };
      this.messages.push(message);
      const { nonce: _nonce, ...stored } = message;
      return ok(stored);
    }
    if ((match = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/))) {
      const index = this.messages.findIndex((message) => message.id === match![2]);
      if (index < 0) return { status: 404, body: { code: 10008, message: "Unknown Message" } };
      if (request.method === "DELETE") {
        this.messages.splice(index, 1);
        return { status: 204 };
      }
      if (request.method === "PATCH") {
        const problem = messageProblem(body, true);
        if (problem) return reject(problem);
        Object.assign(this.messages[index], body);
      }
      return ok(this.messages[index]);
    }
    if ((match = route.match(/^GET \/channels\/(\d+)\/messages$/))) {
      const after = BigInt(url.searchParams.get("after") ?? 0);
      const id = match[1];
      return ok(this.messages.filter((m) => m.channel_id === id && BigInt(m.id) > after).reverse());
    }
    if ((match = route.match(/^POST \/channels\/(\d+)(?:\/messages\/(\d+))?\/threads$/))) {
      if (!body.name || body.name.length > 100) return reject("thread name must be 1-100 characters");
      const thread = this.addChannel(body.name, {
        // A thread started from a message shares its ID.
        ...(match[2] && { id: match[2] }),
        type: body.type ?? 11, parent_id: match[1], owner_id: BOT, message_count: 0, member_count: 1,
        thread_metadata: { archived: false, auto_archive_duration: body.auto_archive_duration ?? 1440, archive_timestamp: new Date().toISOString(), locked: false },
      });
      this.channels.set(thread.id, thread);
      return ok(thread);
    }
    if (request.method === "PUT" && /^\/channels\/\d+\/thread-members\/\d+$/.test(path)) return { status: 204 };
    if ((match = route.match(/^GET \/channels\/(\d+)$/))) {
      const channel = this.channels.get(match[1]);
      return channel ? ok(channel) : { status: 404, body: { code: 10003, message: "Unknown Channel" } };
    }
    if ((match = route.match(/^DELETE \/channels\/(\d+)$/))) {
      const channel = this.channels.get(match[1]);
      this.channels.delete(match[1]);
      return channel ? ok(channel) : { status: 404, body: { code: 10003, message: "Unknown Channel" } };
    }
    if (route === `POST /guilds/${GUILD}/channels`) {
      const channel = this.addChannel(body.name, { topic: body.topic, permission_overwrites: body.permission_overwrites ?? [] });
      this.dispatch("CHANNEL_CREATE", channel);
      return ok(channel);
    }
    if (route === `POST /guilds/${GUILD}/roles`) {
      const role = { ...this.addRole(snowflake(), body.name, 1, body.permissions ?? "0"), color: body.color ?? 0 };
      this.dispatch("GUILD_ROLE_CREATE", { guild_id: GUILD, role });
      return ok(role);
    }
    if (route === `GET /guilds/${GUILD}/roles`) return ok([...this.roles.values()]);
    if ((match = path.match(/^\/guilds\/\d+\/members\/(\d+)(?:\/roles\/(\d+))?$/))) {
      const member = this.members.get(match[1]);
      if (!member) return { status: 404, body: { code: 10007, message: "Unknown Member" } };
      if (!match[2]) return ok(member);
      member.roles = member.roles.filter((id: string) => id !== match![2]);
      if (request.method === "PUT") member.roles.push(match[2]);
      return { status: 204 };
    }
    if (route === `GET /guilds/${GUILD}/scheduled-events`) return ok(this.events);
    if (route === `POST /guilds/${GUILD}/scheduled-events`) {
      const isExternal = body.entity_type === 3;
      if (!body.name || body.name.length > 100) return reject("event name must be 1-100 characters");
      if (body.privacy_level !== 2) return reject("bad event privacy level");
      if (!(Date.parse(body.scheduled_start_time) > Date.now())) return reject("event starts in the past");
      if (isExternal && !(body.entity_metadata?.location && body.scheduled_end_time)) return reject("external event needs a place and an end");
      if (isExternal === Boolean(body.channel_id)) return reject("event channel does not fit its type");
      const event = { ...body, id: snowflake(), guild_id: GUILD, creator_id: BOT, status: 1, entity_id: null };
      this.events.push(event);
      return ok(event);
    }
    if ((match = route.match(/^GET \/guilds\/\d+\/scheduled-events\/(\d+)$/))) {
      const event = this.events.find(({ id }) => id === match![1]);
      return event ? ok(event) : { status: 404, body: { code: 10070, message: "Unknown Guild Scheduled Event" } };
    }
    if ((match = route.match(/^GET \/users\/(\d+)$/))) return ok(this.members.get(match[1])?.user);
    return reject("route not implemented in the mock");
  }
}

const ok = (body: unknown) => ({ status: 200, body });

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function buttonsOf(source: any): any[] {
  return (source?.components ?? []).flatMap((row: any) => row.components ?? [])
    .filter((component: any) => component.type === 2);
}

/** Uploads arrive as multipart with the JSON in a payload_json part. */
function parseBody(raw: Buffer, type: string): any {
  if (raw.length === 0) return {};
  const text = raw.toString("utf8");
  if (type.includes("application/json")) return JSON.parse(text);
  const json = text.match(/name="payload_json"[^\r\n]*\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)\r\n--/);
  return json ? JSON.parse(json[1]) : {};
}

function messageProblem(body: any, isEdit = false): string | null {
  const embeds: any[] = body.embeds ?? [];
  const rows: any[] = body.components ?? [];
  if (!isEdit && !body.content && !embeds.length && !rows.length && !body.attachments?.length) return "empty message";
  if ((body.content?.length ?? 0) > 2000) return "content over 2000 characters";
  if (embeds.length > 10) return "over 10 embeds";
  let total = 0;
  for (const embed of embeds) {
    if ((embed.title?.length ?? 0) > 256) return "embed title too long";
    if ((embed.description?.length ?? 0) > 4096) return "embed description too long";
    if ((embed.footer?.text?.length ?? 0) > 2048) return "embed footer too long";
    if ((embed.fields?.length ?? 0) > 25) return "over 25 embed fields";
    for (const field of embed.fields ?? []) {
      if (!field.name || field.name.length > 256) return "bad embed field name";
      if (!field.value || field.value.length > 1024) return "bad embed field value";
      total += field.name.length + field.value.length;
    }
    if (!embed.title && !embed.description && !embed.fields?.length) return "empty embed";
    total += (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text?.length ?? 0);
  }
  if (total > 6000) return "embeds over 6000 characters";
  if (rows.length > 5) return "over 5 action rows";
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.components?.length || row.components.length > 5) return "action row must have 1-5 components";
    if (row.components.some(({ type }: any) => type === 3) && row.components.length > 1) return "a select needs its own row";
    for (const { type, custom_id: id, url, label, emoji, ...select } of row.components) {
      if (!url && (!id || id.length > 100)) return "bad custom_id";
      if (id && ids.has(id)) return `duplicate custom_id ${id}`;
      if (id) ids.add(id);
      if (type === 3) {
        const { options = [], min_values: min = 1, max_values: max = 1, placeholder = "" } = select;
        if (options.length < 1 || options.length > 25) return "select must have 1-25 options";
        if (min > max || max > options.length) return "bad select limits";
        if (placeholder.length > 150) return "select placeholder too long";
        if (options.some((o: any) => !o.label || o.label.length > 100)) return "bad select option";
        if (options.filter((o: any) => o.default).length > max) return "too many default options";
        continue;
      }
      if ((label?.length ?? 0) > 80) return "button label too long";
      if (!label && !emoji) return "button without label";
    }
  }
  const { allowed_mentions: allowed } = body;
  if (allowed?.parse?.includes("users") && allowed.users?.length) return "allowed_mentions parse and users are exclusive";
  if (allowed?.parse?.includes("roles") && allowed.roles?.length) return "allowed_mentions parse and roles are exclusive";
  if ((allowed?.users?.length ?? 0) > 100) return "over 100 allowed user mentions";
  if (new Set(allowed?.users ?? []).size !== (allowed?.users ?? []).length) return "duplicate allowed user mentions";
  return null;
}

function commandProblem(command: any): string | null {
  const check = (node: any, path: string): string | null => {
    if (!/^[-_'\p{L}\p{N}]{1,32}$/u.test(node.name) || node.name !== node.name.toLowerCase()) return `${path}: bad name`;
    if (!node.description || node.description.length > 100) return `${path}: description must be 1-100 characters`;
    if ((node.options?.length ?? 0) > 25 || (node.choices?.length ?? 0) > 25) return `${path}: over 25 options or choices`;
    let optionalSeen = false;
    const names = new Set<string>();
    for (const option of node.options ?? []) {
      if (names.has(option.name)) return `${path}: duplicate option ${option.name}`;
      names.add(option.name);
      if (option.required && optionalSeen) return `${path}: required option after an optional one`;
      if (option.type > 2 && !option.required) optionalSeen = true;
      const problem = check(option, `${path} ${option.name}`);
      if (problem) return problem;
    }
    return null;
  };
  return check(command, `/${command.name}`);
}
