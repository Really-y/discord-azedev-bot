import { Events } from "discord.js";
import type { GuildMember, PartialGuildMember } from "discord.js";
import { welcomeButtons } from "../components/onboarding.js";
import { tOnboarding } from "../i18n/onboarding.js";
import { restoreRole } from "../services/gamification.js";
import { recordJoin, takeWelcomeSlot } from "../services/newcomers.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { logger } from "../utils/logger.js";

export const guildMemberAddEvent = {
  name: Events.GuildMemberAdd,
  async execute(member: GuildMember): Promise<void> {
    if (member.user.bot) return;
    const firstVisit = await recordJoin({
      discordId: member.id,
      username: member.user.username,
      joinedAt: member.joinedAt ?? new Date(),
    });
    if (firstVisit) await postWelcome(member);
    // A role would let them skip the rules of the server.
    else if (!member.pending) await restoreRole(member.guild, member.id);
  },
};

/** Gives a returning member their role back once they accepted the rules. */
export const guildMemberUpdateEvent = {
  name: Events.GuildMemberUpdate,
  async execute(
    before: GuildMember | PartialGuildMember,
    member: GuildMember,
  ): Promise<void> {
    if (member.user.bot || !before.pending || member.pending) return;
    await restoreRole(member.guild, member.id);
  },
};

async function postWelcome(member: GuildMember): Promise<void> {
  const { welcome } = await getChannelIds();
  if (!welcome || !takeWelcomeSlot()) return;
  const channel = await member.guild.channels.fetch(welcome).catch(() => null);
  if (!channel?.isSendable()) {
    logger.warn("Welcome channel is missing or not writable");
    return;
  }
  const lang = await getLang();
  await channel.send({
    content: tOnboarding(lang, "welcome", { user: `<@${member.id}>` }),
    components: [welcomeButtons(lang)],
    allowedMentions: { users: [member.id] },
  });
}
