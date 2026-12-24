import { beforeEach, describe, expect, it, vi } from "vitest";
import { quizCommand } from "../src/commands/quiz.js";
import { quizComponents } from "../src/components/quiz.js";
import { MOTIVATION_TYPES } from "../src/domain/motivation.js";
import type { MotivationType } from "../src/domain/motivation.js";
import {
  QUIZ_LENGTH,
  QUIZ_OPTIONS,
  decodeAnswers,
  encodeAnswers,
  scoreQuiz,
} from "../src/domain/quiz.js";
import { db } from "../src/services/database.js";
import { SETTING_KEYS, setSetting } from "../src/services/settings.js";
import { fakeChannel, fakeId, fakeInteraction, fakeMember, fakeUser } from "./helpers/discord.js";

const answers = (code: string) => decodeAnswers(code) as MotivationType[];

type Button = { custom_id: string; label: string };
const buttons = (payload: { components: unknown[] }) =>
  (payload.components as { components: Button[] }[]).flatMap((row) => row.components);

async function click(customId: string, extra: Record<string, unknown> = {}) {
  const { message, ...options } = extra;
  const interaction = fakeInteraction({ customId, ...options });
  // The fake reports "select" and "modal" for these when they are set.
  interaction.isButton = () => true;
  if (message) interaction.message = message as never;
  await quizComponents.execute(interaction as never, customId.split(":").slice(1));
  return interaction;
}

const userRow = (discordId: string) => db.user.findUnique({ where: { discordId } });

beforeEach(() => setSetting(SETTING_KEYS.language, "az"));

describe("quiz scoring", () => {
  it("shows every type once per question and never favours a position", () => {
    expect(QUIZ_LENGTH).toBe(6);
    for (const options of QUIZ_OPTIONS) {
      expect([...options].sort()).toEqual([...MOTIVATION_TYPES].sort());
    }
    for (let position = 0; position < 4; position++) {
      for (const type of MOTIVATION_TYPES) {
        const times = QUIZ_OPTIONS.filter((options) => options[position] === type).length;
        expect(times).toBeLessThanOrEqual(2);
      }
    }
  });

  it("gives every type the same number of winning combinations", () => {
    const wins = Object.fromEntries(MOTIVATION_TYPES.map((type) => [type, 0]));
    for (let n = 0; n < 4 ** 6; n++) {
      const picked = Array.from({ length: 6 }, (_, i) => MOTIVATION_TYPES[Math.floor(n / 4 ** i) % 4]);
      const { preferred } = scoreQuiz(picked);
      if (preferred) wins[preferred] += 1;
    }
    // 15% of random answers: anything lower would name most of them.
    expect(Object.values(wins)).toEqual([154, 154, 154, 154]);
  });

  it("round-trips answers and rejects malformed codes", () => {
    const list: MotivationType[] = ["helper", "explorer", "achiever"];
    expect(decodeAnswers(encodeAnswers(list))).toEqual(list);
    for (const bad of [undefined, "", "x", "hhx", "hhhhhhh", "H", "__proto__"]) {
      expect(decodeAnswers(bad)).toBeNull();
    }
  });
});

