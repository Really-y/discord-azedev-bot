import type {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  Message,
  ButtonInteraction,
  StringSelectMenuInteraction,
  ModalSubmitInteraction,
} from "discord.js";

export interface BotEvent {
  name: string;
  once?: boolean;
  execute: (...args: unknown[]) => void | Promise<void>;
}

export interface SlashCommand {
  data: SlashCommandBuilder;
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}

export interface PrefixCommand {
  name: string;
  aliases?: string[];
  description: string;
  execute(message: Message, args: string[]): Promise<void>;
}

export type ComponentInteraction =
  | ButtonInteraction
  | StringSelectMenuInteraction
  | ModalSubmitInteraction;

export interface ComponentHandler {
  prefix: string;
  /** `args` are the custom ID parts after the prefix. */
  execute(interaction: ComponentInteraction, args: string[]): Promise<void>;
}
