import { AttachmentBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { myDataCommand } from "../src/commands/mydata.js";
import { preferencesCommand } from "../src/commands/preferences.js";
import { myDataComponents } from "../src/components/mydata.js";
import { preferencesComponents } from "../src/components/preferences.js";
import { db } from "../src/services/database.js";
import { deleteMemberData } from "../src/services/memberData.js";
import { processMessage } from "../src/services/messageActivity.js";
import { track } from "../src/services/progress.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { fakeId, fakeInteraction, fakeMessage, fakeUser } from "./helpers/discord.js";

const user = (discordId: string) => db.user.findUniqueOrThrow({ where: { discordId } });
const buttonIds = (payload: { components: unknown[] }) =>
  (payload.components as { components: { custom_id: string }[] }[]).flatMap((row) =>
    row.components.map((button) => button.custom_id),
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-07-08T08:00:00Z") });
  await setSetting(SETTING_KEYS.language, "az");
});
afterEach(() => {
  vi.useRealTimers();
});

async function press(userId: string, customId: string, guild?: null) {
  const [prefix, ...args] = customId.split(":");
  const handler = prefix === "prefs" ? preferencesComponents : myDataComponents;
  const interaction = fakeInteraction({ userId, username: "real-name", customId, ...(guild === null ? { guild } : {}) });
  await handler.execute(interaction as never, args);
  return interaction;
}

async function mydata(userId: string, subcommand: string) {
  const interaction = fakeInteraction({ userId, username: "real-name", options: { subcommand } });
  const files: AttachmentBuilder[] = [];
  const editReply = interaction.editReply;
  interaction.editReply = async (payload: unknown) => {
    files.push(...((payload as { files?: AttachmentBuilder[] }).files ?? []));
    return editReply(payload);
  };
  await myDataCommand.execute(interaction as never);
  const file = files[0] ? JSON.parse(String(files[0].attachment)) : null;
  return { interaction, file };
}

