import { describe, expect, it } from "vitest";
import {
  levelFromXp,
  levelProgress,
  nextRoleMilestone,
  progressBar,
  xpForLevel,
} from "../src/services/gamification";
import { buildGroups, pairKey, pairsOfGroup } from "../src/services/roulette";
import { assignRanks, viewerPosition } from "../src/services/leaderboard";
import { cleanQuestion } from "../src/services/ai";
import { formatDayKey, localDayKey } from "../src/utils/time";
import { XP_VALUES } from "../src/utils/constants";

describe("levels", () => {
  it("matches the documented formula", () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(99)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
    expect(levelFromXp(1600)).toBe(5);
    expect(xpForLevel(5)).toBe(1600);
  });

  it("first level-up is reachable on day one (~20 messages)", () => {
    expect(xpForLevel(2) / XP_VALUES.message).toBeLessThanOrEqual(20);
  });

  it("reports progress within the current level", () => {
    const p = levelProgress(150);
    expect(p).toEqual({ level: 2, current: 50, needed: 300, remaining: 250 });
  });

  it("draws a bounded progress bar", () => {
    expect(progressBar(0, 10, 4)).toBe("▱▱▱▱");
    expect(progressBar(5, 10, 4)).toBe("▰▰▱▱");
    expect(progressBar(50, 10, 4)).toBe("▰▰▰▰");
  });

  it("finds the next role milestone", () => {
    expect(nextRoleMilestone(1)).toEqual({ key: "activ", level: 5 });
    expect(nextRoleMilestone(5)).toEqual({ key: "veteran", level: 10 });
    expect(nextRoleMilestone(25)).toBeNull();
  });
});

describe("coffee roulette grouping", () => {
  const identity = (a: string[]) => [...a];

  it("needs at least two people", () => {
    expect(buildGroups(["a"], new Set(), identity)).toEqual([]);
  });

  it("puts the odd person into a trio instead of leaving them alone", () => {
    const groups = buildGroups(["a", "b", "c"], new Set(), identity);
    expect(groups).toEqual([["a", "b", "c"]]);
    expect(pairsOfGroup(groups[0])).toHaveLength(3);
  });

  it("avoids repeating recent pairs when possible", () => {
    const recent = new Set([pairKey("a", "b"), pairKey("c", "d")]);
    const groups = buildGroups(["a", "b", "c", "d"], recent, identity);
    for (const g of groups) expect(recent.has(pairKey(g[0], g[1]))).toBe(false);
  });

  it("still pairs people when every option is a repeat", () => {
    const groups = buildGroups(["a", "b"], new Set([pairKey("a", "b")]), identity);
    expect(groups).toEqual([["a", "b"]]);
  });

  it("includes every person exactly once", () => {
    const ids = Array.from({ length: 11 }, (_, i) => `u${i}`);
    const flat = buildGroups(ids, new Set()).flat().sort();
    expect(flat).toEqual([...ids].sort());
  });
});

describe("leaderboard ranking", () => {
  it("gives tied scores the same rank", () => {
    const ranked = assignRanks([{ points: 30 }, { points: 20 }, { points: 20 }, { points: 5 }]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
  });

  it("tells the viewer how far the next rank is", () => {
    const ranking = assignRanks([
      { discordId: "a", points: 30, level: 1 },
      { discordId: "b", points: 20, level: 1 },
      { discordId: "c", points: 20, level: 1 },
    ]);
    expect(viewerPosition(ranking, "c")).toEqual({ rank: 2, points: 20, gapToNext: 11 });
    expect(viewerPosition(ranking, "a")).toEqual({ rank: 1, points: 30, gapToNext: null });
    expect(viewerPosition(ranking, "zzz")).toEqual({ rank: null, points: 0, gapToNext: null });
  });
});

describe("time", () => {
  it("uses the configured timezone's calendar day", () => {
    // 21:30 UTC on Dec 20 is already Dec 21 in Baku (UTC+4).
    const key = localDayKey(new Date("2026-12-20T21:30:00Z"), "Asia/Baku");
    expect(key.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(formatDayKey(key)).toBe("21.12.2026");
  });
});

describe("AI output cleanup", () => {
  it("strips quotes and prefixes", () => {
    expect(cleanQuestion('Sual: "Kod review-da nəyə ən çox diqqət edirsən?"')).toBe(
      "Kod review-da nəyə ən çox diqqət edirsən?",
    );
  });
});
