import { GoogleGenAI } from "@google/genai";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export function structureModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function researchModel(): string {
  return process.env.GEMINI_RESEARCH_MODEL?.trim() || structureModel();
}

let client: GoogleGenAI | null = null;

export class MissingKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not set. Add it to .env.local to enable live generation.");
    this.name = "MissingKeyError";
  }
}

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function gemini(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new MissingKeyError();
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

/** Turn SDK/network errors into short, user-safe messages (never echoes keys). */
export function describeGeminiError(e: unknown): string {
  if (e instanceof MissingKeyError) return e.message;
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError")) return "The model call timed out.";
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) return "Gemini quota or rate limit reached. Try again later.";
  if (/search|grounding/i.test(msg) && /free|tier|not (available|supported)/i.test(msg))
    return "Google Search grounding isn't available for this key/model (Gemini 3+ grounding requires a paid tier).";
  if (/API key|PERMISSION_DENIED|401|403/i.test(msg)) return "Gemini rejected the API key.";
  if (/not found|404/i.test(msg) && /model/i.test(msg)) return "The configured GEMINI_MODEL was not found.";
  return msg.replace(/key=[^&\s]+/gi, "key=***").slice(0, 300);
}
