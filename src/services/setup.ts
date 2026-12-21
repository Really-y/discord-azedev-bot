import { ChannelType, PermissionFlagsBits } from "discord.js";
import type { Guild } from "discord.js";
import { getChannelIds, getRoleIds, setSetting, SETTING_KEYS, type SettingKey } from "./settings";
import { ROLE_DEFAULT_NAMES } from "../utils/constants";
import { logger } from "../utils/logger";

const CHANNELS: { name: string; topic: string; key: SettingKey; label: string; current: "dailyQuestion" | "coffeeRoulette" | "leaderboard" }[] = [
  {
    name: "günün-sualı",
    topic: "Hər gün bir müzakirə sualı. Cavab yaz, təcrübəni paylaş.",
    key: SETTING_KEYS.dailyQuestionChannelId,
    label: "Günün sualı",
    current: "dailyQuestion",
  },
  {
    name: "coffee-roulette",
    topic: "Hər cümə təsadüfi cütlər — yeni insanlarla tanış ol.",
    key: SETTING_KEYS.coffeeRouletteChannelId,
    label: "Coffee Roulette",
    current: "coffeeRoulette",
  },
  {
    name: "liderlər",
    topic: "Hər bazar ertəsi həftənin ən çox kömək edənləri.",
    key: SETTING_KEYS.leaderboardChannelId,
    label: "Liderlər",
    current: "leaderboard",
  },
];

const ROLES: { name: string; color: number; key: SettingKey; current: "activ" | "veteran" | "elit" }[] = [
  { name: ROLE_DEFAULT_NAMES.activ, color: 0x57f287, key: SETTING_KEYS.activMemberRoleId, current: "activ" },
  { name: ROLE_DEFAULT_NAMES.veteran, color: 0x5865f2, key: SETTING_KEYS.veteranRoleId, current: "veteran" },
  { name: ROLE_DEFAULT_NAMES.elit, color: 0xeb459e, key: SETTING_KEYS.elitRoleId, current: "elit" },
];

/**
 * Creates only what is missing. Re-running is safe: it never duplicates
 * channels or roles, and it reuses an existing channel/role with the same name.
 * Returns human-readable result lines (Azerbaijani).
 */
export async function setupGuild(guild: Guild): Promise<string[]> {
  const me = guild.members.me;
  const results: string[] = [];
  const channelIds = await getChannelIds();
  const roleIds = await getRoleIds();

  const canChannels = me?.permissions.has(PermissionFlagsBits.ManageChannels) ?? false;
  const canRoles = me?.permissions.has(PermissionFlagsBits.ManageRoles) ?? false;

  await guild.channels.fetch().catch(() => null);
  for (const ch of CHANNELS) {
    const currentId = channelIds[ch.current];
    if (currentId && guild.channels.cache.has(currentId)) {
      results.push(`✔️ **${ch.label}** kanalı artıq var: <#${currentId}>`);
      continue;
    }
    const byName = guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildText && c.name === ch.name,
    );
    if (byName) {
      await setSetting(ch.key, byName.id);
      results.push(`🔗 **${ch.label}** üçün mövcud kanal istifadə olundu: ${byName}`);
      continue;
    }
    if (!canChannels) {
      results.push(`⚠️ **${ch.label}** kanalı yaradılmadı — botun **Manage Channels** icazəsi yoxdur.`);
      continue;
    }
    try {
      const created = await guild.channels.create({
        name: ch.name,
        type: ChannelType.GuildText,
        topic: ch.topic,
        reason: "Azedev OS quraşdırma",
      });
      await setSetting(ch.key, created.id);
      results.push(`✅ **${ch.label}** kanalı yaradıldı: ${created}`);
      logger.info(`Setup: created channel #${ch.name} (${created.id}) in ${guild.id}`);
    } catch (error) {
      results.push(`❌ **${ch.label}** kanalı yaradıla bilmədi.`);
      logger.error(`Setup: failed to create channel ${ch.name}`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  await guild.roles.fetch().catch(() => null);
  for (const r of ROLES) {
    const currentId = roleIds[r.current];
    if (currentId && guild.roles.cache.has(currentId)) {
      results.push(`✔️ **${r.name}** rolu artıq var: <@&${currentId}>`);
      continue;
    }
    const byName = guild.roles.cache.find((role) => role.name === r.name);
    if (byName) {
      await setSetting(r.key, byName.id);
      results.push(`🔗 **${r.name}** üçün mövcud rol istifadə olundu: ${byName}`);
      continue;
    }
    if (!canRoles) {
      results.push(`⚠️ **${r.name}** rolu yaradılmadı — botun **Manage Roles** icazəsi yoxdur.`);
      continue;
    }
    try {
      const role = await guild.roles.create({
        name: r.name,
        color: r.color,
        // Level roles are rewards, not ping targets — mentionable roles invite spam.
        mentionable: false,
        reason: "Azedev OS quraşdırma",
      });
      await setSetting(r.key, role.id);
      results.push(`✅ **${r.name}** rolu yaradıldı: ${role}`);
      logger.info(`Setup: created role ${r.name} (${role.id}) in ${guild.id}`);
    } catch (error) {
      results.push(`❌ **${r.name}** rolu yaradıla bilmədi.`);
      logger.error(`Setup: failed to create role ${r.name}`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

/** Lists what is not configured yet, for startup logs. */
export async function missingConfiguration(): Promise<string[]> {
  const [c, r] = await Promise.all([getChannelIds(), getRoleIds()]);
  const missing: string[] = [];
  if (!c.dailyQuestion) missing.push("daily question channel");
  if (!c.coffeeRoulette) missing.push("coffee roulette channel");
  if (!c.leaderboard) missing.push("leaderboard channel");
  if (!r.activ || !r.veteran || !r.elit) missing.push("level roles");
  return missing;
}
