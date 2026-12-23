import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { tHelp } from "../i18n/help.js";
import { isBotAdmin } from "../services/permissions.js";
import { getChannelIds, getLang } from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";
import { brandEmbed } from "../utils/embedBuilder.js";

const SECTIONS = ["start", "join", "progress", "privacy"] as const;

export const helpCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("Bot nə edə bilir? / What can the bot do?"),
  async execute(interaction) {
    const [lang, isAdmin] = await Promise.all([
      getLang(),
      isBotAdmin(interaction),
    ]);
    // Lines about features this server does not use are left out.
    const { coffeeRoulette, community, dailyQuestion } = await getChannelIds();
    const off = [
      ...(coffeeRoulette ? [] : ["☕"]),
      ...(community ? [] : ["`/goal`"]),
      ...(dailyQuestion ? [] : ["`/daily"]),
    ];
    const linesOf = (section: (typeof SECTIONS)[number] | "admin") =>
      tHelp(lang, `${section}_value`)
        .split("\n")
        .filter((line) => !off.some((start) => line.startsWith(start)))
        .join("\n");
    const sections = isAdmin ? ([...SECTIONS, "admin"] as const) : SECTIONS;
    await interaction.reply({
      embeds: [
        brandEmbed(tHelp(lang, "title"), tHelp(lang, "intro")).addFields(
          sections.map((section) => ({
            name: tHelp(lang, section),
            value: linesOf(section),
          })),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
