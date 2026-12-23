import { Prisma, PrismaClient } from "@prisma/client";

export const db = new PrismaClient({
  log:
    process.env.LOG_LEVEL === "debug" ? ["query", "warn", "error"] : ["error"],
});

/**
 * Fails when a table or column is missing or nothing can be written. A bot that
 * cannot take notes would post the same question every hour.
 */
export async function checkDatabase(): Promise<void> {
  for (const model of Object.values(Prisma.ModelName)) {
    const table = (model[0].toLowerCase() + model.slice(1)) as "user";
    await db[table].findFirst();
  }
  const value = new Date().toISOString();
  await db.setting.upsert({
    where: { key: "LAST_START" },
    update: { value },
    create: { key: "LAST_START", value },
  });
}
