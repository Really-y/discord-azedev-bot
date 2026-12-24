import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Harness } from "./harness.js";
import { buttonsOf, GUILD, pause, snowflake } from "./mockDiscord.js";
import { addDays, dayKey } from "../../src/utils/time.js";

/** What goes wrong on a real host: outages, restarts and a wrong database. */
const harness = new Harness();
const { discord } = harness;
const MEMBER = snowflake(Date.now() - 1e9);
const general = discord.addChannel("general");
const tomorrow = new Date(`${addDays(dayKey(), 1)}T12:05:00+04:00`);

beforeAll(async () => {
  discord.addMember(MEMBER, "aysel");
  await harness.prepare();
});
afterAll(() => harness.dispose());

const exitCode = (bot: ReturnType<Harness["launch"]>) =>
  new Promise((resolve) => bot.once("exit", resolve));

it("refuses to start without the tables, and says what to do", async () => {
  expect(await exitCode(harness.launch({ DATABASE_URL: "file:/tmp/azedev-no-such-folder/bot.db" }))).toBe(1);
  expect(harness.output).toContain("npx prisma migrate deploy");
  expect(harness.output).not.toContain("Logged in");
});

it("waits for Discord instead of giving up", async () => {
  discord.down = true;
  harness.launch();
  await harness.until("a failed login", () => harness.output.includes("next try in"), 15_000);
  discord.down = false;
  await harness.until("startup", () => harness.output.includes("Startup complete"), 20_000);
  const reply = await discord.command(MEMBER, general.id, "help");
  expect(reply.ephemeral).toBe(true);
});

it("does not list its commands twice after DISCORD_GUILD_ID is set", async () => {
  await harness.stopBot();
  discord.globalCommands = [{ id: "81", name: "daily" }, { id: "82", name: "other-app" }];
  await harness.startBot();
  expect(discord.globalCommands.map(({ name }) => name)).toEqual(["other-app"]);
});

it("does not call a start with a wrong server ID complete", async () => {
  await harness.stopBot();
  harness.launch({ DISCORD_GUILD_ID: "123" });
  await harness.until("the error", () => harness.output.includes("DISCORD_GUILD_ID=123 is not one it is in. It is in:"), 20_000);
  expect(harness.output).toContain(GUILD);
  expect(harness.output).not.toContain("Startup complete");
  await harness.stopBot();
  await harness.startBot();
});

it("finishes a post before it stops, so that it is not repeated", async () => {
  const daily = harness.channel("daily-question").id;
  const job = ["services/dailyQuestion.js", "catchUpDailyQuestion"] as const;
  const before = harness.posts(daily).length;
  discord.delayMs = 700;
  void harness.run(tomorrow, ...job).catch(() => undefined);
  await harness.until("the post", () => harness.posts(daily).length > before);
  await harness.stopBot();
  discord.delayMs = 0;
  expect(harness.output).toContain("Database disconnected");

  await harness.startBot();
  await harness.run(tomorrow, ...job);
  expect(harness.posts(daily)).toHaveLength(before + 1);
});

it("ends when Discord closes the connection for good, so that pm2 shows it", async () => {
  await harness.stopBot();
  const stopped = exitCode(harness.launch());
  await harness.until("startup", () => harness.output.includes("Startup complete"), 20_000);
  discord.closeConnection(4004);
  expect(await stopped).toBe(1);
  expect(harness.output).toContain("code 4004");
  await harness.startBot();
});

it("goes on quietly when nobody reads its log any more", async () => {
  await harness.stopBot();
  await harness.startBot();
  const bot = harness.bot!;
  bot.stdout!.destroy();
  bot.stderr!.destroy();
  const cpuTicks = () => readFileSync(`/proc/${bot.pid}/stat`, "utf8").split(") ")[1].split(" ").slice(11, 13).reduce((sum, n) => sum + Number(n), 0);
  // Each writes to the log.
  for (let i = 0; i < 3; i++) await discord.command(MEMBER, general.id, "ayar", { sub: "language", values: { language: "az" }, admin: true });
  const before = cpuTicks();
  await pause(1500);
  // It used to log the failure to log, without end: 150 ticks are all of that time.
  expect(cpuTicks() - before).toBeLessThan(50);
  expect((await discord.command(MEMBER, general.id, "help")).ephemeral).toBe(true);
  await harness.stopBot();
  await harness.startBot();
}, 60_000);

it("answers buttons from an earlier version", async () => {
  const old = { components: [{ components: [{ type: 2, custom_id: "lb_next" }] }] };
  const reply = await discord.press(MEMBER, general.id, old, "lb_next");
  expect(reply.ephemeral).toBe(true);
  expect(JSON.stringify(reply.body)).toContain("Köhnə düymə");
  await pause(50);
  expect(buttonsOf(reply.body)).toEqual([]);
  expect(discord.problems).toEqual([]);
});
