import { db } from "./database";

export const REMINDER_OPTOUT_BUTTON_ID = "reminder_optout";

export interface Preferences {
  rouletteOptOut: boolean;
  remindersOptOut: boolean;
}

export async function getPreferences(discordId: string): Promise<Preferences> {
  const user = await db.user.findUnique({
    where: { discordId },
    select: { rouletteOptOut: true, remindersOptOut: true },
  });
  return {
    rouletteOptOut: user?.rouletteOptOut ?? false,
    remindersOptOut: user?.remindersOptOut ?? false,
  };
}

export async function setPreferences(
  discordId: string,
  username: string,
  changes: Partial<Preferences>,
): Promise<Preferences> {
  const user = await db.user.upsert({
    where: { discordId },
    update: changes,
    create: { discordId, username, ...changes },
    select: { rouletteOptOut: true, remindersOptOut: true },
  });
  return user;
}
