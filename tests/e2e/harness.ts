import { execFileSync, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { BOT, GUILD, MockDiscord, pause } from "./mockDiscord.js";
import type { MockMessage } from "./mockDiscord.js";

/** The compiled bot as its own process, with a mock Discord and a new database. */
export class Harness {
  readonly discord = new MockDiscord();
  readonly db: PrismaClient;
  private readonly dir = mkdtempSync(join(tmpdir(), "azedev-bot-e2e-"));
  private readonly databaseUrl = `file:${join(this.dir, "bot.db")}`;
  private env: NodeJS.ProcessEnv = {};
  private bot: ChildProcess | null = null;
  private jobs = 0;
  output = "";

  constructor() {
    this.db = new PrismaClient({ datasourceUrl: this.databaseUrl });
  }

  async prepare(overrides: NodeJS.ProcessEnv = {}) {
    this.env = {
      ...process.env,
      DISCORD_TOKEN: `${Buffer.from(BOT).toString("base64")}.mock.token`,
      DISCORD_CLIENT_ID: BOT,
      DISCORD_GUILD_ID: GUILD,
      DATABASE_URL: this.databaseUrl,
      GEMINI_API_KEY: "mock",
      GROQ_API_KEY: "mock",
      MOCK_DISCORD_API: await this.discord.start(),
      ...overrides,
    };
    execFileSync("npx", ["prisma", "migrate", "deploy"], { env: this.env, stdio: "pipe" });
  }

  /** Starts the process without waiting for it to be ready. */
  launch(env: NodeJS.ProcessEnv = {}) {
    this.output = "";
    this.bot = spawn("node", ["--import", "./tests/e2e/redirect.mjs", "dist/index.js"], {
      env: { ...this.env, ...env },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
    const collect = (chunk: Buffer) => (this.output += chunk);
    this.bot.stdout!.on("data", collect);
    this.bot.stderr!.on("data", collect);
    return this.bot;
  }

  async startBot() {
    this.launch();
    await this.until("startup", () => this.output.includes("Startup complete"), 20_000);
  }

  async stopBot() {
    const { bot } = this;
    if (!bot || bot.exitCode !== null) return;
    const exited = new Promise((resolve) => bot.once("exit", resolve));
    bot.kill("SIGTERM");
    await exited;
  }

  async dispose() {
    await this.stopBot();
    await this.discord.stop();
    await this.db.$disconnect();
    rmSync(this.dir, { recursive: true, force: true });
  }

  /** Moves the bot's clock to `at`, then runs `dist/<file>`'s `fn(client)`. */
  async run(at: Date, file: string, fn: string) {
    const id = ++this.jobs;
    const done = new Promise<void>((resolve, reject) => {
      const listener = (reply: { id: number; error?: string }) => {
        if (reply.id !== id) return;
        this.bot!.off("message", listener);
        if (reply.error) reject(new Error(`${fn}: ${reply.error}`));
        else resolve();
      };
      this.bot!.on("message", listener);
    });
    this.bot!.send({ id, at: at.getTime(), file, fn });
    await done;
  }

  async until<T>(what: string, probe: () => T | Promise<T>, ms = 6000): Promise<NonNullable<T>> {
    const deadline = Date.now() + ms;
    for (;;) {
      const value = await probe();
      if (value) return value;
      if (Date.now() > deadline || (this.bot && this.bot.exitCode !== null)) {
        throw new Error(`Timed out waiting for ${what}\n${this.output.slice(-3000)}`);
      }
      await pause(20);
    }
  }

  /** Errors the bot logged. The AI is unreachable here on purpose. */
  errors(): string[] {
    return this.output
      .split("\n")
      .filter((line) => line.includes("[ERROR]") && !line.includes("AI providers"));
  }

  member(discordId: string) {
    return this.db.user.findUnique({ where: { discordId } });
  }

  channel(name: string) {
    return [...this.discord.channels.values()].find((channel) => channel.name === name);
  }

  posts(channelId: string): MockMessage[] {
    return this.discord.messages.filter((m) => m.channel_id === channelId && m.author.bot);
  }
}
