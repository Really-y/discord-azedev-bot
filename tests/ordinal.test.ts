import { expect, it } from "vitest";
import { ordinalSuffix } from "../src/i18n/ordinal.js";

it("follows the last vowel of the spoken number", () => {
  const expected: Record<string, number[]> = {
    "-ci": [1, 2, 5, 7, 8, 11, 20, 50, 70, 80, 1000],
    "-cü": [3, 4, 13, 24, 100, 300],
    "-cı": [0, 6, 16, 40, 60, 90],
    "-cu": [9, 10, 19, 30, 110],
  };
  for (const [suffix, numbers] of Object.entries(expected)) {
    for (const value of numbers) expect(ordinalSuffix(value)).toBe(suffix);
  }
});
