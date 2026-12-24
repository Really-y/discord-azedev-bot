import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { thanksCommand, thanksSlashCommand } from "../src/commands/thanks.js";
import { THANKS_CATEGORIES, checkLimits, checkRecipient, thanksFingerprint } from "../src/domain/kudos.js";
import { tKudos } from "../src/i18n/kudos.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { THANKS_POINTS, XP_VALUES } from "../src/utils/constants.js";
import { fakeChannel, fakeGuild, fakeInteraction, fakeMember, fakeMessage, fakeUser } from "./helpers/discord.js";

type FakeUser = ReturnType<typeof fakeUser>;
const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });
const today = (discordId: string) => db.dailyActivity.findFirst({ where: { user: { discordId } } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

async function slash(giver: FakeUser, target: FakeUser, options = {}, member = true) {
  const guild = fakeGuild(member ? [fakeMember(giver), fakeMember(target)] : [fakeMember(giver)]);
  const interaction = fakeInteraction({
    userId: giver.id, username: giver.username, guild, options: { user: target, ...options },
  });
  await thanksSlashCommand.execute(interaction as never);
  return interaction;
}

async function prefix(input: Parameters<typeof fakeMessage>[0], targets: FakeUser[]) {
  const message = fakeMessage({ ...input, guild: fakeGuild(targets.map((t) => fakeMember(t))) });
  await thanksCommand.execute(message as never, (input?.content ?? "").split(" ").slice(1));
  return message;
}

it("shows recorded thanks even when Discord no longer takes the reply", async () => {
  const [giver, target] = [fakeUser(), fakeUser()];
  const channel = fakeChannel();
  const interaction = fakeInteraction({
    userId: giver.id, username: giver.username, channel,
    guild: fakeGuild([fakeMember(giver), fakeMember(target)]), options: { user: target },
  });
  interaction.reply = vi.fn(async () => { throw Object.assign(new Error("Unknown interaction"), { code: 10062 }); }) as never;
  await thanksSlashCommand.execute(interaction as never);
  expect(channel.sent[0]).toMatchObject({ content: `<@${target.id}>`, allowedMentions: { users: [target.id] } });
  expect((await today(target.id))?.thanksReceived).toBe(1);

  // The first try got through, only its answer was lost: not posted again.
  const third = fakeUser();
  const again = fakeInteraction({
    userId: giver.id, username: giver.username, channel,
    guild: fakeGuild([fakeMember(giver), fakeMember(third)]), options: { user: third },
  });
  again.reply = vi.fn(async () => { throw Object.assign(new Error("Already acknowledged"), { code: 40060 }); }) as never;
  await expect(thanksSlashCommand.execute(again as never)).rejects.toThrow("Already acknowledged");
  expect(channel.sent).toHaveLength(1);
});

describe("thanks rules", () => {
  it("rejects impossible recipients and enforces limits", () => {
    expect(checkRecipient("a", { id: "a", bot: false, isMember: true })).toBe("self");
    expect(checkRecipient("a", { id: "b", bot: true, isMember: true })).toBe("bot");
    expect(checkRecipient("a", { id: "b", bot: false, isMember: false })).toBe("not_member");
    expect(checkRecipient("a", { id: "b", bot: false, isMember: true })).toBeNull();
    expect(checkLimits({ givenToday: 4, alreadyThanked: false })).toBeNull();
    expect(checkLimits({ givenToday: 5, alreadyThanked: false })).toBe("daily_limit");
    expect(checkLimits({ givenToday: 1, alreadyThanked: true })).toBe("same_person");
  });

  it("fingerprints depend on key, day, giver and receiver", () => {
    const base = thanksFingerprint("k", "2026-07-08", "a", "b");
    expect(base).toBe(thanksFingerprint("k", "2026-07-08", "a", "b"));
    const others = [
      thanksFingerprint("x", "2026-07-08", "a", "b"),
      thanksFingerprint("k", "2026-07-09", "a", "b"),
      thanksFingerprint("k", "2026-07-08", "b", "a"),
    ];
    expect(new Set([base, ...others]).size).toBe(4);
  });

  it("offers exactly the known categories", () => {
    const { options } = thanksSlashCommand.data.toJSON();
    const category = options?.find((option) => option.name === "category") as { choices: { value: string }[] };
    expect(category.choices.map((choice) => choice.value)).toEqual([...THANKS_CATEGORIES]);
  });
});

describe("/thanks", () => {
  it("rewards both sides and shows the reason without storing it", async () => {
    const [giver, target] = [fakeUser(), fakeUser()];
    const interaction = await slash(giver, target, { category: "taught", reason: "Docker [izah](https://evil.example)" });
    const sent = interaction.sent[0];
    expect(sent.ephemeral).toBe(false);
    expect(sent.allowedMentions).toEqual({ users: [target.id] });
    expect(sent.embeds[0].description).toContain("Docker");
    expect(sent.embeds[0].description).toContain("[izah]\u200b(");
    expect(sent.embeds[0].description).toContain(tKudos("az", "taught"));

    expect(await user(target.id)).toMatchObject({ azcPoints: THANKS_POINTS, xp: XP_VALUES.thanksReceived });
    expect(await today(target.id)).toMatchObject({ thanksReceived: 1, thanksGiven: 0 });
    expect(await today(giver.id)).toMatchObject({ thanksGiven: 1, thanksReceived: 0 });
    const ledger = JSON.stringify(await db.transaction.findMany());
    expect(ledger).not.toContain(giver.username);
    expect(ledger).not.toContain(giver.id);
    expect(ledger).not.toContain("Docker");
  });

  it("allows the same person once a day, again tomorrow", async () => {
    const [giver, target] = [fakeUser(), fakeUser()];
    const results = await Promise.all([slash(giver, target), slash(giver, target), slash(giver, target)]);
    expect(results.filter((result) => !result.last().ephemeral)).toHaveLength(1);
    expect((await user(target.id)).azcPoints).toBe(THANKS_POINTS);
    vi.setSystemTime(new Date("2026-07-08T20:01:00Z")); // 00:01 in Baku
    expect((await slash(giver, target)).last().ephemeral).toBe(false);
  });

  it("never exceeds five a day, even in parallel", async () => {
    const giver = fakeUser();
    const results = await Promise.all(Array.from({ length: 9 }, () => slash(giver, fakeUser())));
    const refused = results.filter((result) => result.last().ephemeral);
    expect(refused).toHaveLength(4);
    expect(refused[0].text()).toContain("00:00");
    expect((await today(giver.id))!.thanksGiven).toBe(5);
  });

  it("keeps the limits after a restart", async () => {
    const giver = fakeUser();
    const targets = Array.from({ length: 5 }, () => fakeUser());
    await slash(giver, targets[0]);
    vi.resetModules();
    const fresh = await import("../src/services/kudos.js");
    const give = (receiver: FakeUser) =>
      fresh.giveThanks({ giver, receiver: { ...receiver, isMember: true } });
    expect(await give(targets[0])).toEqual({ status: "refused", reason: "same_person" });
    for (const target of targets.slice(1)) expect((await give(target)).status).toBe("ok");
    expect(await give(fakeUser())).toEqual({ status: "refused", reason: "daily_limit" });
  });

  it("refuses self, bots and people who left, privately", async () => {
    const giver = fakeUser();
    for (const interaction of [
      await slash(giver, giver),
      await slash(giver, fakeUser(undefined, "robot", true)),
      await slash(giver, fakeUser(), {}, false),
    ]) {
      expect(interaction.last().ephemeral).toBe(true);
    }
    expect(await db.user.count({ where: { discordId: giver.id } })).toBe(0);
  });

  it("shows thanks for someone who opted out but records nothing about them", async () => {
    const [giver, target] = [fakeUser(), fakeUser()];
    await db.user.create({ data: { discordId: target.id, username: "", trackingOptOut: true } });
    const interaction = await slash(giver, target);
    expect(interaction.last().ephemeral).toBe(false);
    // It reads exactly like thanks for anyone else.
    const other = fakeUser();
    const usual = await slash(giver, other);
    expect(interaction.last().embeds[0].description.replaceAll(target.id, "ID")).toBe(
      usual.last().embeds[0].description.replaceAll(other.id, "ID"),
    );
    expect(await user(target.id)).toMatchObject({ username: "", xp: 0, azcPoints: 0 });
    expect((await slash(giver, target)).last().ephemeral).toBe(true);
  });

  it("limits givers who opted out without recording them", async () => {
    const giver = fakeUser();
    await db.user.create({ data: { discordId: giver.id, username: "", trackingOptOut: true } });
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await slash(giver, fakeUser()));
    expect(results.map((result) => result.last().ephemeral)).toEqual([false, false, false, false, false, true]);
    expect(await today(giver.id)).toBeNull();
  });

  it("celebrates the receiver in the same embed unless they keep it private", async () => {
    for (const levelUpNotices of [true, false]) {
      const target = fakeUser();
      await db.user.create({ data: { discordId: target.id, username: "t", xp: 1595, levelUpNotices } });
      const interaction = await slash(fakeUser(), target);
      expect(interaction.last().embeds[0].description?.includes("5-ci səviyyə")).toBe(levelUpNotices);
    }
  });
});

describe("!thanks", () => {
  it("thanks a mentioned member, preferring them over the replied author", async () => {
    const [target, other] = [fakeUser(), fakeUser()];
    const message = await prefix(
      { content: `!thanks <@${target.id}> sağ ol`, mentions: [other, target], repliedUser: other }, [target, other],
    );
    expect(message.replies[0].embeds[0].description).toContain(`<@${target.id}>`);
    expect(message.replies[0].allowedMentions).toEqual({ parse: [], repliedUser: false });
    expect((await user(target.id)).azcPoints).toBe(THANKS_POINTS);
    expect(await db.user.count({ where: { discordId: other.id } })).toBe(0);
  });

  it("thanks the author of the replied message", async () => {
    const target = fakeUser();
    await prefix({ content: "!təşəkkür", repliedUser: target }, [target]);
    expect((await user(target.id)).azcPoints).toBe(THANKS_POINTS);
  });

  it("explains how to use it without a target, in both languages", async () => {
    for (const lang of ["en", "az"] as const) {
      await setSetting(SETTING_KEYS.language, lang);
      const message = await prefix({ content: "!thanks", channel: fakeChannel() }, []);
      expect(message.replies[0].embeds[0].description).toBe(tKudos(lang, "no_target"));
    }
  });
});
