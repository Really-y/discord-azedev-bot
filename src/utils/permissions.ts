import { PermissionFlagsBits } from "discord.js";
import type { ChatInputCommandInteraction, GuildMember } from "discord.js";
import { getAdminUserIds } from "../services/settings";

/**
 * A user is an admin if they are in the configured admin list
 * OR have Discord's Administrator permission in this server.
 * Every admin-only feature must use this single check so the rules stay consistent.
 */
export async function isAdmin(interaction: ChatInputCommandInteraction): Promise<boolean> {
  const ids = await getAdminUserIds();
  if (ids.includes(interaction.user.id)) return true;

  const member = interaction.member as GuildMember | null;
  if (member && "permissions" in member && typeof member.permissions !== "string") {
    return member.permissions.has(PermissionFlagsBits.Administrator);
  }
  return false;
}
