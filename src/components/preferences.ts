import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import type { ButtonInteraction } from "discord.js";
import { tPreferences } from "../i18n/preferences.js";
import type { Lang } from "../i18n/translate.js";
import { disableReminders, updatePreferences } from "../services/memberData.js";
import type { Preferences } from "../services/memberData.js";
import { getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import { infoEmbed } from "../utils/embedBuilder.js";

type ToggleKey = "dm" | "coffee" | "celebrate";

const TOGGLES: readonly {
  key: ToggleKey;
  isOn: (preferences: Preferences) => boolean;
}[] = [
  { key: "dm", isOn: (preferences) => preferences.dmOptIn },
  { key: "coffee", isOn: (preferences) => !preferences.coffeeOptOut },
  { key: "celebrate", isOn: (preferences) => preferences.levelUpNotices },
];

/**
 * What each button saves. IDs name the wanted state rather than "toggle", so a
 * double click cannot flip a choice back.
 */
const CHANGES: Record<string, Parameters<typeof updatePreferences>[1]> = {
  "dm:on": { dmOptIn: true },
  "dm:off": { dmOptIn: false },
  "coffee:on": { coffeeOptOut: false },
  "coffee:off": { coffeeOptOut: true },
  "celebrate:on": { levelUpNotices: true },
  "celebrate:off": { levelUpNotices: false },
  "insights:off": { insightsConsentAt: null },
};

export function preferencesPanel(
  preferences: Preferences,
  lang: Lang,
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  if (preferences.trackingOptOut) {
    const embed = infoEmbed(
      tPreferences(lang, "title"),
      tPreferences(lang, "opted_out"),
    );
    return { embeds: [embed], components: [] };
  }

  const embed = infoEmbed(
    tPreferences(lang, "title"),
    tPreferences(lang, "intro"),
  );
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const { key, isOn } of TOGGLES) {
    const on = isOn(preferences);
    embed.addFields({
      name: tPreferences(lang, `${key}_name`),
      value: tPreferences(lang, on ? `${key}_on` : `${key}_off`),
    });
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`prefs:${key}:${on ? "off" : "on"}`)
        .setLabel(tPreferences(lang, on ? `${key}_disable` : `${key}_enable`))
        .setStyle(on ? ButtonStyle.Secondary : ButtonStyle.Success),
    );
  }
  if (preferences.insightsConsentAt) {
    embed.addFields({
      name: tPreferences(lang, "insights_name"),
      value: tPreferences(lang, "insights_on"),
    });
    row.addComponents(
      new ButtonBuilder()
        .setCustomId("prefs:insights:off")
        .setLabel(tPreferences(lang, "insights_withdraw"))
        .setStyle(ButtonStyle.Danger),
    );
  }
  return { embeds: [embed], components: [row] };
}

/** Pressed inside a direct message, where there is no guild. */
async function stopReminders(interaction: ButtonInteraction): Promise<void> {
  await disableReminders(interaction.user.id);
  await interaction.update({
    content: tPreferences(await getLang(), "dm_stopped"),
    components: [],
  });
}

export const preferencesComponents: ComponentHandler = {
  prefix: "prefs",
  async execute(interaction, args): Promise<void> {
    if (!interaction.isButton()) return;
    if (args[0] === "dmoff") {
      await stopReminders(interaction);
      return;
    }
    const change = CHANGES[args.join(":")];
    if (!change) return;
    const preferences = await updatePreferences(
      {
        discordId: interaction.user.id,
        username: interaction.user.username,
      },
      change,
    );
    await interaction.update(preferencesPanel(preferences, await getLang()));
  },
};
