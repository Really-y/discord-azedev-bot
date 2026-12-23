import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shopCommand } from "../src/commands/shop.js";
import { shopComponents } from "../src/components/shop.js";
import { db } from "../src/services/database.js";
import { track } from "../src/services/progress.js";
import { setSetting, SETTING_KEYS } from "../src/services/settings.js";
import { fakeGuild, fakeInteraction, fakeMember, fakeUser } from "./helpers/discord.js";

const fakeRole = (id: string, position = 1, permissions = 0n, managed = false) => ({
  id, position, managed, permissions: new PermissionsBitField(permissions),
});

function fakeShopGuild(roles: ReturnType<typeof fakeRole>[]) {
  const guild: any = fakeGuild();
  guild.roles.cache = new Map(roles.map((role) => [role.id, role]));
  guild.members.me = {
    id: "bot",
    permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles),
    roles: { highest: { comparePositionTo: (role: { position: number }) => 10 - role.position } },
  };
  return guild;
}

const VIP = fakeRole("vip");
let guild: any;
let member: ReturnType<typeof fakeMember>;
let counter = 0;

async function newMember(points: number, freezes = 1) {
  const id = `shopper${++counter}`;
  member = fakeMember(fakeUser(id, id));
  await db.user.create({ data: { discordId: id, username: id, azcPoints: points, streakFreezes: freezes } });
  return id;
}
const user = () => db.user.findUniqueOrThrow({ where: { discordId: member.id } });

async function run(options: Record<string, unknown>, admin = false) {
  const interaction = fakeInteraction({ userId: member.id, member, guild, options, admin });
  await shopCommand.execute(interaction as never);
  expect(interaction.text()).not.toMatch(/\{\w+\}/);
  return interaction.last();
}
async function press(customId: string) {
  const interaction = fakeInteraction({ userId: member.id, member, guild, customId });
  await shopComponents.execute(interaction as never, customId.split(":").slice(1));
  expect(interaction.text()).not.toMatch(/\{\w+\}/);
  return interaction.last();
}
const buttons = (reply: { components: unknown[] }) =>
  reply.components.flatMap((row) => (row as { components: { custom_id: string; disabled?: boolean }[] }).components);
const confirmId = (reply: { components: unknown[] }) =>
  buttons(reply).find((b) => b.custom_id.startsWith("shop:confirm"))?.custom_id as string;
const addVip = (price = 50) => run({ subcommand: "add", name: "VIP", price, role: VIP }, true);
const vipKey = async () => (await db.shopItem.findFirstOrThrow({ where: { active: true } })).id;

beforeEach(async () => {
  await db.shopItem.deleteMany();
  await setSetting(SETTING_KEYS.language, "az");
  guild = fakeShopGuild([VIP]);
  await newMember(200);
});

