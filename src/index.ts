import "./env.js";
import { Client, GatewayIntentBits, Partials } from "discord.js";
import { registerEvents } from "./events/index.js";
import { db } from "./services/database.js";
import { logger } from "./utils/logger.js";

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

const client = new Client({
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

const shutdown = async (signal: string): Promise<void> => {
  logger.info(`${signal} received. Shutting down...`);
  // No new events first, so that nothing needs the database after it closes.
  await client.destroy();
  try {
    await db.$disconnect();
    logger.info("Database disconnected");
  } catch (error) {
    logger.error("Error disconnecting database", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", {
    reason: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", {
    error: error.message,
    stack: error.stack,
  });
});

async function main(): Promise<void> {
  validateEnv();
  registerEvents(client);

  const token = process.env.DISCORD_TOKEN as string;
  await client.login(token);
}

void main().catch((error) => {
  logger.error("Fatal startup error", {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exit(1);
});
