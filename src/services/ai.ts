import { GoogleGenAI } from "@google/genai";
import { Groq } from "groq-sdk";
import { logger } from "../utils/logger";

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

const GEMINI_MODEL = "gemini-2.5-flash";
const GROQ_MODEL = "llama-3.1-8b-instant";
const GEMINI_TIMEOUT_MS = 15_000;
const GROQ_TIMEOUT_MS = 10_000;

const SYSTEM_PROMPT_BASE = [
  "Respond in Azerbaijani (Latin script) only.",
  "Tone: warm but direct, realistic, professional. Talk like an experienced colleague, not a coach.",
  "Avoid motivational clichés, toxic positivity, and generic encouragement.",
  "Keep responses concise and substantive.",
].join("\n");

const DAILY_QUESTION_INSTRUCTIONS = [
  "Generate ONE discussion question for a community of software developers and startup founders.",
  "Good questions are easy to start answering but invite real experience and opinions:",
  "- anyone from a junior to a founder can answer from their own experience",
  "- ask about a concrete situation, trade-off, or mistake — not abstract trivia",
  "- there is no single correct answer, so nobody is afraid of being wrong",
  "- at most 2 sentences",
  "Output ONLY the question text: no preamble, no quotes, no answer, no numbering.",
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
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function callGemini(prompt: string): Promise<string> {
  const response = await withTimeout(
    getGeminiClient().models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: { systemInstruction: SYSTEM_PROMPT_BASE, temperature: 0.9 },
    }),
    GEMINI_TIMEOUT_MS,
  );
  const text = response.text;
  if (!text) throw new Error("Gemini returned empty response");
  return text.trim();
}

async function tryGemini(prompt: string): Promise<string> {
  try {
    return await callGemini(prompt);
  } catch (error) {
    logger.warn("Gemini failed, retrying once", {
      error: error instanceof Error ? error.message : String(error),
    });
    return callGemini(prompt);
  }
}

async function tryGroq(prompt: string): Promise<string> {
  const response = await withTimeout(
    getGroqClient().chat.completions.create({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT_BASE },
        { role: "user", content: prompt },
      ],
      temperature: 0.9,
      max_tokens: 256,
    }),
    GROQ_TIMEOUT_MS,
  );
  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("Groq returned empty response");
  return text.trim();
}

async function generate(prompt: string): Promise<string | null> {
  try {
    return await tryGemini(prompt);
  } catch (geminiError) {
    logger.warn("Gemini failed, falling back to Groq", {
      error: geminiError instanceof Error ? geminiError.message : String(geminiError),
    });
    try {
      return await tryGroq(prompt);
    } catch (groqError) {
      logger.error("Both AI providers failed", {
        gemini: geminiError instanceof Error ? geminiError.message : String(geminiError),
        groq: groqError instanceof Error ? groqError.message : String(groqError),
      });
      return null;
    }
  }
}

/** Strips wrapping quotes / "Sual:" prefixes models sometimes add. */
export function cleanQuestion(raw: string): string {
  return raw
    .replace(/^\s*(sual|question)\s*[:：-]\s*/i, "")
    .replace(/^["'“”«»*]+|["'“”«»*]+$/g, "")
    .trim();
}

export async function generateDailyQuestion(recentQuestions: string[] = []): Promise<string | null> {
  const avoid =
    recentQuestions.length > 0
      ? `\nDo NOT repeat or closely paraphrase any of these recent questions:\n${recentQuestions
          .map((q) => `- ${q}`)
          .join("\n")}`
      : "";
  const raw = await generate(DAILY_QUESTION_INSTRUCTIONS + avoid);
  if (!raw) return null;
  const cleaned = cleanQuestion(raw);
  return cleaned.length >= 10 && cleaned.length <= 400 ? cleaned : null;
}
