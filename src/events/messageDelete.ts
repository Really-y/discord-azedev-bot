import { Events } from "discord.js";
import type { Collection, Message, PartialMessage } from "discord.js";
import { forgetCalls } from "../services/memberPosts.js";
import { forgetFirstMessages } from "../services/newcomers.js";
import { forgetWaiting } from "../services/waitingMessages.js";

async function forgetMessages(messageIds: string[]): Promise<void> {
  await forgetWaiting(messageIds);
  await forgetCalls({ callFor: { in: messageIds } });
  await forgetFirstMessages(messageIds);
}

export const messageDeleteEvent = {
  name: Events.MessageDelete,
  execute: (message: Message | PartialMessage): Promise<void> =>
    forgetMessages([message.id]),
};

export const messageBulkDeleteEvent = {
  name: Events.MessageBulkDelete,
  execute: (
    messages: Collection<string, Message | PartialMessage>,
  ): Promise<void> => forgetMessages([...messages.keys()]),
};
