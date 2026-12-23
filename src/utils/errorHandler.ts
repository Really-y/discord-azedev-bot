import { logger } from "./logger.js";

export function handleError(context: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  logger.error(`[${context}] ${message}`, { stack });
}
