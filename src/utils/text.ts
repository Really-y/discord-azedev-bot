import { escapeMarkdown } from "discord.js";

/**
 * Stops `[text](address)` from turning into a link that hides where it leads.
 * An invisible character between the brackets is enough, and it keeps code
 * readable. discord.js only escapes the first such link on each line.
 */
export function exposeLinks(text: string): string {
  return text.replace(/\](?=\()/g, "]\u200b");
}

/** Member text for places where any formatting would be misleading. */
export function plainText(text: string): string {
  return exposeLinks(escapeMarkdown(text));
}

export function messageUrl(
  guildId: string,
  channelId: string,
  messageId: string,
): string {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

/** For comparing names as people type them: "İcma" and "icma" are the same. */
export function foldCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u0307/g, "")
    .replace(/ı/g, "i");
}