describe("/preferences", () => {
  beforeEach(() => setSetting(SETTING_KEYS.coffeeRouletteChannelId, "7"));

  it("offers no pairing where it is turned off, but lets members leave", async () => {
    await setSetting(SETTING_KEYS.coffeeRouletteChannelId, "off");
    const { id } = fakeUser();
    const open = async () => {
      const interaction = fakeInteraction({ userId: id });
      await preferencesCommand.execute(interaction as never);
      return JSON.stringify(interaction.last());
    };
    expect(await open()).not.toContain("prefs:coffee");
    await db.user.create({ data: { discordId: id, username: "", coffeeOptIn: true } });
    expect(await open()).toContain("prefs:coffee:off");
    // Neither does the button of an old panel sign anyone up.
    const old = fakeId();
    expect(buttonIds((await press(old, "prefs:coffee:on")).last())).not.toContain("prefs:coffee:off");
    expect(await db.user.count({ where: { discordId: old, coffeeOptIn: true } })).toBe(0);
  });

  it("shows private defaults without storing anything", async () => {
    for (const lang of ["en", "az"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const interaction = fakeInteraction();
      await preferencesCommand.execute(interaction as never);
      expect(interaction.last().ephemeral).toBe(true);
      expect(buttonIds(interaction.last())).toEqual(["prefs:dm:on", "prefs:coffee:on", "prefs:celebrate:off", "prefs:topics"]);
      expect(await db.user.count({ where: { discordId: interaction.user.id } })).toBe(0);
    }
  });

  it("saves each choice and updates the panel; a double click keeps it", async () => {
    const id = fakeId();
    await press(id, "prefs:dm:on");
    const second = await press(id, "prefs:dm:on");
    expect(second.last().method).toBe("update");
    expect(buttonIds(second.last())).toContain("prefs:dm:off");
    await press(id, "prefs:coffee:on");
    await press(id, "prefs:celebrate:off");
    expect(await user(id)).toMatchObject({ dmOptIn: true, coffeeOptIn: true, levelUpNotices: false });
    await press(id, "prefs:coffee:off");
    expect(await user(id)).toMatchObject({ dmOptIn: true, coffeeOptIn: false });
  });

  it("offers to withdraw insights consent only when it exists", async () => {
    const id = fakeId();
    await db.user.create({ data: { discordId: id, username: "a", insightsConsentAt: new Date() } });
    const command = fakeInteraction({ userId: id });
    await preferencesCommand.execute(command as never);
    expect(buttonIds(command.last())).toContain("prefs:insights:off");
    const after = await press(id, "prefs:insights:off");
    expect(buttonIds(after.last())).not.toContain("prefs:insights:off");
    expect((await user(id)).insightsConsentAt).toBeNull();
  });

  it("stops reminders from inside a direct message", async () => {
    const id = fakeId();
    await db.user.create({ data: { discordId: id, username: "a", dmOptIn: true } });
    const interaction = await press(id, "prefs:dmoff", null);
    expect((await user(id)).dmOptIn).toBe(false);
    expect(interaction.last()).toMatchObject({ method: "update", components: [] });
    const stranger = fakeId();
    await press(stranger, "prefs:dmoff", null);
    expect(await db.user.count({ where: { discordId: stranger } })).toBe(0);
  });

  it("changes nothing for members who opted out", async () => {
    const id = fakeId();
    await db.user.create({ data: { discordId: id, username: "", trackingOptOut: true } });
    const interaction = await press(id, "prefs:dm:on");
    expect(interaction.last().components).toEqual([]);
    expect(await user(id)).toMatchObject({ username: "", dmOptIn: false });
  });
});

/** A member with a row in every table that refers to members. */
async function fullMember() {
  const [id, partnerId] = [fakeId(), fakeId()];
  await processMessage(fakeMessage({ author: fakeUser(id, "real-name"), joinedAt: new Date() }) as never);
  await track({ discordId: id, username: "real-name", xp: 500, points: { amount: 40, reason: "test" } });
  const [me, partner] = [
    await user(id),
    await db.user.create({ data: { discordId: partnerId, username: "partner" } }),
  ];
  const date = new Date(Date.UTC(2020, 0, 1) + Number(id.slice(-6)) * 86_400_000);
  const question = await db.dailyQuestion.create({ data: { question: "Sual?", date, createdBy: "AI" } });
  await db.dailyParticipation.create({ data: { userId: me.id, questionId: question.id, response: "" } });
  await db.coffeePair.create({ data: { user1Id: me.id, user2Id: partner.id, week: "2026-W01", user1Confirmed: true } });
  await db.coffeePair.create({ data: { user1Id: partner.id, user2Id: me.id, week: "2026-W02", user1Confirmed: true } });
  await db.purchase.create({ data: { userId: me.id, itemKey: "freeze", price: 5 } });
  return { id, me, partner };
}

async function rowsOf(userId: string) {
  const where = { userId };
  return Promise.all([
    db.transaction.count({ where }),
    db.dailyParticipation.count({ where }),
    db.coffeePair.count({ where: { OR: [{ user1Id: userId }, { user2Id: userId }] } }),
    db.dailyActivity.count({ where }),
    db.userQuest.count({ where }),
    db.userAchievement.count({ where }),
    db.newcomerWatch.count({ where }),
    db.purchase.count({ where }),
  ]);
}

describe("/mydata", () => {
  it("exports every kind of record privately", async () => {
    const { id, partner } = await fullMember();
    const { interaction, file } = await mydata(id, "export");
    expect(interaction.sent[0].ephemeral).toBe(true);
    expect(file.username).toBe("real-name");
    for (const key of ["transactions", "participations", "activity", "quests", "achievements", "purchases"]) {
      expect(file[key].length, key).toBeGreaterThan(0);
    }
    expect(file.newcomer).not.toBeNull();
    expect(file.coffeeOptIn).toBe(false);
    expect(file.coffeeChats.map((chat: { confirmedByYou: boolean }) => chat.confirmedByYou)).toEqual([true, false]);
    expect(file.coffeeChats[0].partnerDiscordId).toBe(partner.discordId);
    expect(JSON.stringify(file)).not.toContain('"partner"');

    const nobody = await mydata(fakeId(), "export");
    expect(nobody.file).toBeNull();
  });

  it("asks first, and cancelling keeps everything", async () => {
    const { id, me } = await fullMember();
    for (const lang of ["en", "az"]) {
      await setSetting(SETTING_KEYS.language, lang);
      const { interaction } = await mydata(id, "delete");
      expect(interaction.last().ephemeral).toBe(true);
      expect(buttonIds(interaction.last())).toEqual(["mydata:delete", "mydata:cancel"]);
    }
    await press(id, "mydata:cancel");
    expect((await rowsOf(me.id)).every((count) => count > 0)).toBe(true);
  });

  it("deletes everything, survives a double click and is never recreated", async () => {
    const { id, me, partner } = await fullMember();
    await Promise.all([press(id, "mydata:delete"), press(id, "mydata:delete")]);
    expect(await rowsOf(me.id)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    const tombstone = { username: "", trackingOptOut: true, xp: 0, azcPoints: 0, level: 1, joinedAt: null, firstMessageAt: null };
    expect(await user(id)).toMatchObject(tombstone);
    expect(await db.user.count({ where: { id: partner.id } })).toBe(1);

    await processMessage(fakeMessage({ author: fakeUser(id, "real-name"), joinedAt: new Date() }) as never);
    await press(id, "prefs:dm:on");
    expect(await user(id)).toMatchObject(tombstone);
  });

  it("does not let activity in flight bring data back", async () => {
    const { id } = await fullMember();
    const act = () => track({ discordId: id, username: "real-name", metrics: { messages: 1 }, xp: 5 });
    await Promise.all([act(), press(id, "mydata:delete"), act(), act()]);
    expect(await user(id)).toMatchObject({ username: "", xp: 0 });
    expect(await rowsOf((await user(id)).id)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("also opts out members who have no data yet", async () => {
    const id = fakeId();
    await press(id, "mydata:delete");
    expect(await user(id)).toMatchObject({ username: "", trackingOptOut: true });
  });

  it("resumes from zero without treating them as a newcomer", async () => {
    const { id } = await fullMember();
    await press(id, "mydata:delete");
    await mydata(id, "resume");
    vi.setSystemTime(Date.now() + 60_000);
    await processMessage(fakeMessage({ author: fakeUser(id, "real-name"), joinedAt: new Date(), content: "Qayıtdım, salam" }) as never);
    const row = await user(id);
    expect(row).toMatchObject({ username: "real-name", trackingOptOut: false, currentStreak: 1 });
    expect(await db.newcomerWatch.count({ where: { userId: row.id } })).toBe(0);
    const again = await mydata(id, "resume");
    expect(again.interaction.text()).toContain("onsuz da");
  });
});
