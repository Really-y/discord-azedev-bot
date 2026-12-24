import type { Client } from "discord.js";
import type { BotEvent } from "../types/index.js";
import { readyEvent } from "./ready.js";
import { messageCreateEvent } from "./messageCreate.js";
import { messageBulkDeleteEvent, messageDeleteEvent } from "./messageDelete.js";
import { interactionCreateEvent } from "./interactionCreate.js";
import { messageReactionAddEvent } from "./messageReactionAdd.js";
import { guildAvailableEvent, guildCreateEvent } from "./guildCreate.js";
import {
  guildMemberAddEvent,
  guildMemberUpdateEvent,
} from "./guildMemberAdd.js";
import { guildMemberRemoveEvent } from "./guildMemberRemove.js";
import { isHomeGuild } from "../services/homeGuild.js";
import { untilDone } from "../utils/inFlight.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

const events: BotEvent[] = [
  readyEvent as BotEvent,
  messageCreateEvent as BotEvent,
  messageDeleteEvent as BotEvent,
  messageBulkDeleteEvent as BotEvent,
  interactionCreateEvent as BotEvent,
  messageReactionAddEvent as BotEvent,
  guildCreateEvent as BotEvent,
  guildAvailableEvent as BotEvent,
  guildMemberAddEvent as BotEvent,
  guildMemberUpdateEvent as BotEvent,
  guildMemberRemoveEvent as BotEvent,
];

/** The server a gateway payload belongs to, or null for DMs and lifecycle events. */
function guildIdOf(payload: unknown): string | null {
  const source = payload as {
    guild?: { id: string } | null;
    guildId?: string | null;
    message?: { guildId?: string | null };
  } | null;
  return (
    source?.guild?.id ?? source?.guildId ?? source?.message?.guildId ?? null
  );
}

export function registerEvents(client: Client): void {
  for (const event of events) {
    const handler = (...args: unknown[]) => {
      const guildId = guildIdOf(args[0]);
      if (guildId && !isHomeGuild(guildId)) return;
      untilDone(async () => event.execute(...args)).catch((error: unknown) => {
        logger.error(`[event:${event.name}] unhandled error`, {
          error: errorText(error),
        });
      });
    };

    if (event.once) {
      client.once(event.name, handler);
    } else {
      client.on(event.name, handler);
    }
  }
  logger.info(`Registered ${events.length} event listeners`);
}
