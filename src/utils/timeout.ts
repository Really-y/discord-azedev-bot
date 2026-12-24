import type { Interaction } from "discord.js";

/** Whether a moderator has silenced the member. The bot must not speak for them. */
export function isTimedOut(interaction: Interaction): boolean {
  if (!interaction.inCachedGuild()) return false;
  const until = interaction.member.communicationDisabledUntilTimestamp ?? 0;
  return until > Date.now();
}
