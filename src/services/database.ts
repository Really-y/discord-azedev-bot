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
 * What the bot has to remember between runs, such as the last week of a job.
 * It shares a table with the settings but has no value in .env.
 */
export async function readNote(key: string): Promise<string | null> {
  const row = await db.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function writeNote(key: string, value: string): Promise<void> {
  await db.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

/**
 * Throws when nothing can be written, for example on a full disk. To be called
 * before a post that is only remembered afterwards.
 */
export async function checkWritable(): Promise<void> {
  await writeNote("LAST_WRITE", new Date().toISOString());
}