describe("/quiz", () => {
  it.each(["az", "en"])("runs from the intro to a saved result (%s)", async (lang) => {
    await setSetting(SETTING_KEYS.language, lang);
    const userId = fakeId();
    const start = fakeInteraction({ userId });
    await quizCommand.execute(start as never);
    expect(start.last().ephemeral).toBe(true);
    expect(buttons(start.last()).map((b) => b.custom_id)).toEqual(["quiz:start"]);

    let id = "quiz:start";
    for (let question = 0; question < QUIZ_LENGTH; question++) {
      const step = await click(id, { userId });
      expect(step.last().method).toBe("update");
      expect(step.last().embeds[0].title).toContain(`${question + 1}/6`);
      const options = buttons(step.last());
      expect(options.slice(0, 4).map((b) => b.label)).toEqual(["A", "B", "C", "D"]);
      expect(options).toHaveLength(question === 0 ? 4 : 5);
      // The same kind of answer each time.
      id = options.find((b) => b.custom_id.endsWith("c"))!.custom_id;
    }
    const review = await click(id, { userId });
    expect(await userRow(userId)).toBeNull();

    const result = await click(buttons(review.last())[0].custom_id, { userId });
    const row = await userRow(userId);
    expect(row?.motivationType).toBe("connector");
    expect(buttons(result.last()).map((b) => b.custom_id.split(":")[1])).toEqual(["share", "start", "delete"]);
    expect(result.text()).not.toMatch(/\{\w+\}|undefined/);
  });

  it("puts no name on mixed answers, but lets the member choose", async () => {
    const userId = fakeId();
    expect(scoreQuiz(answers("hhccae")).preferred).toBeNull();
    expect(scoreQuiz(answers("hhhcca")).preferred).toBeNull();
    expect(scoreQuiz(answers("hhhhca")).preferred).toBe("helper");
    const mixed = await click("quiz:submit:hhccae", { userId });
    expect(mixed.text()).not.toMatch(/\{\w+\}|undefined/);
    expect(await userRow(userId)).toBeNull();
    expect(buttons(mixed.last()).map((b) => b.custom_id)).toEqual(["quiz:pick:helper", "quiz:pick:connector", "quiz:start"]);
    const chosen = await click("quiz:pick:connector", { userId });
    expect((await userRow(userId))?.motivationType).toBe("connector");
    expect(buttons(chosen.last()).map((b) => b.custom_id)).toEqual(["quiz:start", "quiz:delete"]);

    // Mixed answers do not touch what was saved before, and say so.
    const again = await click("quiz:submit:hhccae", { userId });
    expect(again.text()).toContain("Əvvəl saxladığın seçim qalır");
    expect(buttons(again.last()).at(-1)?.custom_id).toBe("quiz:delete");
    expect((await userRow(userId))?.motivationType).toBe("connector");

    const optedOut = fakeId();
    await db.user.create({ data: { discordId: optedOut, username: "", trackingOptOut: true } });
    expect((await click("quiz:pick:helper", { userId: optedOut })).text()).toContain("saxlanmadı");
    expect((await userRow(optedOut))?.motivationType).toBeNull();
  });

  it("goes back one question at a time", async () => {
    const third = await click("quiz:answer:hc");
    expect(buttons(third.last()).at(-1)?.custom_id).toBe("quiz:answer:h");
    const second = await click("quiz:answer:h");
    expect(buttons(second.last()).at(-1)?.custom_id).toBe("quiz:start");
  });

  it("offers to delete a saved result", async () => {
    const userId = fakeId();
    await click("quiz:submit:eeeeee", { userId });
    const again = fakeInteraction({ userId });
    await quizCommand.execute(again as never);
    expect(again.text()).toContain("Kəşf edən");
    const deleted = await click(buttons(again.last())[1].custom_id, { userId });
    expect(deleted.last().embeds[0].title).toBe("Nəticə silindi");
    expect(await userRow(userId)).toMatchObject({ motivationType: null });
  });

  it("shares only on request and only once, even on a double click", async () => {
    const userId = fakeId();
    const channel = fakeChannel();
    const message = { id: fakeId() };
    await click("quiz:submit:hhhhcc", { userId, channel, message });
    expect(channel.sent).toHaveLength(0);
    const clicks = await Promise.all([
      click("quiz:share:hhhhcc", { userId, channel, message }),
      click("quiz:share:hhhhcc", { userId, channel, message }),
    ]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0].allowedMentions).toEqual({ parse: [] });
    const final = clicks.find((c) => c.last().method === "editReply");
    expect(buttons(final!.last()).map((b) => b.custom_id)).toEqual(["quiz:start", "quiz:delete"]);
  });

  it("shares once a day, and only where the member may write", async () => {
    const userId = fakeId();
    const channel = fakeChannel();
    const share = async (by: object = {}) => {
      await click("quiz:submit:hhhhcc", { userId, channel });
      return click("quiz:share:hhhhcc", { userId, channel, ...by });
    };
    const silenced = { ...fakeMember(fakeUser(userId)), communicationDisabledUntilTimestamp: Date.now() + 60_000 };
    expect((await share({ member: silenced })).text()).toContain("yazmaq icazən yoxdur");
    await share();
    expect((await share()).text()).toContain("artıq paylaşmısan");
    expect(channel.sent).toHaveLength(1);
  });

  it("lets the member retry when posting failed", async () => {
    const userId = fakeId();
    const channel = fakeChannel();
    const message = { id: fakeId() };
    await click("quiz:submit:aaaaaa", { userId });
    const send = channel.send;
    channel.send = vi.fn(async () => {
      throw new Error("Missing Permissions");
    });
    const failed = await click("quiz:share:aaaaaa", { userId, channel, message });
    expect(failed.last()).toMatchObject({ method: "followUp", ephemeral: true });
    channel.send = send;
    await click("quiz:share:aaaaaa", { userId, channel, message });
    expect(channel.sent).toHaveLength(1);
  });

  it("does not share a result that was deleted or replaced", async () => {
    const userId = fakeId();
    const channel = fakeChannel();
    await click("quiz:submit:cccccc", { userId });
    await click("quiz:delete", { userId });
    await click("quiz:share:cccccc", { userId, channel });
    await click("quiz:submit:eeeeee", { userId });
    const old = await click("quiz:share:cccccc", { userId, channel });
    expect(channel.sent).toHaveLength(0);
    expect(old.last()).toMatchObject({ method: "reply", ephemeral: true });
  });

  it("stores nothing for members who opted out", async () => {
    const userId = fakeId();
    await db.user.create({ data: { discordId: userId, username: "", trackingOptOut: true } });
    const result = await click("quiz:submit:hhhhhh", { userId, username: "real-name" });
    expect(await userRow(userId)).toMatchObject({ motivationType: null, username: "" });
    expect(buttons(result.last()).map((b) => b.custom_id)).toEqual(["quiz:start"]);
    expect(result.text()).toContain("saxlanmadı");
  });

  it.each(["quiz", "quiz:answer", "quiz:answer:zz", "quiz:submit:hh", "quiz:share:h", "quiz:nope:hhhhhh"])(
    "answers the malformed button %s politely",
    async (customId) => {
      const userId = fakeId();
      const reply = await click(customId, { userId });
      expect(reply.last()).toMatchObject({ method: "reply", ephemeral: true });
      expect(await userRow(userId)).toBeNull();
    },
  );
});
