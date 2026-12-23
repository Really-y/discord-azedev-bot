import { describe, expect, it } from "vitest";
import { advanceStreak, needsActionToday, visibleStreak } from "../src/domain/streak.js";
import type { StreakState } from "../src/domain/streak.js";
import { QUESTS, QUEST_SLOTS, pickQuest, pickQuests, questFit } from "../src/domain/quests.js";
import { isMeaningful } from "../src/domain/messageQuality.js";
import { isOwnAction } from "../src/domain/metrics.js";
import { addDays } from "../src/utils/time.js";

const state = (over: Partial<StreakState> = {}): StreakState => ({
  currentStreak: 5,
  longestStreak: 9,
  lastStreakDay: "2026-07-10",
  streakFreezes: 1,
  ...over,
});

describe("streak", () => {
  it("starts, extends once per day, and ignores clock skew", () => {
    const first = advanceStreak(state({ currentStreak: 0, longestStreak: 0, lastStreakDay: null }), "2026-07-10");
    expect(first).toMatchObject({ outcome: "started", state: { currentStreak: 1, longestStreak: 1 } });
    expect(advanceStreak(state(), "2026-07-10").outcome).toBe("unchanged");
    expect(advanceStreak(state(), "2026-07-09").outcome).toBe("unchanged");
    expect(advanceStreak(state(), "2026-07-11")).toMatchObject({ outcome: "extended", state: { currentStreak: 6 } });
  });

  it("spends a freeze for each missed day, or restarts when there are too few", () => {
    const saved = advanceStreak(state(), "2026-07-12");
    expect(saved).toMatchObject({ outcome: "saved", freezesUsed: 1, state: { currentStreak: 6, streakFreezes: 0 } });
    const restarted = advanceStreak(state(), "2026-07-13");
    expect(restarted).toMatchObject({
      outcome: "restarted",
      freezesUsed: 0,
      state: { currentStreak: 1, longestStreak: 9, streakFreezes: 1 },
    });
  });

  it("earns a freeze every seven days up to the maximum", () => {
    const seventh = advanceStreak(state({ currentStreak: 6 }), "2026-07-11");
    expect(seventh).toMatchObject({ freezeEarned: true, milestone: 7, state: { streakFreezes: 2 } });
    const full = advanceStreak(state({ currentStreak: 13, streakFreezes: 2 }), "2026-07-11");
    expect(full).toMatchObject({ freezeEarned: false, milestone: 14, state: { streakFreezes: 2 } });
  });

  it("displays a streak only while it can still be continued", () => {
    expect(visibleStreak(state(), "2026-07-12")).toBe(5);
    expect(visibleStreak(state(), "2026-07-13")).toBe(0);
    expect(needsActionToday(state(), "2026-07-11")).toBe(true);
    expect(needsActionToday(state(), "2026-07-10")).toBe(false);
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
    expect(seen.get("thank_1")!).toBeGreaterThan(seen.get("reach_3")! * 2);
  });

  const everyDay = (fit: Parameters<typeof questFit>[0]) =>
    Array.from({ length: 300 }, (_, i) =>
      pickQuests(`42:${addDays("2026-01-01", i)}`, QUEST_SLOTS, null, questFit(fit)));
  const busy = { hasDailyQuestion: true, hasNewcomers: true, voiceInUse: true, isNewcomer: false, yesterday: [] };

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
      new Set(["say_hi", "react_3", "two_channels", "reply_2", "thank_1", "answer_daily"]),
    );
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
  it("does not treat being thanked as the member's own action", () => {
    expect(isOwnAction({ thanksReceived: 1 })).toBe(false);
    expect(isOwnAction({ thanksGiven: 1 })).toBe(true);
    expect(isOwnAction({ messages: 0 })).toBe(false);
  });
});
