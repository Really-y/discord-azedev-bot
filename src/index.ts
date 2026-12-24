import "./env.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { registerEvents } from "./events/index.js";
import { checkDatabase, db } from "./services/database.js";
import { finishWork } from "./utils/inFlight.js";
import { logger } from "./utils/logger.js";
import { errorText } from "./utils/errorText.js";

const REQUIRED_ENV_VARS = [
  "DISCORD_TOKEN",
  "DISCORD_CLIENT_ID",
  "DATABASE_URL",
] as const;

function validateEnv(): void {
  const missing: string[] = [];
  for (const key of REQUIRED_ENV_VARS) {
    if (!process.env[key]) {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`,
    );
  }
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) {
    logger.warn("No AI key is set: built-in questions and texts are used");
  }
}

function createClient(): Client {
  const created = new Client({
    // A send that is repeated after a timeout then does not post twice.
    enforceNonce: true,
    // A message notifies only those it names in its own `allowedMentions`.
    allowedMentions: { parse: [] },
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
    // GuildMember is needed to hear about uncached members leaving.
    partials: [
      Partials.Channel,
      Partials.Message,
      Partials.User,
      Partials.Reaction,
      Partials.GuildMember,
    ],
  });
  registerEvents(created);
  // Sent only when discord.js will not reconnect: the token was reset or an
  // intent was turned off. A process that stays up would look healthy to pm2.
  created.on(Events.ShardDisconnect, ({ code }) => {
    if (!created.isReady()) return;
    logger.error(
      `Discord closed the connection for good (code ${code}). Check DISCORD_TOKEN and the intents in the Developer Portal`,
    );
    void shutdown("Lost connection", 1);
  });
  return created;
}

let client: Client | null = null;

/** Shorter than the time that pm2 and others are told to wait (README). */
const FINISH_WORK_MS = 10_000;

async function shutdown(reason: string, exitCode = 0): Promise<void> {
  logger.info(`${reason}. Shutting down...`);
  try {
    await finishWork(FINISH_WORK_MS);
    await client?.destroy();
    await db.$disconnect();
    logger.info("Database disconnected");
  } catch (error) {
    logger.error("Error while shutting down", { error: errorText(error) });
  }
  process.exit(exitCode);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  let received = false;
  process.on(signal, () => {
    // Pressing Ctrl+C again means now.
    if (received) process.exit(1);
    received = true;
    void shutdown(`${signal} received`);
  });
}

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", {
    reason: errorText(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});

// When whatever reads the log is gone, writing fails. Logging that failure would
// fail as well, over and over, so the bot goes on without a log instead.
for (const output of [process.stdout, process.stderr]) {
  output.on("error", () => {});
}

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", {
    error: error.message,
    stack: error.stack,
  });
});

const FIRST_RETRY_MS = 5_000;
const LONGEST_RETRY_MS = 5 * 60_000;

/** Wrong settings, which waiting does not repair. */
function isSettingsError(error: unknown): boolean {
  const { status } = error as { status?: unknown };
  return status === 401 || /token|intents?\b/i.test(errorText(error));
}

/** Discord or the network may be down for a while, for example after a reboot. */
async function logIn(token: string): Promise<void> {
  for (
    let wait = FIRST_RETRY_MS;
    ;
    wait = Math.min(wait * 2, LONGEST_RETRY_MS)
  ) {
    // A client that failed to connect is destroyed and cannot be used again.
    client = createClient();
    try {
      await client.login(token);
      return;
    } catch (error) {
      if (isSettingsError(error)) {
        throw new Error(
          `Discord refused the login: ${errorText(error)}. Check DISCORD_TOKEN, and that Server Members Intent and Message Content Intent are on in the Developer Portal`,
        );
      }
      logger.warn(`Discord is unreachable, next try in ${wait / 1000} s`, {
        error: errorText(error),
      });
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

async function main(): Promise<void> {
  validateEnv();
  try {
    await checkDatabase();
  } catch (error) {
    throw new Error(
      `The database cannot be used. Run "npx prisma migrate deploy", and check DATABASE_URL and that the file can be written. ${errorText(error).trim()}`,
    );
  }
  logger.info("Database connected");
  await logIn(process.env.DISCORD_TOKEN as string);
}

void main().catch((error) => {
  logger.error("Fatal startup error", { error: errorText(error) });
  process.exit(1);
});
