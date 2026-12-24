import { ActionRowBuilder, MessageFlags } from "discord.js";
import type { ButtonBuilder, ButtonInteraction } from "discord.js";
import {
  applyLevelRoles,
  celebrate,
  progressLines,
} from "../services/celebrations.js";
import { updatePreferences } from "../services/memberData.js";
import { track } from "../services/progress.js";
import type { ProgressEvent } from "../services/progress.js";
import {
  CONFIRM_DAYS,
  COFFEE_ENTRY,
  confirmMeeting,
  withPairLock,
  joinButton,
  leaveButton,
} from "../services/roulette.js";
import type { ConfirmResult } from "../services/roulette.js";
import { getChannelIds, getLang } from "../services/settings.js";
import { tCoffee } from "../i18n/coffee.js";
import type { Lang } from "../i18n/translate.js";
import type { ComponentHandler, ComponentInteraction } from "../types/index.js";
import {
  COFFEE_REWARD,
  ROULETTE_ACTIVE_WINDOW_DAYS,
} from "../utils/constants.js";
import {
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { logger } from "../utils/logger.js";
import { errorText } from "../utils/errorText.js";

/** Tells the partner, in the pair's own thread only. */
async function postInThread(
  interaction: ButtonInteraction,
  content: string,
  pingUserIds: string[] = [],
): Promise<void> {
  const { channel } = interaction;
  if (!channel?.isThread()) return;
  try {
    await channel.send({ content, allowedMentions: { users: pingUserIds } });
  } catch (error) {
    logger.warn("Coffee roulette: could not post in a thread", {
      error: errorText(error),
    });
  }
}

const alreadyPaidEmbed = (lang: Lang) =>
  successEmbed(tCoffee(lang, "already_title"), tCoffee(lang, "already_body"));

async function reward(
  interaction: ButtonInteraction,
  members: Extract<ConfirmResult, { status: "completed" }>["members"],
  lang: Lang,
): Promise<void> {
  const results = await Promise.all(
    members.map(async ({ discordId, username }) => ({
      discordId,
      events: await track({
        discordId,
        username,
        xp: COFFEE_REWARD.xp,
        points: { amount: COFFEE_REWARD.points, reason: COFFEE_ENTRY },
      }),
    })),
  );
  const own: ProgressEvent[] = [];
  for (const { discordId, events } of results) {
    if (discordId === interaction.user.id) {
      own.push(...events);
      if (interaction.guild) {
        await applyLevelRoles(interaction.guild, discordId, events);
      }
    } else if (interaction.guild && interaction.channel?.isSendable()) {
      // The partner is not looking at this reply, so theirs goes to the channel.
      await celebrate(
        interaction.guild,
        interaction.channel,
        discordId,
        events,
        lang,
      );
    }
  }
  if (!members.some(({ discordId }) => discordId === interaction.user.id)) {
    await interaction.editReply({ embeds: [alreadyPaidEmbed(lang)] });
    return;
  }
  await interaction.editReply({
    embeds: [
      successEmbed(
        tCoffee(lang, "complete_title"),
        [
          tCoffee(lang, "complete_body", COFFEE_REWARD),
          ...progressLines(own, lang),
        ].join("\n"),
      ),
    ],
  });
  const [user1, user2] = members.map((member) => `<@${member.discordId}>`);
  // Only one of them was still to be paid: the thread knows about the meeting.
  if (!user2) return;
  await postInThread(
    interaction,
    tCoffee(lang, "complete_thread", { user1, user2, ...COFFEE_REWARD }),
  );
}

async function confirm(
  interaction: ButtonInteraction,
  week: string,
): Promise<void> {
  const lang = await getLang();
  const result = await confirmMeeting(interaction.user.id, week);
  switch (result.status) {
    case "completed":
      await reward(interaction, result.members, lang);
      return;
    case "waiting": {
      const partner = `<@${result.partnerId}>`;
      await interaction.editReply({
        embeds: [
          infoEmbed(
            tCoffee(lang, "waiting_title"),
            tCoffee(
              lang,
              result.isPartnerGone ? "waiting_gone" : "waiting_body",
              { user: partner },
            ),
          ),
        ],
      });
      if (result.first && !result.isPartnerGone) {
        await postInThread(
          interaction,
          tCoffee(lang, "waiting_thread", {
            user: `<@${interaction.user.id}>`,
            partner,
          }),
          [result.partnerId],
        );
      }
      return;
    }
    case "already_complete":
      await interaction.editReply({
        embeds: [alreadyPaidEmbed(lang)],
      });
      return;
    case "not_member":
    case "expired":
      await interaction.editReply({
        embeds: [
          warningEmbed(
            tCoffee(lang, `${result.status}_title`),
            tCoffee(lang, `${result.status}_body`, { days: CONFIRM_DAYS }),
          ),
        ],
      });
  }
}

/**
 * Leaving always leaves and joining always joins, so a double click cannot undo
 * the choice. Each reply carries the button that reverses it.
 */
async function setParticipation(
  interaction: ButtonInteraction,
  joining: boolean,
): Promise<void> {
  const { id: discordId, username } = interaction.user;
  const lang = await getLang();
  // The button of an old message outlives the feature.
  if (joining && !(await getChannelIds()).coffeeRoulette) {
    await interaction.reply({
      embeds: [
        infoEmbed(tCoffee(lang, "off_title"), tCoffee(lang, "off_body")),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const { trackingOptOut } = await updatePreferences(
    { discordId, username },
    // Joining is a sign of life, also from someone who only reads.
    joining
      ? { coffeeOptIn: true, lastActive: new Date() }
      : { coffeeOptIn: false },
  );
  if (joining && trackingOptOut) {
    await interaction.reply({
      embeds: [
        warningEmbed(
          tCoffee(lang, "untracked_title"),
          tCoffee(lang, "untracked_body"),
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const state = joining ? "joined" : "left";
  await interaction.reply({
    embeds: [
      infoEmbed(
        tCoffee(lang, `${state}_title`),
        tCoffee(lang, `${state}_body`, { days: ROULETTE_ACTIVE_WINDOW_DAYS }),
      ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        joining ? leaveButton(lang) : joinButton(lang),
      ),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export const coffeeComponents: ComponentHandler = {
  prefix: "coffee",
  async execute(interaction: ComponentInteraction, args: string[]) {
    if (!interaction.isButton()) return;
    const [action, week = ""] = args;
    if (action === "done") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await withPairLock(week, () => confirm(interaction, week));
    }
    if (action === "leave") await setParticipation(interaction, false);
    if (action === "join") await setParticipation(interaction, true);
  },
};
