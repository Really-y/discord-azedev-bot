import { Prisma, PrismaClient } from "@prisma/client";

export const db = new PrismaClient({
  log:
    process.env.LOG_LEVEL === "debug" ? ["query", "warn", "error"] : ["error"],
});

/**
 * Members who are still here and let the bot keep a record. Only they may be
 * shown to others, called or written to.
 */
export const VISIBLE_MEMBER = { trackingOptOut: false, leftAt: null } as const;

/**
 * Fails when a table or column is missing or nothing can be written. A bot that
 * cannot take notes would post the same question every hour.
 */
export async function checkDatabase(): Promise<void> {
  for (const model of Object.values(Prisma.ModelName)) {
    const table = (model[0].toLowerCase() + model.slice(1)) as "user";
    await db[table].findFirst();
  }
  await checkWritable();
}

/**
 * Throws when nothing can be written, for example on a full disk. To be called
 * before a post that is only remembered afterwards.
 */
export async function checkWritable(): Promise<void> {
  const value = new Date().toISOString();
  await db.setting.upsert({
    where: { key: "LAST_WRITE" },
    update: { value },
    create: { key: "LAST_WRITE", value },
  });
}
