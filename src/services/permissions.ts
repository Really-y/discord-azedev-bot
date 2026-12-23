import { PermissionFlagsBits } from "discord.js";
import type { BaseInteraction } from "discord.js";
import { getAdminUserIds } from "./settings.js";

/** Bot admins from .env or /ayar, plus anyone with Administrator. */
export async function isBotAdmin(interaction: BaseInteraction): Promise<boolean> {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return true;
  }
  return (await getAdminUserIds()).includes(interaction.user.id);
}
