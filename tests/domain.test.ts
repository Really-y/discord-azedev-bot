import { describe, expect, it } from "vitest";
import { advanceStreak, canSkipThisWeek, countsThisWeek, nextMilestone, visibleStreak } from "../src/domain/streak.js";
import type { StreakState } from "../src/domain/streak.js";
import { QUESTS, QUEST_SLOTS, pickQuest, pickQuests, questFit } from "../src/domain/quests.js";
import { isMeaningful, looksLikeQuestion } from "../src/domain/messageQuality.js";
import { isOwnAction } from "../src/domain/metrics.js";
import { addDays } from "../src/utils/time.js";

// 2026-07-06 is a Monday.
const state = (over: Partial<StreakState> = {}): StreakState => ({
  currentStreak: 5,
  longestStreak: 9,
  lastStreakWeek: "2026-07-06",
  ...over,
});

describe("streak", () => {
  it("starts, extends once per week, and ignores clock skew", () => {
    const first = advanceStreak(state({ currentStreak: 0, longestStreak: 0, lastStreakWeek: null }), "2026-07-12");
    expect(first).toMatchObject({
      outcome: "started", state: { currentStreak: 1, longestStreak: 1, lastStreakWeek: "2026-07-06" },
    });
    for (const day of ["2026-07-06", "2026-07-12", "2026-07-03"]) {
      expect(advanceStreak(state(), day).outcome).toBe("unchanged");
    }
    expect(advanceStreak(state(), "2026-07-13")).toMatchObject({ outcome: "extended", state: { currentStreak: 6 } });
  });

  it("forgives one missed week and keeps the record after two", () => {
    expect(advanceStreak(state(), "2026-07-26")).toMatchObject({ outcome: "extended", state: { currentStreak: 6 } });
    expect(advanceStreak(state(), "2026-07-27")).toMatchObject({
      outcome: "restarted", state: { currentStreak: 1, longestStreak: 9 },
    });
  });

  it("reaches milestones, and has none after the last", () => {
    expect(advanceStreak(state({ currentStreak: 7 }), "2026-07-13").milestone).toBe(8);
    expect(advanceStreak(state(), "2026-07-13").milestone).toBeNull();
    expect(nextMilestone(8)).toBe(12);
    expect(nextMilestone(52)).toBeNull();
  });

  it("promises a free week only when none was used", () => {
    const state = { currentStreak: 10, longestStreak: 10, lastStreakWeek: "2026-06-29" };
    expect(canSkipThisWeek(state, "2026-07-08")).toBe(true);
    expect(canSkipThisWeek(state, "2026-07-15")).toBe(false);
  });

  it("displays a streak only while it can still be continued", () => {
    expect(visibleStreak(state(), "2026-07-26")).toBe(5);
    expect(visibleStreak(state(), "2026-07-27")).toBe(0);
    expect(countsThisWeek(state(), "2026-07-12")).toBe(true);
    expect(countsThisWeek(state(), "2026-07-13")).toBe(false);
  });
});

describe("quests", () => {
  it("is stable for a member and day, and never crosses slots", () => {
    for (const slot of QUEST_SLOTS) {
      const quest = pickQuest("1:2026-07-10", slot, null);
      expect(quest.slot).toBe(slot);
      expect(pickQuest("1:2026-07-10", slot, null)).toBe(quest);
    }
  });

  it("reaches every quest over time and favours the stated motivation", () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      for (const slot of QUEST_SLOTS) {
        const { key } = pickQuest(`42:${addDays("2026-01-01", i)}`, slot, "helper");
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
    }
    expect(seen.size).toBe(QUESTS.length);
    expect(seen.get("reply_2")!).toBeGreaterThan(seen.get("reach_2")! * 2);
  });

  const everyDay = (fit: Parameters<typeof questFit>[0]) =>
    Array.from({ length: 300 }, (_, i) =>
      pickQuests(`42:${addDays("2026-01-01", i)}`, QUEST_SLOTS, null, questFit(fit)));
  const busy = { hasDailyQuestion: true, hasNewcomers: true, voiceInUse: true, isNewcomer: false, isQuiet: false, yesterday: [] };

  it("never sets an impossible quest, nor two that measure the same thing", () => {
    for (const quests of everyDay(busy)) expect(new Set(quests.map((q) => q.metric)).size).toBe(3);
    for (const quests of everyDay({ ...busy, hasDailyQuestion: false, hasNewcomers: false, voiceInUse: false })) {
      expect(quests.map((q) => q.slot)).toEqual(QUEST_SLOTS);
      expect(["answer_daily", "welcome_1", "voice_15"]).not.toContain(quests[2].key);
    }
  });

  it("starts newcomers with small steps and does not repeat yesterday", () => {
    const first = everyDay({ ...busy, isNewcomer: true }).flat();
    expect(new Set(first.map((q) => q.key))).toEqual(
      new Set(["say_hi", "react_3", "two_channels", "reply_2", "reach_2", "answer_daily"]),
    );
    // The same for members who mostly read.
    expect(everyDay({ ...busy, isQuiet: true }).flat()).toEqual(first);
    const next = everyDay({ ...busy, yesterday: ["say_hi", "reply_2", "voice_15"] }).flat().map((q) => q.key);
    expect(next).not.toContain("say_hi");
    expect(next).not.toContain("voice_15");
  });
});

describe("message quality", () => {
  it.each(["Salam", "OK bro", "нормально", "çox sağ ol", "404 xətası"])("accepts %j", (text) => {
    expect(isMeaningful(text)).toBe(true);
  });
  it.each(["", "k", "...", "aaaaaaaa", "ahahahah", "https://example.com/abc", "<@123456789012345678>", "😂😂😂😂"])(
    "rejects %j",
    (text) => expect(isMeaningful(text)).toBe(false),
  );
  it.each(["Prisma ilə SQLite kim işlədib?", "Bunu necə düzəldim?? kömək edin", "Hansı kitab yaxşıdır? (Rust üçün)"])(
    "sees a question in %j", (text) => expect(looksLikeQuestion(text)).toBe(true),
  );
  it.each(["Necəsən?", "Nə?", "Bu gün hava yaxşıdır", "bax https://example.com/a?b=c burada var", "```a ? b : c d e```"])(
    "sees none in %j", (text) => expect(looksLikeQuestion(text)).toBe(false),
  );
  it("does not treat being thanked as the member's own action", () => {
    expect(isOwnAction({ thanksReceived: 1 })).toBe(false);
    expect(isOwnAction({ thanksGiven: 1 })).toBe(true);
    expect(isOwnAction({ messages: 0 })).toBe(false);
  });
});
