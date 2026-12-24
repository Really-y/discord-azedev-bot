import { GoogleGenAI } from "@google/genai";
import { Groq } from "groq-sdk";
import { logger } from "../utils/logger.js";
import type { Lang } from "../i18n/translate.js";
import { errorText } from "../utils/errorText.js";

const GEMINI_TIMEOUT_MS = 15_000;
const GROQ_TIMEOUT_MS = 10_000;

// Overridable because both providers retire models regularly.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GROQ_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

// Reasoning models spend part of this budget before they write the answer.
const MAX_OUTPUT_TOKENS = 1500;

function systemPrompt(lang: Lang): string {
  return [
    lang === "az"
      ? "Respond in natural, grammatically correct Azerbaijani (Latin script) only. Do not mix in Turkish words"
      : "Respond in English only",
    "Tone: professional, realistic, direct",
    "Avoid motivational clichés, toxic positivity, and generic encouragement",
    "Keep responses concise and substantive",
  ].join("\n");
}

const DAILY_QUESTION_RULES = [
  "Generate a discussion question for a Discord community of developers and startup people",
  "Anyone from a beginner to a senior must be able to answer from their own experience in one or two sentences",
  "It should invite different opinions, not have one correct answer",
  "Do NOT include an answer — only the question",
  "One question only, at most 40 words, no preamble, no quotation marks",
].join("\n");

let geminiClient: GoogleGenAI | null = null;
let groqClient: Groq | null = null;

function getGeminiClient(): GoogleGenAI {
  geminiClient ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return geminiClient;
}

function getGroqClient(): Groq {
  groqClient ??= new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

/** Without a key there is nobody to ask, so nothing should offer it. */
export function hasAi(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
}

let lastDelivered: boolean | null = null;

/** For admins: a wrong key or a retired model otherwise shows only in the log. */
export function aiStatus(): "off" | "unused" | "works" | "failing" {
  if (!hasAi()) return "off";
  if (lastDelivered === null) return "unused";
  return lastDelivered ? "works" : "failing";
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function callGemini(prompt: string, lang: Lang): Promise<string> {
  const response = await withTimeout(
    getGeminiClient().models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: { systemInstruction: systemPrompt(lang), temperature: 0.8 },
    }),
    GEMINI_TIMEOUT_MS,
  );
  const text = response.text?.trim();
  if (!text) throw new Error("Gemini returned empty response");
  return text;
}

async function callGroq(prompt: string, lang: Lang): Promise<string> {
  const response = await withTimeout(
    getGroqClient().chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt(lang) },
        { role: "user", content: prompt },
      ],
      temperature: 0.8,
      max_tokens: MAX_OUTPUT_TOKENS,
    }),
    GROQ_TIMEOUT_MS,
  );
  const text = response.choices[0]?.message?.content?.trim();
  if (!text) throw new Error("Groq returned empty response");
  return text;
}

/**
 * Generates text, trying Gemini twice and then Groq. Providers without a key
 * are skipped. Returns null when none delivers, so callers need a fallback.
 *
 * Never pass member names, IDs or message text in `prompt`: Discord's developer
 * policy and the bot's own privacy promise both rule it out.
 */
export async function generateText(
  prompt: string,
  lang: Lang,
): Promise<string | null> {
  const { GEMINI_API_KEY, GROQ_API_KEY } = process.env;
  const attempts = [
    { provider: "gemini", call: callGemini, key: GEMINI_API_KEY },
    { provider: "gemini", call: callGemini, key: GEMINI_API_KEY },
    { provider: "groq", call: callGroq, key: GROQ_API_KEY },
  ].filter(({ key }) => key);
  for (const { provider, call } of attempts) {
    try {
      const text = await call(prompt, lang);
      lastDelivered = true;
      return text;
    } catch (error) {
      logger.warn(`AI provider ${provider} failed`, {
        error: errorText(error),
      });
    }
  }
  if (attempts.length > 0) {
    lastDelivered = false;
    logger.error("All AI providers failed");
  }
  return null;
}

/** `recent` are earlier questions that the new one should not repeat. */
export async function generateDailyQuestion(
  lang: Lang,
  topic: string,
  recent: readonly string[] = [],
): Promise<string | null> {
  const parts = [DAILY_QUESTION_RULES, `Topic: ${topic}`];
  if (recent.length > 0) {
    parts.push(
      `Do not repeat or rephrase any of these:\n${recent.map((q) => `- ${q}`).join("\n")}`,
    );
  }
  return generateText(parts.join("\n\n"), lang);
}
