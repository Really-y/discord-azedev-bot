import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from "discord.js";
import type { ButtonInteraction } from "discord.js";
import {
  HELP_TOPICS,
  joinTopics,
  parseTopics,
  TOPIC_EMOJI,
} from "../domain/helpTopics.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import { tHelpers } from "../i18n/helpers.js";
import { tPreferences } from "../i18n/preferences.js";
import type { Lang } from "../i18n/translate.js";
import { topicLabel } from "../services/helpers.js";
import {
  disableReminders,
  getPreferences,
  updatePreferences,
} from "../services/memberData.js";
import type { Preferences } from "../services/memberData.js";
import { getChannelIds, getLang } from "../services/settings.js";
import type { ComponentHandler } from "../types/index.js";
import { infoEmbed } from "../utils/embedBuilder.js";

type ToggleKey = "dm" | "coffee" | "celebrate";

const TOGGLES: readonly {
  key: ToggleKey;
  isOn: (preferences: Preferences) => boolean;
}[] = [
  { key: "dm", isOn: (preferences) => preferences.dmOptIn },
  { key: "coffee", isOn: (preferences) => preferences.coffeeOptIn },
  { key: "celebrate", isOn: (preferences) => preferences.levelUpNotices },
];

/**
 * What each button saves. IDs name the wanted state rather than "toggle", so a
 * double click cannot flip a choice back.
 */
const CHANGES: Record<string, () => Change> = {
  "dm:on": () => ({ dmOptIn: true }),
  "dm:off": () => ({ dmOptIn: false }),
  "coffee:on": () => ({ coffeeOptIn: true, lastActive: new Date() }),
  "coffee:off": () => ({ coffeeOptIn: false }),
  "celebrate:on": () => ({ levelUpNotices: true }),
  "celebrate:off": () => ({ levelUpNotices: false }),
  "insights:off": () => ({ insightsConsentAt: null, insightsStep: null }),
};

interface PreferencesPanel {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[];
}

/** The panel for this server: a pairing that is turned off is not offered. */
export async function showPreferences(
  preferences: Preferences,
): Promise<PreferencesPanel> {
  const [lang, { coffeeRoulette }] = await Promise.all([
    getLang(),
    getChannelIds(),
  ]);
  return preferencesPanel(preferences, lang, coffeeRoulette !== "");
}

function preferencesPanel(
  preferences: Preferences,
  lang: Lang,
  hasCoffee: boolean,
): PreferencesPanel {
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
    // Whoever joined can still leave.
    if (key === "coffee" && !hasCoffee && !on) continue;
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
  const topics = parseTopics(preferences.helpTopics);
  embed.addFields({
    name: tPreferences(lang, "topics_name"),
    value: tPreferences(lang, topics.length > 0 ? "topics_on" : "topics_off", {
      topics: topics.map((topic) => topicLabel(topic, lang)).join(", "),
    }),
  });
  return { embeds: [embed], components: [row, topicMenu(topics, lang)] };
}

function topicMenu(
  chosen: readonly HelpTopic[],
  lang: Lang,
): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId("prefs:topics")
    .setPlaceholder(tPreferences(lang, "topics_placeholder"))
    .setMinValues(0)
    .setMaxValues(HELP_TOPICS.length)
    .addOptions(
      HELP_TOPICS.map((topic) => ({
        value: topic,
        label: tHelpers(lang, `topic_${topic}`),
        emoji: TOPIC_EMOJI[topic],
        default: chosen.includes(topic),
      })),
    );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

type Change = Parameters<typeof updatePreferences>[1];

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
    if (interaction.isModalSubmit()) return;
    if (interaction.isButton() && args[0] === "open") {
      const preferences = await getPreferences(interaction.user.id);
      await interaction.reply({
        ...(await showPreferences(preferences)),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (interaction.isButton() && args[0] === "dmoff") {
      await stopReminders(interaction);
      return;
    }
    const change: Change | undefined = interaction.isStringSelectMenu()
      ? // Offering help is a sign of life, also from someone who only reads.
        {
          helpTopics: joinTopics(interaction.values),
          lastActive: new Date(),
          helpMissed: 0,
        }
      : CHANGES[args.join(":")]?.();
    if (!change) return;
    // The button of an old panel outlives the feature.
    if (change.coffeeOptIn && !(await getChannelIds()).coffeeRoulette) {
      const current = await getPreferences(interaction.user.id);
      await interaction.update(await showPreferences(current));
      return;
    }
    const preferences = await updatePreferences(
      {
        discordId: interaction.user.id,
        username: interaction.user.username,
      },
      change,
    );
    await interaction.update(await showPreferences(preferences));
  },
};
