import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { renderShop } from "../components/shop.js";
import { tAdmin } from "../i18n/admin.js";
import { tShop } from "../i18n/shop.js";
import type { Lang } from "../i18n/translate.js";
import { isBotAdmin, mayOffer } from "../services/permissions.js";
import { getLang } from "../services/settings.js";
import {
  addShopRole,
  listShop,
  MAX_SHOP_ROLES,
  removeShopRole,
} from "../services/shop.js";
import type { AddItemProblem } from "../services/shop.js";
import type { SlashCommand } from "../types/index.js";
import {
  errorEmbed,
  successEmbed,
  warningEmbed,
} from "../utils/embedBuilder.js";
import { foldCase, plainText } from "../utils/text.js";

const MAX_NAME_LENGTH = 50;
const MAX_PRICE = 1_000_000;

function addProblemText(
  problem: AddItemProblem | "private",
  lang: Lang,
): string {
  switch (problem) {
    case "name":
      return tShop(lang, "add_name");
    case "full":
      return tShop(lang, "add_full", { max: MAX_SHOP_ROLES });
    case "duplicate":
      return tShop(lang, "add_duplicate");
    default:
      return tAdmin(lang, `role_problem_${problem}`);
  }
}

async function addItem(
  interaction: ChatInputCommandInteraction<"cached">,
  lang: Lang,
): Promise<EmbedBuilder> {
  const name = interaction.options.getString("name", true).trim();
  const price = interaction.options.getInteger("price", true);
  const role = interaction.options.getRole("role", true);
  const problem = mayOffer(interaction, role)
    ? await addShopRole({
        guild: interaction.guild,
        name,
        price,
        roleId: role.id,
      })
    : "private";
  return problem
    ? warningEmbed(
        tShop(lang, "not_added_title"),
        addProblemText(problem, lang),
      )
    : successEmbed(
        tShop(lang, "added_title"),
        tShop(lang, "added_body", {
          name: plainText(name),
          price,
          role: `<@&${role.id}>`,
        }),
      );
}

async function removeItem(
  interaction: ChatInputCommandInteraction<"cached">,
  lang: Lang,
): Promise<EmbedBuilder> {
  const id = interaction.options.getString("item", true);
  const result = await removeShopRole(id);
  return "problem" in result
    ? warningEmbed(
        tShop(lang, "not_removed_title"),
        tShop(lang, `refused_${result.problem}`),
      )
    : successEmbed(
        tShop(lang, "removed_title"),
        tShop(lang, "removed_body", { name: plainText(result.removed) }),
      );
}

export const shopCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("shop")
    .setDescription("AzC xallarını xərclə / Spend your AzC points")
    .addSubcommand((sub) =>
      sub
        .setName("view")
        .setDescription("Mağazaya bax və alış et / Browse and buy"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Mağazaya rol əlavə et / Sell a role (admin)")
        .addStringOption((opt) =>
          opt
            .setName("name")
            .setDescription("Məhsulun adı / Item name")
            .setMaxLength(MAX_NAME_LENGTH)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("price")
            .setDescription("Qiymət, AzC / Price in AzC")
            .setMinValue(1)
            .setMaxValue(MAX_PRICE)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Alıcının alacağı rol / Role the buyer gets")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Məhsulu satışdan çıxar / Stop selling an item (admin)")
        .addStringOption((opt) =>
          opt
            .setName("item")
            .setDescription("Məhsul / Item")
            .setAutocomplete(true)
            .setRequired(true),
        ),
    ) as SlashCommandBuilder,

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    const lang = await getLang();
    const subcommand = interaction.options.getSubcommand();
    if (subcommand === "view") {
      await interaction.reply({
        ...(await renderShop(interaction.guild, interaction.member, lang)),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = !(await isBotAdmin(interaction))
      ? errorEmbed(tAdmin(lang, "denied_title"), tAdmin(lang, "denied_body"))
      : subcommand === "add"
        ? await addItem(interaction, lang)
        : await removeItem(interaction, lang);
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },

  async autocomplete(interaction) {
    const typed = foldCase(interaction.options.getFocused());
    const matching = (await listShop()).filter((entry) =>
      foldCase(entry.name).includes(typed),
    );
    await interaction.respond(
      matching.map(({ name, price, key }) => ({
        name: `${name} · ${price} AzC`,
        value: key,
      })),
    );
  },
};
