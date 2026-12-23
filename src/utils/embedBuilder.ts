import {
  type APIEmbedField,
  EmbedBuilder,
  type ColorResolvable,
} from "discord.js";

const BRAND_COLOR: ColorResolvable = 0x57f287;
const ERROR_COLOR: ColorResolvable = 0xed4245;
const WARNING_COLOR: ColorResolvable = 0xfeeb56;
const INFO_COLOR: ColorResolvable = 0x5865f2;

const FOOTER_TEXT = "Azedev OS";

function baseEmbed(color: ColorResolvable): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(color)
    .setFooter({ text: FOOTER_TEXT })
    .setTimestamp();
}

export function successEmbed(
  title: string,
  description?: string,
): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(`✅ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function errorEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(ERROR_COLOR).setTitle(`❌ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function warningEmbed(
  title: string,
  description?: string,
): EmbedBuilder {
  const embed = baseEmbed(WARNING_COLOR).setTitle(`⚠️ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function infoEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(INFO_COLOR).setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

export function brandEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

const MAX_FIELD_LENGTH = 1024;

/** One field, or as many as it takes: Discord refuses a field that is too long. */
export function listFields(
  name: string,
  items: readonly string[],
): APIEmbedField[] {
  const fields: APIEmbedField[] = [];
  for (const item of items) {
    const last = fields.at(-1);
    if (last && last.value.length + 1 + item.length <= MAX_FIELD_LENGTH) {
      last.value += `\n${item}`;
    } else {
      // The name of a field cannot be empty.
      fields.push({ name: last ? "\u200b" : name, value: item });
    }
  }
  return fields;
}
