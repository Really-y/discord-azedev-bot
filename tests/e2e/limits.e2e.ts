import { afterAll, beforeAll, expect, it } from "vitest";
import { Harness } from "./harness.js";
import { GUILD, snowflake } from "./mockDiscord.js";

/** What Discord withholds from a bot that was invited with the usual link. */
const harness = new Harness();
const { discord } = harness;
const ADMIN = snowflake(Date.now() - 1e9);
const general = discord.addChannel("general");
const VIEW = String(1n << 10n);

beforeAll(async () => {
  discord.addMember(ADMIN, "admin");
  const veteran = discord.addRole(snowflake(), "Veteran", 1, "0");
  discord.addChannel("admin-report", {
    permission_overwrites: [
      { id: GUILD, type: 0, allow: "0", deny: VIEW },
      { id: veteran.id, type: 0, allow: VIEW, deny: "0" },
    ],
  });
  await harness.prepare();
  await harness.startBot();
}, 60_000);
afterAll(() => harness.dispose());

it("does not hand out a role that may open a channel it cannot see", async () => {
  const roles = [...discord.roles.values()].filter(({ name }) => name === "Veteran");
  expect(roles).toHaveLength(2);
  const setting = await harness.db.setting.findUniqueOrThrow({ where: { key: "VETERAN_ROLE_ID" } });
  expect(setting.value).toBe(roles[1].id);

  const setup = await discord.command(ADMIN, general.id, "ayar", { sub: "setup", admin: true });
  expect(JSON.stringify(setup.body)).toContain("botun görmədiyi gizli kanallar");
  // It cannot know that there is one already.
  expect([...discord.channels.values()].filter(({ name }) => name === "admin-report")).toHaveLength(2);
});

it("replaces an unanswered question without leaving anything behind", async () => {
  const daily = harness.channel("daily-question");
  await discord.command(ADMIN, general.id, "daily", { sub: "trigger", admin: true });
  const [first] = harness.posts(daily.id);
  await discord.command(ADMIN, general.id, "daily", { sub: "trigger", admin: true });
  const posts = harness.posts(daily.id);
  expect(posts).toHaveLength(1);
  expect(posts[0].id).not.toBe(first.id);
  expect(discord.channels.has(first.id)).toBe(false);
  expect(discord.channels.has(posts[0].id)).toBe(true);
});

it("starts without the member list when Discord refuses it after a quick restart", async () => {
  // Not refused the first time, which would mean that it asked twice.
  expect(harness.output).not.toContain("Could not load the member list");
  await harness.stopBot();
  await harness.startBot();
  expect(harness.output).toContain("Could not load the member list");
  expect(harness.output).toContain("in 35 s");
  const help = await discord.command(ADMIN, general.id, "help");
  expect(help.ephemeral).toBe(true);
});

it("catches up when the server comes back after an outage", async () => {
  const leaver = snowflake();
  discord.join(leaver, "leaver");
  await harness.until("the new member", () => harness.member(leaver));
  discord.outage(leaver);
  await harness.until("the departure", async () => (await harness.member(leaver))?.leftAt);
});

it("stays within what the invite link allows", () => {
  expect(discord.problems).toEqual([]);
  expect(harness.errors()).toEqual([]);
});
