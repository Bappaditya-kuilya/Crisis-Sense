import { ThinkingLevel, type GoogleGenAI } from "@google/genai";
import type { AgentTraceEntry } from "../../types/incident.ts";
import { withTimeout } from "../geminiClient.ts";
import { formatAgentRef, getAgentPromptVersion } from "../prompts/registry.ts";
import {
  EXTRACTOR_RESPONSE_SCHEMA,
  EXTRACTOR_SYSTEM_INSTRUCTION,
  ExtractorOutputSchema,
  buildExtractorPrompt,
  type ExtractorOutput,
} from "../prompts/v1/extractor.ts";
import {
  PRIORITIZER_RESPONSE_SCHEMA,
  PRIORITIZER_SYSTEM_INSTRUCTION,
  PrioritizerOutputSchema,
  buildPrioritizerPrompt,
  deterministicPrioritize,
  type PrioritizerOutput,
} from "../prompts/v1/prioritizer.ts";

export async function generateWithTransientRetry<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  try {
    return await withTimeout(fn(), timeoutMs);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (/503|UNAVAILABLE|temporarily|overloaded/i.test(msg)) {
      await new Promise((r) => setTimeout(r, 900));
      return await withTimeout(fn(), timeoutMs);
    }
    throw err;
  }
}

export async function runGeminiExtractorStage(params: {
  client: GoogleGenAI;
  model: string;
  maskedMessage: string;
}): Promise<{ extracted: ExtractorOutput; traceEntry: AgentTraceEntry }> {
  const startedAt = Date.now();
  const extRes = await generateWithTransientRetry(
    () =>
      params.client.models.generateContent({
        model: params.model,
        contents: buildExtractorPrompt(params.maskedMessage),
        config: {
          systemInstruction: EXTRACTOR_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: EXTRACTOR_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
    10000,
  );

  // Immediate strict Zod validation directly on raw Gemini Extractor JSON output
  const extractedJson: unknown = JSON.parse((extRes.text ?? "{}").trim());
  const extractedParsed = ExtractorOutputSchema.safeParse(extractedJson);
  if (!extractedParsed.success) {
    throw new Error(
      `Extractor output failed immediate Zod validation: ${extractedParsed.error.issues[0]?.message ?? "invalid schema"}`,
    );
  }
  const extracted = extractedParsed.data;

  return {
    extracted,
    traceEntry: {
      agent: "Extractor",
      version: getAgentPromptVersion("Extractor"),
      agent_ref: formatAgentRef("Extractor"),
      duration_ms: Math.max(1, Date.now() - startedAt),
      summary: `Model ${params.model} passed strict Zod validation (${extracted.language}; location=${extracted.location ?? "null"}, people=${extracted.people_count ?? "null"}, confidence=${Math.round(extracted.confidence * 100)}%).`,
    },
  };
}

export async function runGeminiPrioritizerStage(params: {
  client: GoogleGenAI;
  model: string;
  maskedMessage: string;
  extracted: ExtractorOutput;
  visualSummary: string | null;
  promptInjectionDetected: boolean;
}): Promise<{
  prioritized: PrioritizerOutput;
  source: "gemini" | "deterministic-fallback";
  durationMs: number;
}> {
  const startedAt = Date.now();
  try {
    const visionNote = params.visualSummary
      ? `\n\nVerified visual photo assessment (location NOT inferred from photo): ${params.visualSummary}`
      : "";
    const prioRes = await generateWithTransientRetry(
      () =>
        params.client.models.generateContent({
          model: params.model,
          contents: buildPrioritizerPrompt(params.maskedMessage, params.extracted) + visionNote,
          config: {
            systemInstruction: PRIORITIZER_SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: PRIORITIZER_RESPONSE_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      9000,
    );

    const prioJson: unknown = JSON.parse((prioRes.text ?? "{}").trim());
    const prioParsed = PrioritizerOutputSchema.safeParse(prioJson);
    if (!prioParsed.success) {
      throw new Error(
        `Prioritizer output failed immediate Zod validation: ${prioParsed.error.issues[0]?.message ?? "invalid schema"}`,
      );
    }

    return {
      prioritized: prioParsed.data,
      source: "gemini",
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  } catch {
    return {
      prioritized: deterministicPrioritize(
        params.maskedMessage,
        params.extracted,
        params.promptInjectionDetected,
      ),
      source: "deterministic-fallback",
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  }
}
