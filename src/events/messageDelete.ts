import { Events } from "discord.js";
import type { Collection, Message, PartialMessage } from "discord.js";
import { forgetMessages } from "../services/openQuestions.js";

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
