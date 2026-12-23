import { PermissionFlagsBits } from "discord.js";
import type { BaseInteraction, Role } from "discord.js";
import { getAdminUserIds } from "./settings.js";
import { isPlainRole } from "./setup.js";

/** Bot admins from .env or /ayar, plus anyone with Administrator. */
export async function isBotAdmin(
  interaction: BaseInteraction,
): Promise<boolean> {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return true;
  }
  return (await getAdminUserIds()).includes(interaction.user.id);
}

/**
 * Whether this admin may let the bot hand out `role`. One that does more than
 * carry a name needs someone who could give it in Discord themselves; otherwise
 * a bot admin could open staff channels to themselves or mute others.
 */
export function mayOffer(
  interaction: BaseInteraction<"cached">,
  role: Role,
): boolean {
  return (
    interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles) ||
    isPlainRole(interaction.guild, role)
  );
}
