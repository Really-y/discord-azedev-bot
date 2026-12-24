import { logger } from "./logger.js";
import { errorText } from "./errorText.js";

export function handleError(context: string, error: unknown): void {
  const message = errorText(error);
  const stack = error instanceof Error ? error.stack : undefined;
  logger.error(`[${context}] ${message}`, { stack });
}
