import { GoogleGenAI } from "@google/genai";
import { Groq } from "groq-sdk";
import { logger } from "../utils/logger.js";
import type { Lang } from "../i18n/translate.js";

export class AIServiceError extends Error {
  constructor(
    message: string,
    public readonly provider: "gemini" | "groq",
    public readonly originalError: unknown,
  ) {
    super(message);
    this.name = "AIServiceError";
  }
}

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
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new AIServiceError("GEMINI_API_KEY missing", "gemini", null);
    geminiClient = new GoogleGenAI({ apiKey });
  }
  return geminiClient;
}

function getGroqClient(): Groq {
  if (!groqClient) {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) throw new AIServiceError("GROQ_API_KEY missing", "groq", null);
    groqClient = new Groq({ apiKey });
  }
  return groqClient;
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
 * Generates text, trying Gemini twice and then Groq. Returns null when every
 * provider fails, so callers must have a fallback.
 *
 * Never pass member names, IDs or message text in `prompt`: Discord's developer
 * policy and the bot's own privacy promise both rule it out.
 */
export async function generateText(
  prompt: string,
  lang: Lang,
): Promise<string | null> {
  const attempts = [
    { provider: "gemini", call: callGemini },
    { provider: "gemini", call: callGemini },
    { provider: "groq", call: callGroq },
  ];
  for (const { provider, call } of attempts) {
    try {
      return await call(prompt, lang);
    } catch (error) {
      logger.warn(`AI provider ${provider} failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  logger.error("All AI providers failed");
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
