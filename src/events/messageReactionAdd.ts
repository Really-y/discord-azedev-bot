import { Events } from "discord.js";
import type {
  MessageReaction,
  PartialMessageReaction,
  PartialUser,
  User,
} from "discord.js";
import { applyLevelRoles } from "../services/celebrations.js";
import { processReaction } from "../services/messageActivity.js";

export const messageReactionAddEvent = {
  name: Events.MessageReactionAdd,
  async execute(
    reaction: MessageReaction | PartialMessageReaction,
    reactor: User | PartialUser,
  ): Promise<void> {
    const guild = reaction.message.guild;
    if (!guild) return;
    const user = reactor.partial ? await reactor.fetch() : reactor;
    if (user.bot) return;

    const message = reaction.message.partial
      ? await reaction.message.fetch().catch(() => null)
      : reaction.message;
    const events = await processReaction({
      discordId: user.id,
      username: user.username,
      messageId: reaction.message.id,
      authorId: message?.author.id ?? null,
    });
    await applyLevelRoles(guild, user.id, events);
  },
};
