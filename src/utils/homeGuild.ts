/**
 * The bot serves one community: settings, points and statistics are not split
 * by server. When DISCORD_GUILD_ID is set, other servers it was added to are
 * ignored so their members do not mix into this one's numbers.
 */
export function isHomeGuild(guildId: string): boolean {
  const home = process.env.DISCORD_GUILD_ID;
  return !home || guildId === home;
}

/**
 * Whether being absent from `guildId` means being gone. Not when several
 * servers share the numbers: the member may still be in another one.
 */
export function tracksMembership(guildId: string, guildCount: number): boolean {
  return process.env.DISCORD_GUILD_ID
    ? guildId === process.env.DISCORD_GUILD_ID
    : guildCount === 1;
}
