import { Events } from "discord.js";
import type { GuildMember, PartialGuildMember } from "discord.js";
import { recordLeave } from "../services/newcomers.js";
import { tracksMembership } from "../utils/homeGuild.js";

export const guildMemberRemoveEvent = {
  name: Events.GuildMemberRemove,
  async execute(member: GuildMember | PartialGuildMember): Promise<void> {
    const { guild, client } = member;
    if (!tracksMembership(guild.id, client.guilds.cache.size)) return;
    await recordLeave(member.id);
  },
};
