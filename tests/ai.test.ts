import { afterEach, beforeEach, expect, it, vi } from "vitest";

const generateContent = vi.fn();
const complete = vi.fn();
vi.mock("@google/genai", () => ({ GoogleGenAI: class { models = { generateContent }; } }));
vi.mock("groq-sdk", () => ({ Groq: class { chat = { completions: { create: complete } }; } }));

beforeEach(() => {
  vi.resetModules();
  generateContent.mockReset().mockRejectedValue(new Error("model retired"));
  complete.mockReset().mockRejectedValue(new Error("bad key"));
});
afterEach(() => vi.unstubAllEnvs());

const load = (gemini: string, groq: string) => {
  vi.stubEnv("GEMINI_API_KEY", gemini);
  vi.stubEnv("GROQ_API_KEY", groq);
  return import("../src/services/ai.js");
};

it("asks nobody without a key", async () => {
  const { aiStatus, generateText } = await load("", "");
  expect(await generateText("x", "az")).toBeNull();
  expect(generateContent).not.toHaveBeenCalled();
  expect(aiStatus()).toBe("off");
});

it("falls back from one provider to the other, and tells admins when none works", async () => {
  const { aiStatus, generateText } = await load("g", "q");
  expect(aiStatus()).toBe("unused");
  complete.mockResolvedValueOnce({ choices: [{ message: { content: " Salam " } }] });
  expect(await generateText("x", "az")).toBe("Salam");
  expect(generateContent).toHaveBeenCalledTimes(2);
  expect(aiStatus()).toBe("works");
  expect(await generateText("x", "az")).toBeNull();
  expect(aiStatus()).toBe("failing");
  generateContent.mockResolvedValueOnce({ text: "Sual?" });
  expect(await generateText("x", "az")).toBe("Sual?");
  expect(aiStatus()).toBe("works");
});
