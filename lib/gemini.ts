import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI } from "@google/genai";

/** Stage 3 (JSON mode, no tools): cheapest stable Flash-family model. */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/**
 * Stage 1 (Search grounding): Gemini 3+ grounding is paid-only (429 on free keys), while
 * gemini-2.5-flash-lite still includes free grounded requests (500/day). Verified 2026-12-08.
 */
export const DEFAULT_RESEARCH_MODEL = "gemini-2.5-flash-lite";
/** Tried in order when the research model's daily quota is spent (each model has its own quota). */
export const RESEARCH_FALLBACKS = ["gemini-2.5-flash", "gemini-flash-latest"];

export function structureModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function researchModel(): string {
  return process.env.GEMINI_RESEARCH_MODEL?.trim() || DEFAULT_RESEARCH_MODEL;
}

let client: GoogleGenAI | null = null;

export class MissingKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not set. Add it to .env.local to enable live generation.");
    this.name = "MissingKeyError";
  }
}

/**
 * A visitor's own key for one request (the "use your own key" fallback when the shared quota is
 * spent). It lives only in this async context: never stored, cached, logged or sent to the client.
 */
const requestKey = new AsyncLocalStorage<string>();

/** Loose shape check for a pasted Gemini API key (Google keys are ~39 URL-safe characters). */
export function isPlausibleGeminiKey(k: string): boolean {
  return /^[A-Za-z0-9_-]{30,64}$/.test(k);
}

export function withGeminiKey<T>(key: string | undefined, fn: () => Promise<T>): Promise<T> {
  return key ? requestKey.run(key, fn) : fn();
}

export function hasGeminiKey(): boolean {
  return Boolean(requestKey.getStore() || process.env.GEMINI_API_KEY?.trim());
}

export function gemini(): GoogleGenAI {
  const own = requestKey.getStore();
  if (own) return new GoogleGenAI({ apiKey: own, apiVersion: "v1beta" });
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new MissingKeyError();
  // v1beta: the v1 endpoint rejects the googleSearch tool on 2.5 models.
  client ??= new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  return client;
}

/** Every research model refused with a quota error, so retrying within the day won't help. */
export class AllModelsExhaustedError extends Error {
  constructor(models: string[]) {
    super(
      `Every research model (${models.join(", ")}) has used its daily Gemini free-tier quota for Google Search. It resets at midnight Pacific time. Curated and cached guides still work.`,
    );
    this.name = "AllModelsExhaustedError";
  }
}

/** True for errors worth retrying: per-minute quota (429) and overload (503). */
export function isTransient(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /\b(429|503)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand/i.test(msg) && !/per day|PerDay/i.test(msg);
}

function retryDelayMs(e: unknown, attempt: number): number {
  const msg = e instanceof Error ? e.message : String(e);
  const s = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/)?.[1];
  return s ? Math.ceil(Number(s) * 1000) + 250 : [2_000, 5_000, 10_000][attempt] ?? 10_000;
}

/**
 * Run a Gemini call with up to `maxRetries` retries on transient errors, never past `deadline`
 * (epoch ms). `fn` receives the ms left so it can size its own AbortSignal.
 */
export async function withRetry<T>(fn: (msLeft: number) => Promise<T>, deadline: number, maxRetries = 2): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(deadline - Date.now());
    } catch (e) {
      const wait = retryDelayMs(e, attempt);
      if (attempt >= maxRetries || !isTransient(e) || Date.now() + wait + 5_000 > deadline) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/** Turn SDK/network errors into short, user-safe messages (never echoes keys). */
export function describeGeminiError(e: unknown): string {
  if (e instanceof MissingKeyError) return e.message;
  const msg = e instanceof Error ? e.message : String(e);
  // PipelineError messages were already described; don't re-classify them.
  if (e instanceof Error && (e.name === "PipelineError" || e.name === "AllModelsExhaustedError")) return msg;
  if (e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError")) return "The model call timed out.";
  if (/PerDay/i.test(msg)) {
    const limit = msg.match(/"quotaValue"\s*:\s*"(\d+)"/)?.[1];
    const secs = Number(msg.match(/"retryDelay"\s*:\s*"(\d+)/)?.[1] ?? 0);
    return `The daily Gemini free-tier quota${limit ? ` (${limit} requests per model)` : ""} is used up${secs ? `; it resets in about ${Math.ceil(secs / 3600)} h` : ""}. Curated and cached guides still work.`;
  }
  if (/503|UNAVAILABLE|high demand/i.test(msg)) return "Gemini is overloaded right now (503). Try again in a minute.";
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) return "Gemini rate limit reached. Try again in a minute.";
  if (/search|grounding/i.test(msg) && /free|tier|not (available|supported)/i.test(msg))
    return "Google Search grounding isn't available for this key/model (Gemini 3+ grounding requires a paid tier).";
  if (/API key|PERMISSION_DENIED|401|403/i.test(msg)) return "Gemini rejected the API key.";
  if (/not found|404/i.test(msg) && /model/i.test(msg)) return "The configured GEMINI_MODEL was not found.";
  return msg.replace(/key=[^&\s]+/gi, "key=***").slice(0, 300);
}
