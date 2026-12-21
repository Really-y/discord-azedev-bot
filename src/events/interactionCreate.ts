import { Events } from "discord.js";
import type {
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  ButtonInteraction,
  Interaction,
  GuildMember,
} from "discord.js";
import { getSlashCommand } from "../commands";
import { errorEmbed, successEmbed, infoEmbed, warningEmbed } from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { logger } from "../utils/logger";
import { USER_FACING_ERRORS, COFFEE_ROULETTE_POINTS } from "../utils/constants";
import { getPingRoleId } from "../services/settings";
import { PING_TOGGLE_BUTTON_ID } from "../services/dailyQuestion";
import {
  ROULETTE_CONFIRM_BUTTON_ID,
  ROULETTE_OPTOUT_BUTTON_ID,
  confirmMeeting,
} from "../services/roulette";
import { REMINDER_OPTOUT_BUTTON_ID, setPreferences } from "../services/preferences";
import { syncRolesForUsers } from "../services/gamification";

export const interactionCreateEvent = {
  name: Events.InteractionCreate,
  async execute(interaction: Interaction): Promise<void> {
    if (interaction.isChatInputCommand()) {
      await handleSlashCommand(interaction);
    } else if (interaction.isAutocomplete()) {
      await handleAutocomplete(interaction);
    } else if (interaction.isButton()) {
      try {
        await handleButton(interaction);
      } catch (error) {
        await replyWithError(interaction, `button:${interaction.customId}`, error);
      }
    }
  },
};

async function handleSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const command = getSlashCommand(interaction.commandName);
  if (!command) {
    logger.warn(`Unknown slash command: ${interaction.commandName}`);
    await interaction
      .reply({ embeds: [errorEmbed("Naməlum əmr", USER_FACING_ERRORS.generic)], ephemeral: true })
      .catch(() => {});
    return;
  }
  try {
    await command.execute(interaction);
  } catch (error) {
    await replyWithError(interaction, `command:${interaction.commandName}`, error);
  }
}

async function handleAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const command = getSlashCommand(interaction.commandName);
  if (command?.autocomplete) {
    await command.autocomplete(interaction).catch(() => {});
  }
}

async function handleButton(interaction: ButtonInteraction): Promise<void> {
  switch (interaction.customId) {
    case PING_TOGGLE_BUTTON_ID:
      return handlePingToggle(interaction);
    case ROULETTE_CONFIRM_BUTTON_ID:
      return handleRouletteConfirm(interaction);
    case ROULETTE_OPTOUT_BUTTON_ID:
      return handleRouletteOptOut(interaction);
    case REMINDER_OPTOUT_BUTTON_ID:
      return handleReminderOptOut(interaction);
    default:
      // Paginator buttons etc. are handled by their own collectors.
      logger.debug(`Button clicked: ${interaction.customId}`, { user: interaction.user.id });
  }
}

async function handlePingToggle(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) {
    await interaction.reply({
      embeds: [warningEmbed("Yalnız serverdə", USER_FACING_ERRORS.serverOnly)],
      ephemeral: true,
    });
    return;
  }

  const pingRoleId = await getPingRoleId();
  if (!pingRoleId) {
    await interaction.reply({
      embeds: [infoEmbed("Ping rolu qurulmayıb", "Admin hələ gündəlik ping rolunu təyin etməyib.")],
      ephemeral: true,
    });
    return;
  }

  const member = interaction.member as GuildMember;
  const hasRole = member.roles.cache.has(pingRoleId);
  if (hasRole) {
    await member.roles.remove(pingRoleId);
    await interaction.reply({
      embeds: [
        successEmbed(
          "Bildiriş bağlandı 🔕",
          "Artıq günün sualı üçün ping almayacaqsan. Sual yenə də kanalda olacaq. Geri açmaq üçün eyni düyməni sıx.",
        ),
      ],
      ephemeral: true,
    });
  } else {
    await member.roles.add(pingRoleId);
    await interaction.reply({
      embeds: [
        successEmbed(
          "Bildiriş açıldı 🔔",
          "Hər gün yeni sual paylaşılanda ping alacaqsan. Bağlamaq üçün eyni düyməni sıx.",
        ),
      ],
      ephemeral: true,
    });
  }
}

async function handleRouletteConfirm(interaction: ButtonInteraction): Promise<void> {
  const result = await confirmMeeting(interaction.user.id);

  if (result.status === "none") {
    await interaction.reply({
      embeds: [
        infoEmbed(
          "Bu həftə cütün yoxdur",
          "Bu düymə həmin həftə cütləşənlər üçündür. Növbəti cümə cütləşmədə olmaq üçün serverdə aktiv ol.",
        ),
      ],
      ephemeral: true,
    });
    return;
  }

  const partners = result.partnerIds.map((id) => `<@${id}>`).join(", ");
  if (result.status === "already") {
    await interaction.reply({
      embeds: [infoEmbed("Artıq qeyd olunub", `${partners} ilə görüşünüz artıq qeydə alınıb. ☕`)],
      ephemeral: true,
    });
    return;
  }

  // Coffee XP can cross a level threshold — give any newly earned roles.
  if (interaction.guild) await syncRolesForUsers(interaction.guild, result.rewarded);

  await interaction.reply({
    embeds: [
      successEmbed(
        "Görüş qeydə alındı ☕",
        `${partners} ilə görüşünüz qeyd olundu. Hər biriniz **+${COFFEE_ROULETTE_POINTS} AzC** aldınız. Təşəkkürlər ki, icmanı daha yaxın edirsiniz.`,
      ),
    ],
    ephemeral: true,
  });
}

async function handleRouletteOptOut(interaction: ButtonInteraction): Promise<void> {
  await setPreferences(interaction.user.id, interaction.user.username, { rouletteOptOut: true });
  await interaction.reply({
    embeds: [
      successEmbed(
        "Coffee Roulette-dən çıxdın",
        "Növbəti həftələrdə cütləşdirilməyəcəksən. Fikrini dəyişsən: `/preferences coffee_roulette:True`.",
      ),
    ],
    ephemeral: true,
  });
}

async function handleReminderOptOut(interaction: ButtonInteraction): Promise<void> {
  await setPreferences(interaction.user.id, interaction.user.username, { remindersOptOut: true });
  // Works in DMs, where ephemeral isn't available — update the original message instead.
  await interaction.update({
    components: [],
    embeds: [
      successEmbed(
        "Anlaşıldı",
        "Artıq xatırlatma göndərməyəcəyəm. Geri açmaq istəsən, serverdə `/preferences reminders:True` yaz.",
      ),
    ],
  });
}
