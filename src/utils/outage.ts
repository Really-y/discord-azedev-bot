import { DiscordjsError } from "discord.js";

/**
 * Whether a request failed because Discord or the network was down, and not
 * because of what was asked for. Network errors have no HTTP status.
 */
export function isOutage(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof DiscordjsError)
    return false;
  const { status } = error as { status?: unknown };
  return typeof status === "number" ? status >= 500 : true;
}

/** Errors after which Discord may well have received the request. */
const NO_ANSWER =
  /AbortError|TimeoutError|ECONNRESET|UND_ERR_(SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT)/;

/**
 * Whether a message surely did not arrive because of an outage, and may be sent
 * again. When only the answer was lost, people would be pinged twice.
 */
export function wasNotSent(error: unknown): boolean {
  if (!isOutage(error)) return false;
  const { name, code, cause } = error as Error & {
    code?: unknown;
    cause?: { code?: unknown };
  };
  return !NO_ANSWER.test(`${name} ${String(code)} ${String(cause?.code)}`);
}
