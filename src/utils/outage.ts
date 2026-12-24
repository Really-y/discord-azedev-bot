import { DiscordjsError } from "discord.js";

/**
 * Whether sending failed because Discord or the network was down, and not
 * because of the message or the channel: then it is worth another try later.
 * Network errors have no HTTP status.
 */
export function isOutage(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof DiscordjsError)
    return false;
  const { status } = error as { status?: unknown };
  return typeof status === "number" ? status >= 500 : true;
}
