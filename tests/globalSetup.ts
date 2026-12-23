import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Applies the real migrations once; every worker copies the result. */
export default function setup() {
  const dir = mkdtempSync(join(tmpdir(), "azedev-bot-test-"));
  const template = join(dir, "template.db");
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: `file:${template}` },
    stdio: "pipe",
  });
  process.env.TEST_DB_DIR = dir;
  return () => rmSync(dir, { recursive: true, force: true });
}
