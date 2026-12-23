import { Events } from "discord.js";
import type { GuildMember, PartialGuildMember } from "discord.js";
import { recordLeave } from "../services/newcomers.js";

export const guildMemberRemoveEvent = {
  name: Events.GuildMemberRemove,
  async execute(member: GuildMember | PartialGuildMember): Promise<void> {
    await recordLeave(member.id);
  },
};