describe("buying", () => {
  it("shows the balance after, then sells a freeze once per confirmation", async () => {
    const view = await run({ subcommand: "view" });
    expect(view.ephemeral).toBe(true);
    expect(buttons(view)).toHaveLength(1);
    const confirmation = await press("shop:buy:streak_freeze");
    expect(confirmation.embeds[0].description).toContain("200 AzC → **140 AzC**");
    expect(await user()).toMatchObject({ azcPoints: 200 });

    await db.user.update({ where: { discordId: member.id }, data: { streakFreezes: 0 } });
    const id = confirmId(confirmation);
    await Promise.all([press(id), press(id), press(id)]);
    expect(await user()).toMatchObject({ azcPoints: 140, streakFreezes: 1 });
    expect(await db.purchase.count({ where: { user: { discordId: member.id } } })).toBe(1);
  });

  it("never exceeds the freeze limit across separate confirmations", async () => {
    const first = confirmId(await press("shop:buy:streak_freeze"));
    const second = confirmId(await press("shop:buy:streak_freeze"));
    await Promise.all([press(first), press(second)]);
    expect(await user()).toMatchObject({ azcPoints: 140, streakFreezes: 2 });
    expect(JSON.stringify(await press("shop:buy:streak_freeze"))).toContain("doludur");
  });

  it("is not lost when activity is recorded at the same moment", async () => {
    const id = confirmId(await press("shop:buy:streak_freeze"));
    await Promise.all([
      press(id),
      track({ discordId: member.id, username: "x", metrics: { messages: 1 } }),
    ]);
    expect((await user()).streakFreezes).toBe(2);
  });

  it("grants a role, and refuses a second one", async () => {
    await addVip();
    const key = await vipKey();
    const id = confirmId(await press(`shop:buy:${key}`));
    // A member's cached roles only update after Discord's event arrives.
    member.roles.add.mockImplementation(async () => undefined);
    await Promise.all([press(id), press(id)]);
    expect(member.roles.add).toHaveBeenCalledTimes(1);
    expect(await user()).toMatchObject({ azcPoints: 150 });
    member.roles.cache.add(VIP.id);
    expect(JSON.stringify(await press(`shop:buy:${key}`))).toContain("artıq var");
  });

  it("gives the money back when the role cannot be granted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await addVip();
    const id = confirmId(await press(`shop:buy:${await vipKey()}`));
    member.roles.add.mockRejectedValue(new Error("Missing Permissions"));
    expect(JSON.stringify(await press(id))).toContain("geri qaytarıldı");
    expect(await user()).toMatchObject({ azcPoints: 200 });
    expect(await db.purchase.count({ where: { user: { discordId: member.id } } })).toBe(0);
    const ledger = await db.transaction.findMany({ where: { user: { discordId: member.id } } });
    expect(ledger.map((row) => row.description).sort()).toEqual(["Refund: VIP", "Shop: VIP"]);
  });

  it("refuses what is unaffordable, removed, or has become unsafe", async () => {
    await addVip(500);
    const key = await vipKey();
    expect(JSON.stringify(await press(`shop:buy:${key}`))).toContain("300 AzC lazımdır");
    await db.shopItem.update({ where: { id: key }, data: { price: 10 } });
    const id = confirmId(await press(`shop:buy:${key}`));
    guild.roles.cache.set("vip", fakeRole("vip", 1, PermissionFlagsBits.BanMembers));
    expect(JSON.stringify(await press(id))).toContain("verə bilmir");
    await run({ subcommand: "remove", item: key }, true);
    expect(JSON.stringify(await press(id))).toContain("artıq mağazada yoxdur");
    expect(await user()).toMatchObject({ azcPoints: 200 });
  });

  it("is closed to members who opted out", async () => {
    await db.user.update({ where: { discordId: member.id }, data: { trackingOptOut: true } });
    expect((await run({ subcommand: "view" })).components).toEqual([]);
    expect(await user()).toMatchObject({ azcPoints: 200 });
  });
});

describe("managing items", () => {
  it("is for admins only", async () => {
    await run({ subcommand: "add", name: "VIP", price: 5, role: VIP });
    expect(await db.shopItem.count()).toBe(0);
  });

  it("never sells roles that are unsafe or out of reach", async () => {
    const roles = [
      fakeRole("1"), // @everyone has the guild's ID
      fakeRole("managed", 1, 0n, true),
      fakeRole("high", 10),
      ...(["Administrator", "ManageGuild", "ManageRoles", "BanMembers", "KickMembers", "ModerateMembers"] as const)
        .map((name) => fakeRole(name, 1, PermissionFlagsBits[name])),
    ];
    guild = fakeShopGuild(roles);
    for (const role of roles) await run({ subcommand: "add", name: "x", price: 5, role }, true);
    expect(await db.shopItem.count()).toBe(0);
    guild.members.me = null;
    await run({ subcommand: "add", name: "x", price: 5, role: VIP }, true);
    expect(await db.shopItem.count()).toBe(0);
  });

  it("rejects duplicates and removes items once", async () => {
    await addVip();
    await addVip();
    expect(await db.shopItem.count()).toBe(1);
    const item = await vipKey();
    const removed = await run({ subcommand: "remove", item }, true);
    expect(removed.embeds[0].description).toContain("VIP");
    expect((await run({ subcommand: "remove", item }, true)).embeds[0].title).toContain("tapılmadı");
  });

  it("renders a full shop in both languages and suggests items to remove", async () => {
    const roles = Array.from({ length: 21 }, (_, i) => fakeRole(`r${i}`));
    guild = fakeShopGuild(roles);
    for (const role of roles) {
      await run({ subcommand: "add", name: `${role.id} `.padEnd(50, "x"), price: 1_000_000, role }, true);
    }
    expect(await db.shopItem.count()).toBe(20);
    for (const lang of ["az", "en"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const view = await run({ subcommand: "view" });
      expect(view.components).toHaveLength(5);
      expect(buttons(view)[1].disabled).toBe(true);
    }
    const respond = vi.fn();
    await shopCommand.autocomplete?.({ options: { getFocused: () => "R1" }, respond } as never);
    expect(respond.mock.calls[0][0]).toHaveLength(11);
  });
});
