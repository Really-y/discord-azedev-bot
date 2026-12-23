import { db } from "./database.js";
import { logger } from "../utils/logger.js";
import type { Lang } from "../i18n/translate.js";

export const SETTING_KEYS = {
  dailyQuestionChannelId: "DAILY_QUESTION_CHANNEL_ID",
  coffeeRouletteChannelId: "COFFEE_ROULETTE_CHANNEL_ID",
  leaderboardChannelId: "LEADERBOARD_CHANNEL_ID",
  activMemberRoleId: "ACTIV_MEMBER_ROLE_ID",
  veteranRoleId: "VETERAN_ROLE_ID",
  elitRoleId: "ELIT_ROLE_ID",
  pingRoleId: "PING_ROLE_ID",
  adminUserIds: "ADMIN_USER_IDS",
  welcomeChannelId: "WELCOME_CHANNEL_ID",
  communityChannelId: "COMMUNITY_CHANNEL_ID",
  adminReportChannelId: "ADMIN_REPORT_CHANNEL_ID",
  greeterRoleId: "GREETER_ROLE_ID",
  dailyQuestionHour: "DAILY_QUESTION_HOUR",
  // Not LANGUAGE, which Linux systems set themselves.
  language: "BOT_LANGUAGE",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/**
 * Stored when an admin turns a channel or role off. Unlike an empty value it is not
 * replaced by .env, and setup does not recreate it.
 */
export const TURNED_OFF = "off";

const cache = new Map<SettingKey, string>();

export async function getSetting(key: SettingKey): Promise<string> {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  try {
    const row = await db.setting.findUnique({ where: { key } });
    const value = row?.value || process.env[key] || "";
    cache.set(key, value);
    return value;
  } catch (error) {
    // Not cached, so the next read retries the database.
    logger.warn(`Could not read setting ${key}, using environment value`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return process.env[key] ?? "";
  }
}

export async function setSetting(
  key: SettingKey,
  value: string,
): Promise<void> {
  await db.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  cache.delete(key);
  logger.info(`Setting updated: ${key}`, { value });
}

/** Test helper: settings are otherwise only written through setSetting. */
export function clearSettingsCache(): void {
  cache.clear();
}

export async function getLang(): Promise<Lang> {
  const value = await getSetting(SETTING_KEYS.language);
  return value === "en" ? "en" : "az";
}

/** Local hours in which an admin may have the daily question posted. */
export const DAILY_HOURS = { min: 8, max: 20, default: 10 } as const;

export async function getDailyHour(): Promise<number> {
  const hour = Number(await getSetting(SETTING_KEYS.dailyQuestionHour));
  const valid =
    Number.isInteger(hour) &&
    hour >= DAILY_HOURS.min &&
    hour <= DAILY_HOURS.max;
  return valid ? hour : DAILY_HOURS.default;
}

export async function getAllSettings(): Promise<Record<SettingKey, string>> {
  const rows = await db.setting.findMany();
  const dbMap = new Map(rows.map((r) => [r.key, r.value] as const));

  const result = {} as Record<SettingKey, string>;
  for (const key of Object.values(SETTING_KEYS)) {
    result[key] = dbMap.get(key) || process.env[key] || "";
  }
  return result;
}

const active = (id: string) => (id === TURNED_OFF ? "" : id);

export async function getChannelIds(): Promise<{
  dailyQuestion: string;
  coffeeRoulette: string;
  leaderboard: string;
  welcome: string;
  community: string;
  adminReport: string;
}> {
  const [
    dailyQuestion,
    coffeeRoulette,
    leaderboard,
    welcome,
    community,
    adminReport,
  ] = await Promise.all([
    getSetting(SETTING_KEYS.dailyQuestionChannelId),
    getSetting(SETTING_KEYS.coffeeRouletteChannelId),
    getSetting(SETTING_KEYS.leaderboardChannelId),
    getSetting(SETTING_KEYS.welcomeChannelId),
    getSetting(SETTING_KEYS.communityChannelId),
    getSetting(SETTING_KEYS.adminReportChannelId),
  ]);
  return {
    dailyQuestion: active(dailyQuestion),
    coffeeRoulette: active(coffeeRoulette),
    leaderboard: active(leaderboard),
    welcome: active(welcome),
    community: active(community),
    adminReport: active(adminReport),
  };
}

export async function getRoleIds(): Promise<{
  activ: string;
  veteran: string;
  elit: string;
}> {
  const [activ, veteran, elit] = await Promise.all([
    getSetting(SETTING_KEYS.activMemberRoleId),
    getSetting(SETTING_KEYS.veteranRoleId),
    getSetting(SETTING_KEYS.elitRoleId),
  ]);
  return {
    activ: active(activ),
    veteran: active(veteran),
    elit: active(elit),
  };
}

export async function getPingRoleId(): Promise<string> {
  return active(await getSetting(SETTING_KEYS.pingRoleId));
}

export async function getGreeterRoleId(): Promise<string> {
  return active(await getSetting(SETTING_KEYS.greeterRoleId));
}

function parseIds(list: string | undefined): string[] {
  return (list ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/** The admins from .env. They cannot be removed with a command. */
export function envAdminIds(): string[] {
  return parseIds(process.env.ADMIN_USER_IDS);
}

/**
 * The admins added by command. Read without the .env fallback of `getSetting`:
 * a copy of those stored here would outlive their removal from .env.
 */
async function addedAdminIds(): Promise<string[]> {
  const key = SETTING_KEYS.adminUserIds;
  const row = await db.setting.findUnique({ where: { key } });
  return parseIds(row?.value);
}

export async function getAdminUserIds(): Promise<string[]> {
  return [...new Set([...envAdminIds(), ...(await addedAdminIds())])];
}

export async function addAdminUserId(userId: string): Promise<void> {
  const ids = new Set(await addedAdminIds()).add(userId);
  await setSetting(SETTING_KEYS.adminUserIds, [...ids].join(","));
}

export async function removeAdminUserId(userId: string): Promise<void> {
  const ids = (await addedAdminIds()).filter((id) => id !== userId);
  await setSetting(SETTING_KEYS.adminUserIds, ids.join(","));
}
