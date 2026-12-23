import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { ButtonInteraction, Guild, GuildMember } from "discord.js";
import { FREEZE_EVERY_DAYS, MAX_FREEZES } from "../domain/streak.js";
import { tShop } from "../i18n/shop.js";
import type { Lang } from "../i18n/translate.js";
import { getLang } from "../services/settings.js";
import {
  findEntry,
  getShopMember,
  listShop,
  purchase,
  purchaseBlocker,
} from "../services/shop.js";
import type {
  Blocker,
  PurchaseStatus,
  ShopEntry,
  ShopMember,
} from "../services/shop.js";
import type { ComponentHandler } from "../types/index.js";
import {
  brandEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";

const BUTTONS_PER_ROW = 5;

function entryName(entry: ShopEntry, lang: Lang): string {
  return entry.kind === "freeze" ? tShop(lang, "freeze_name") : entry.name;
}

function backRow(lang: Lang, ...before: ButtonBuilder[]) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...before,
    new ButtonBuilder()
      .setCustomId("shop:view")
      .setLabel(tShop(lang, "back"))
      .setStyle(ButtonStyle.Secondary),
  );
}

function entryText(
  entry: ShopEntry,
  user: ShopMember,
  blocker: Blocker | null,
  lang: Lang,
): string {
  const lines = [
    tShop(lang, "line", {
      name: entry.kind === "freeze" ? tShop(lang, "freeze") : entry.name,
      price: entry.price,
    }),
    entry.kind === "freeze"
      ? tShop(lang, "freeze_body", {
          freezes: user.streakFreezes,
          max: MAX_FREEZES,
          days: FREEZE_EVERY_DAYS,
        })
      : tShop(lang, "role_body", { role: `<@&${entry.roleId}>` }),
  ];
  if (blocker && blocker !== "opted_out") {
    const missing = entry.price - user.azcPoints;
    lines.push(`*${tShop(lang, `blocked_${blocker}`, { missing })}*`);
  }
  return lines.join("\n");
}

function buttonRows(buttons: ButtonBuilder[]) {
  const [freeze, ...roles] = buttons;
  const groups = [[freeze]];
  for (let i = 0; i < roles.length; i += BUTTONS_PER_ROW) {
    groups.push(roles.slice(i, i + BUTTONS_PER_ROW));
  }
  return groups.map((group) =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(group),
  );
}

export async function renderShop(
  guild: Guild,
  member: GuildMember,
  lang: Lang,
) {
  const [entries, user] = await Promise.all([
    listShop(),
    getShopMember(member.id),
  ]);
  if (user.trackingOptOut) return refusal("opted_out", 0, lang);

  const offers = entries.map((entry) => ({
    entry,
    blocker: purchaseBlocker(guild, member, user, entry),
  }));
  const embed = brandEmbed(
    tShop(lang, "title"),
    [
      tShop(lang, "balance", { balance: user.azcPoints }),
      ...offers.map(({ entry, blocker }) =>
        entryText(entry, user, blocker, lang),
      ),
    ].join("\n\n"),
  );
  const buttons = offers.map(({ entry, blocker }) =>
    new ButtonBuilder()
      .setCustomId(`shop:buy:${entry.key}`)
      .setLabel(
        tShop(lang, "buy", {
          name: entryName(entry, lang),
          price: entry.price,
        }),
      )
      .setStyle(ButtonStyle.Primary)
      .setDisabled(blocker !== null),
  );
  return { embeds: [embed], components: buttonRows(buttons) };
}

function refusal(
  status: Exclude<PurchaseStatus, "ok" | "duplicate">,
  missing: number,
  lang: Lang,
) {
  return {
    embeds: [
      warningEmbed(
        tShop(lang, "refused_title"),
        tShop(lang, `refused_${status}`, { missing }),
      ),
    ],
    components: status === "opted_out" ? [] : [backRow(lang)],
  };
}

/** Second step: what it costs and what is left, before anything is charged. */
async function showConfirmation(
  interaction: ButtonInteraction<"cached">,
  key: string,
  lang: Lang,
): Promise<void> {
  const { guild, member } = interaction;
  const [entry, user] = await Promise.all([
    findEntry(key),
    getShopMember(member.id),
  ]);
  const blocker = entry
    ? purchaseBlocker(guild, member, user, entry)
    : "not_found";
  if (!entry || blocker) {
    const missing = (entry?.price ?? 0) - user.azcPoints;
    await interaction.update(refusal(blocker ?? "not_found", missing, lang));
    return;
  }

  const confirm = new ButtonBuilder()
    .setCustomId(`shop:confirm:${entry.key}:${interaction.id}`)
    .setLabel(tShop(lang, "confirm"))
    .setStyle(ButtonStyle.Success);
  await interaction.update({
    embeds: [
      infoEmbed(
        tShop(lang, "confirm_title"),
        tShop(lang, "confirm_body", {
          name: entryName(entry, lang),
          price: entry.price,
          balance: user.azcPoints,
          after: user.azcPoints - entry.price,
        }),
      ),
    ],
    components: [backRow(lang, confirm)],
  });
}

async function completePurchase(
  interaction: ButtonInteraction<"cached">,
  key: string,
  confirmationId: string,
  lang: Lang,
): Promise<void> {
  // Granting a role is a Discord request that can outlast the reply window.
  await interaction.deferUpdate();
  const { guild, member } = interaction;
  const { status, balance } = await purchase({
    guild,
    member,
    key,
    confirmationId,
  });
  // The first press already shows its result in this message.
  if (status === "duplicate") return;

  const entry = await findEntry(key);
  if (status !== "ok") {
    const missing = (entry?.price ?? 0) - balance;
    await interaction.editReply(refusal(status, missing, lang));
    return;
  }
  await interaction.editReply({
    embeds: [
      successEmbed(
        tShop(lang, "bought_title"),
        tShop(lang, "bought_body", {
          name: entry ? entryName(entry, lang) : "",
          balance,
        }),
      ),
    ],
    components: [backRow(lang)],
  });
}

export const shopComponents: ComponentHandler = {
  prefix: "shop",
  // Every shop message is ephemeral, so the presser is always its owner.
  async execute(interaction, [action, key, confirmationId]) {
    if (!interaction.isButton() || !interaction.inCachedGuild()) return;
    const lang = await getLang();
    if (action === "buy") {
      await showConfirmation(interaction, key, lang);
    } else if (action === "confirm") {
      await completePurchase(interaction, key, confirmationId, lang);
    } else {
      await interaction.update(
        await renderShop(interaction.guild, interaction.member, lang),
      );
    }
  },
};
