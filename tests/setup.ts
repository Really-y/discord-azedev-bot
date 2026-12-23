import { randomUUID } from "node:crypto";
import { copyFileSync } from "node:fs";
import { join } from "node:path";

// A fresh database per test file. Runs before the Prisma client is imported.
const dir = process.env.TEST_DB_DIR as string;
const file = join(dir, `${randomUUID()}.db`);
copyFileSync(join(dir, "template.db"), file);
process.env.DATABASE_URL = `file:${file}`;
process.env.TIMEZONE = "Asia/Baku";
process.env.LOG_LEVEL = "error";
