import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

/** Both migrations, with rows of the first version written in between. */
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
const dir = mkdtempSync(join(tmpdir(), "azedev-upgrade-"));
const file = join(dir, "bot.db");
const db = new PrismaClient({ datasourceUrl: `file:${file}` });
const NOW = new Date("2026-07-10T09:00:00Z").getTime();
const LONG_AGO = NOW - 100 * 86_400_000;

const migrations = readdirSync("prisma/migrations")
  .filter((name) => !name.endsWith(".toml"))
  .sort()
  .map((name) => readFileSync(join("prisma/migrations", name, "migration.sql"), "utf8"));

beforeAll(() => {
  const sqlite = new DatabaseSync(file);
  const [first, ...later] = migrations;
  sqlite.exec(first);
  const user = sqlite.prepare("INSERT INTO User VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  user.run("a", "1", "aysel", 40, 5000, 6, NOW, LONG_AGO, NOW);
  user.run("b", "2", "rashad", 10, 0, 1, null, LONG_AGO, NOW);
  user.run("c", "3", "leyla", 0, 0, 1, null, LONG_AGO, NOW);
  const entry = sqlite.prepare("INSERT INTO \"Transaction\" VALUES (?, ?, ?, ?, ?, ?)");
  entry.run("t1", "a", 10, "EARN", "Thanked by rashad-old", NOW);
  entry.run("t2", "a", 30, "EARN", "Coffee Roulette", NOW);
  sqlite.prepare("INSERT INTO CoffeePair VALUES (?, ?, ?, ?, ?)").run("p", "a", "b", NOW, "2026-W28");
  later.forEach((sql) => sqlite.exec(sql));
  sqlite.close();
});

afterAll(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

it("keeps points and treats known members as known", async () => {
  expect(await db.user.findUnique({ where: { id: "a" } })).toMatchObject({
    azcPoints: 40, xp: 5000, level: 6, dmOptIn: false, trackingOptOut: false, firstMessageAt: new Date(LONG_AGO),
  });
  // Never wrote, so their first message is still to come.
  expect((await db.user.findUnique({ where: { id: "b" } }))!.firstMessageAt).toBeNull();
});

it("does not hand out old achievements or announce old pairs again", async () => {
  const earned = await db.userAchievement.findMany({ orderBy: { key: "asc" } });
  expect(earned.map(({ userId, key }) => [userId, key])).toEqual([["a", "first_words"], ["a", "level_5"]]);
  expect(earned[0].earnedAt).toBeInstanceOf(Date);
  expect(await db.coffeePair.count({ where: { threadId: null } })).toBe(0);
});

it("keeps Coffee Roulette for those who took part, and only for them", async () => {
  const users = await db.user.findMany({ orderBy: { id: "asc" } });
  expect(users.map((user) => [user.id, user.coffeeOptIn])).toEqual([["a", true], ["b", true], ["c", false]]);
});

it("removes names from the ledger", async () => {
  const entries = await db.transaction.findMany({ orderBy: { id: "asc" } });
  expect(entries.map((row) => row.description)).toEqual(["Thanks received", "Coffee Roulette"]);
});
