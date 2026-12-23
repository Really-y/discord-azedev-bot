import { afterAll, beforeAll, expect, it } from "vitest";
import { Harness } from "./harness.js";
import { GUILD, snowflake } from "./mockDiscord.js";

/** Settings are shared, so an admin of any other server must have no say. */
const harness = new Harness();
const { db, discord } = harness;
const OUTSIDER = snowflake(Date.now() - 1e9);
const FOREIGN = "200000000000000001";
const general = discord.addChannel("general");

beforeAll(async () => {
  discord.addMember(OUTSIDER, "outsider");
  await harness.prepare({ DISCORD_GUILD_ID: "" });
  await harness.startBot();
});
afterAll(() => harness.dispose());

it("ignores commands from another server without DISCORD_GUILD_ID", async () => {
  const room = { ...general, id: snowflake(), guild_id: FOREIGN, name: "theirs" };
  discord.joinServer(FOREIGN, room);
  await harness.until("the new server", () => harness.output.includes("is not served"));

  discord.interactionGuild = FOREIGN;
  await expect(
    discord.command(OUTSIDER, room.id, "ayar", { sub: "admin", admin: true, values: { action: "add", user: OUTSIDER } }),
  ).rejects.toThrow();
  discord.interactionGuild = GUILD;

  expect(await db.setting.count({ where: { key: "ADMIN_USER_IDS" } })).toBe(0);
  const reply = await discord.command(OUTSIDER, general.id, "health");
  expect(reply.body.content).toContain("yalnız bot adminləri");
});
