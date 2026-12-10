import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_FAST_MODEL = "gemini-3.5-flash-lite";

const DEPRECATED_MODEL_RE = /^(?:gemini-1\.5|gemini-2\.0|gemini-2\.5|gemini-pro$)/i;

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (configured && !DEPRECATED_MODEL_RE.test(configured)) {
    return configured;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function getGeminiFastModel(): string {
  const configured = process.env.GEMINI_FAST_MODEL?.trim();
  if (configured && !DEPRECATED_MODEL_RE.test(configured)) {
    return configured;
  }
  return DEFAULT_GEMINI_FAST_MODEL;
}

export const GEMINI_MODEL = getGeminiModel();

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function hasGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== "MY_GEMINI_API_KEY" && key.length > 10);
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!hasGeminiApiKey()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Gemini timeout after ${timeoutMs}ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
