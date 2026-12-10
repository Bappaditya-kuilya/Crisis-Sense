import { ThinkingLevel, Type } from "@google/genai";
import {
  ExtractedIncidentSchema,
  type AgentTraceEntry,
  type ExtractedIncident,
} from "../types/incident.ts";
import { getGeminiClient, getGeminiModel, withTimeout } from "./geminiClient.ts";
import { resolveKnownCoordinates } from "./geoGazetteer.ts";
import { runSecurityGuard, type SecurityGuardResult } from "./security.ts";
import { runDeterministicFallback } from "./fallbackTriage.ts";
import { BoundedTtlCache, geminiCircuitBreaker } from "./circuitBreaker.ts";
import {
  EXTRACTOR_RESPONSE_SCHEMA,
  EXTRACTOR_SYSTEM_INSTRUCTION,
  ExtractorOutputSchema,
  buildExtractorPrompt,
  type ExtractorOutput,
} from "./prompts/v1/extractor.ts";
import {
  PRIORITIZER_RESPONSE_SCHEMA,
  PRIORITIZER_SYSTEM_INSTRUCTION,
  PrioritizerOutputSchema,
  buildPrioritizerPrompt,
  deterministicPrioritize,
  type PrioritizerOutput,
} from "./prompts/v1/prioritizer.ts";
import {
  evaluateDuplicateMerge,
  type DedupeCandidate,
  type DedupeDecision,
} from "./prompts/v1/deduper.ts";
import { buildSuggestedResources } from "./prompts/v1/planner.ts";
import { runAuditor } from "./prompts/v1/auditor.ts";
import {
  ACTIVE_PROMPT_RELEASE,
  formatAgentRef,
  getAgentPromptVersion,
} from "./prompts/registry.ts";

export interface PipelineRunResult {
  security: SecurityGuardResult;
  incident: ExtractedIncident & { headline: string };
  dedupe: DedupeDecision;
}

interface VisionHazardResult {
  visual_hazard_summary: string;
  observed_hazards: string[];
  severity_boost: "none" | "high" | "critical";
}

const VISION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    visual_hazard_summary: { type: Type.STRING },
    observed_hazards: { type: Type.ARRAY, items: { type: Type.STRING } },
    severity_boost: { type: Type.STRING, enum: ["none", "high", "critical"] },
  },
  required: ["visual_hazard_summary", "observed_hazards", "severity_boost"],
};

// 15-minute bounded triage cache (saves API quota on repeated Simulate Night replays)
const triageCache = new BoundedTtlCache<ExtractedIncident & { headline: string }>(
  15 * 60 * 1000,
  250
);

export function getTriageCacheStats() {
  return triageCache.stats();
}

export function clearTriageCache() {
  triageCache.clear();
}

function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase(),
    data: match[2],
  };
}

function fallbackVisionAssessment(imageLabel?: string): VisionHazardResult {
  const label = (imageLabel || "").toLowerCase();
  if (label.includes("flood") || label.includes("house") || label.includes("water")) {
    return {
      visual_hazard_summary:
        "Field photo attached (flooded residential structure). Visual damage requires human operator confirmation; GPS location never inferred from image.",
      observed_hazards: ["floodwater_inundation", "structure_at_risk"],
      severity_boost: "high",
    };
  }
  if (label.includes("ambulance") || label.includes("medical")) {
    return {
      visual_hazard_summary:
        "Field photo attached (medical / ambulance access road). Operator visual confirmation required; location strictly grounded in citizen text.",
      observed_hazards: ["medical_access_constraint"],
      severity_boost: "high",
    };
  }
  return {
    visual_hazard_summary:
      "Citizen field photo attached for operator review. Location strictly grounded in text; no GPS fabricated from photo.",
    observed_hazards: ["unverified_field_photo"],
    severity_boost: "none",
  };
}

async function generateWithTransientRetry<T>(
  fn: () => Promise<T>,
  timeoutMs: number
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

export async function runFiveAgentPipeline(params: {
  rawMessage: string;
  existingClusters: DedupeCandidate[];
  forceFallback?: boolean;
  imageDataUrl?: string;
  imageLabel?: string;
}): Promise<PipelineRunResult> {
  const secStart = Date.now();
  const security = runSecurityGuard(params.rawMessage);
  const secDuration = Math.max(1, Date.now() - secStart);
  const maskedMessage = security.sanitized_text;
  const activeModel = getGeminiModel();

  // Check 15-minute TTL cache when no image is attached and not forcing fallback
  const cacheKey = `${params.forceFallback ? "fb" : `ai:${activeModel}`}:${maskedMessage}`;
  if (!params.imageDataUrl) {
    const cached = triageCache.get(cacheKey);
    if (cached) {
      const cloned: ExtractedIncident & { headline: string } = {
        ...cached,
        audit: {
          ...cached.audit,
          cache_hit: true,
          agent_trace: [...cached.audit.agent_trace],
        },
        suggested_resources: cached.suggested_resources.map((r) => ({ ...r })),
        verification_reasons: [...cached.verification_reasons],
      };

      const cachedCoords = cloned.location ? resolveKnownCoordinates(cloned.location) : null;
      const dedupe = evaluateDuplicateMerge(
        {
          location: cloned.location,
          location_evidence: cloned.location_evidence,
          lat: cachedCoords?.lat ?? null,
          lng: cachedCoords?.lng ?? null,
          resources_needed: cloned.resources_needed,
          headline: cloned.headline,
          is_prank_or_spam: cloned.is_prank_or_spam,
        },
        params.existingClusters
      );

      return { security, incident: cloned, dedupe };
    }
  }

  const breakerAllowed = geminiCircuitBreaker.canRequest();
  const client = params.forceFallback || !breakerAllowed ? null : getGeminiClient();

  if (!client) {
    const fallbackReason = params.forceFallback
      ? "Fallback Mode enabled by operator"
      : !breakerAllowed
        ? "Circuit breaker open (temporary Gemini cooldown)"
        : "Gemini API key unavailable";

    const fallbackResult = runDeterministicFallback({
      maskedMessage,
      piiEntitiesMasked: security.pii_redacted_count,
      promptInjectionDetected: security.prompt_injection_detected,
      fallbackReason,
    });

    if (params.imageDataUrl) {
      const vis = fallbackVisionAssessment(params.imageLabel);
      fallbackResult.audit.visual_hazard_summary = vis.visual_hazard_summary;
      fallbackResult.audit.agent_trace.unshift({
        agent: "Vision",
        version: getAgentPromptVersion("Vision"),
        agent_ref: formatAgentRef("Vision"),
        duration_ms: 2,
        summary: vis.visual_hazard_summary,
      });
    }

    const dedupeStart = Date.now();
    const fbCoords = fallbackResult.location
      ? resolveKnownCoordinates(fallbackResult.location)
      : null;
    const dedupe = evaluateDuplicateMerge(
      {
        location: fallbackResult.location,
        location_evidence: fallbackResult.location_evidence,
        lat: fbCoords?.lat ?? null,
        lng: fbCoords?.lng ?? null,
        resources_needed: fallbackResult.resources_needed,
        headline: fallbackResult.headline,
        is_prank_or_spam: fallbackResult.is_prank_or_spam,
      },
      params.existingClusters
    );
    fallbackResult.audit.agent_trace.push({
      agent: "Deduper",
      version: getAgentPromptVersion("Deduper"),
      agent_ref: formatAgentRef("Deduper"),
      duration_ms: Math.max(1, Date.now() - dedupeStart),
      summary: dedupe.reason,
    });

    if (!params.imageDataUrl) {
      triageCache.set(cacheKey, fallbackResult);
    }

    return { security, incident: fallbackResult, dedupe };
  }

  const trace: AgentTraceEntry[] = [
    {
      agent: "SecurityGuard",
      version: getAgentPromptVersion("SecurityGuard"),
      agent_ref: formatAgentRef("SecurityGuard"),
      duration_ms: secDuration,
      summary: security.prompt_injection_detected
        ? `Injection blocked; ${security.pii_redacted_count} PII entity(s) masked.`
        : `Sanitized citizen input; ${security.pii_redacted_count} PII entity(s) masked.`,
    },
  ];
  let visualSummary: string | null = null;
  let visionSeverityBoost: "none" | "high" | "critical" = "none";

  try {
    // Optional Multimodal Agent: Gemini Vision Field Photo Hazard Inspector
    if (params.imageDataUrl) {
      const parsedImg = parseImageDataUrl(params.imageDataUrl);
      if (parsedImg) {
        const tv = Date.now();
        try {
          const visRes = await generateWithTransientRetry(
            () =>
              client.models.generateContent({
                model: activeModel,
                contents: {
                  parts: [
                    { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } },
                    {
                      text:
                        "Inspect this disaster field photo for emergency triage. Describe ONLY visible physical hazards (water depth, structural collapse, fire/smoke, stranded people, blocked road). NEVER guess or fabricate any city, district, or street name from the image.",
                    },
                  ],
                },
                config: {
                  systemInstruction:
                    "You are the CrisisSense Vision Hazard Agent. Output strictly grounded visual observations in JSON. Never infer geographic locations from images.",
                  responseMimeType: "application/json",
                  responseSchema: VISION_RESPONSE_SCHEMA,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              }),
            9000
          );
          const visParsed = JSON.parse((visRes.text ?? "{}").trim()) as VisionHazardResult;
          visualSummary = (visParsed.visual_hazard_summary || "").slice(0, 280) || null;
          visionSeverityBoost = visParsed.severity_boost || "none";
          trace.push({
            agent: "Vision",
            version: getAgentPromptVersion("Vision"),
            agent_ref: formatAgentRef("Vision"),
            duration_ms: Math.max(1, Date.now() - tv),
            summary: visualSummary
              ? `Gemini Vision verified photo: ${visualSummary}`
              : "Photo processed; no acute visual hazards detected.",
          });
        } catch {
          const fbVis = fallbackVisionAssessment(params.imageLabel);
          visualSummary = fbVis.visual_hazard_summary;
          visionSeverityBoost = fbVis.severity_boost;
          trace.push({
            agent: "Vision",
            version: getAgentPromptVersion("Vision"),
            agent_ref: formatAgentRef("Vision"),
            duration_ms: Math.max(1, Date.now() - tv),
            summary: fbVis.visual_hazard_summary,
          });
        }
      }
    }

    // Agent 1: Extractor (Gemini structured JSON)
    const t1 = Date.now();
    const extRes = await generateWithTransientRetry(
      () =>
        client.models.generateContent({
          model: activeModel,
          contents: buildExtractorPrompt(maskedMessage),
          config: {
            systemInstruction: EXTRACTOR_SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: EXTRACTOR_RESPONSE_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      10000
    );

    geminiCircuitBreaker.recordSuccess();

    // Immediate strict Zod validation directly on raw Gemini Extractor JSON output
    const extractedJson: unknown = JSON.parse((extRes.text ?? "{}").trim());
    const extractedParsed = ExtractorOutputSchema.safeParse(extractedJson);
    if (!extractedParsed.success) {
      throw new Error(
        `Extractor output failed immediate Zod validation: ${extractedParsed.error.issues[0]?.message ?? "invalid schema"}`
      );
    }
    const extracted: ExtractorOutput = extractedParsed.data;

    trace.push({
      agent: "Extractor",
      version: getAgentPromptVersion("Extractor"),
      agent_ref: formatAgentRef("Extractor"),
      duration_ms: Math.max(1, Date.now() - t1),
      summary: `Model ${activeModel} passed strict Zod validation (${extracted.language}; location=${extracted.location ?? "null"}, people=${extracted.people_count ?? "null"}, confidence=${Math.round(extracted.confidence * 100)}%).`,
    });

    // Stage 2: Prioritizer (Gemini structured JSON with immediate Zod validation & deterministic fallback)
    const t2 = Date.now();
    let prioritized: PrioritizerOutput;
    let prioritizerSource: "gemini" | "deterministic-fallback" = "gemini";
    try {
      const visionNote = visualSummary
        ? `\n\nVerified visual photo assessment (location NOT inferred from photo): ${visualSummary}`
        : "";
      const prioRes = await generateWithTransientRetry(
        () =>
          client.models.generateContent({
            model: activeModel,
            contents: buildPrioritizerPrompt(maskedMessage, extracted) + visionNote,
            config: {
              systemInstruction: PRIORITIZER_SYSTEM_INSTRUCTION,
              responseMimeType: "application/json",
              responseSchema: PRIORITIZER_RESPONSE_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        9000
      );
      const prioJson: unknown = JSON.parse((prioRes.text ?? "{}").trim());
      const prioParsed = PrioritizerOutputSchema.safeParse(prioJson);
      if (!prioParsed.success) {
        throw new Error(
          `Prioritizer output failed immediate Zod validation: ${prioParsed.error.issues[0]?.message ?? "invalid schema"}`
        );
      }
      prioritized = prioParsed.data;
    } catch {
      prioritizerSource = "deterministic-fallback";
      prioritized = deterministicPrioritize(
        maskedMessage,
        extracted,
        security.prompt_injection_detected
      );
    }

    // Apply conservative visual severity floor if Vision confirmed acute life hazard (never overrides prank/injection)
    if (
      !extracted.is_prank_or_spam &&
      !security.prompt_injection_detected &&
      visionSeverityBoost === "critical" &&
      prioritized.urgency !== "Critical"
    ) {
      prioritized = {
        urgency: "Critical",
        priority_score: Math.max(prioritized.priority_score, 88),
        reason: `${prioritized.reason} Visual photo evidence confirmed severe hazard.`.slice(0, 310),
      };
    } else if (
      !extracted.is_prank_or_spam &&
      !security.prompt_injection_detected &&
      visionSeverityBoost === "high" &&
      (prioritized.urgency === "Low" || prioritized.urgency === "Medium")
    ) {
      prioritized = {
        urgency: "High",
        priority_score: Math.max(prioritized.priority_score, 72),
        reason: `${prioritized.reason} Attached field photo shows elevated hazard.`.slice(0, 310),
      };
    }

    trace.push({
      agent: "Prioritizer",
      version: getAgentPromptVersion("Prioritizer"),
      agent_ref: formatAgentRef("Prioritizer"),
      duration_ms: Math.max(1, Date.now() - t2),
      summary: `Assigned ${prioritized.urgency} (score ${prioritized.priority_score}/100 via ${prioritizerSource}).`,
    });

    // Deterministic Auditor runs BEFORE Deduper so ungrounded locations are scrubbed before merging
    const t5 = Date.now();
    const audited = runAuditor({
      maskedMessage,
      extracted,
      prioritized,
      promptInjectionDetected: security.prompt_injection_detected,
      pipelineMode: "gemini-multi-agent",
    });

    // Deterministic Deduper (spatial Haversine <= 1.5 km & 90-minute gate on audited coordinates)
    const t3 = Date.now();
    const auditedCoords = audited.cleaned.location
      ? resolveKnownCoordinates(audited.cleaned.location)
      : null;
    const dedupe = evaluateDuplicateMerge(
      {
        location: audited.cleaned.location,
        location_evidence: audited.cleaned.location_evidence,
        lat: auditedCoords?.lat ?? null,
        lng: auditedCoords?.lng ?? null,
        resources_needed: audited.cleaned.resources_needed,
        headline: audited.cleaned.headline,
        is_prank_or_spam: audited.cleaned.is_prank_or_spam,
      },
      params.existingClusters
    );
    trace.push({
      agent: "Deduper",
      version: getAgentPromptVersion("Deduper"),
      agent_ref: formatAgentRef("Deduper"),
      duration_ms: Math.max(1, Date.now() - t3),
      summary: dedupe.reason,
    });

    // Deterministic Planner (suggestion-only resource ranking)
    const t4 = Date.now();
    const suggested_resources = buildSuggestedResources(
      audited.cleaned,
      audited.urgency,
      maskedMessage
    );
    trace.push({
      agent: "Planner",
      version: getAgentPromptVersion("Planner"),
      agent_ref: formatAgentRef("Planner"),
      duration_ms: Math.max(1, Date.now() - t4),
      summary: `Ranked ${suggested_resources.length} resource suggestion(s) (human approval required).`,
    });

    const safetyGuardNote = audited.life_safety_floor_applied
      ? " Deterministic life-safety floor enforced."
      : audited.suspicion_ceiling_applied
        ? " Suspicion ceiling applied (no independent danger evidence)."
        : "";
    trace.push({
      agent: "Auditor",
      version: getAgentPromptVersion("Auditor"),
      agent_ref: formatAgentRef("Auditor"),
      duration_ms: Math.max(1, Date.now() - t5),
      summary: audited.hallucination_detected
        ? `Ungrounded claim scrubbed (${audited.scrubbed_fields.join(", ")}).${safetyGuardNote} Routed to verification.`
        : audited.needs_human_verification
          ? `Strict verbatim grounding verified.${safetyGuardNote} Flagged for operator review: ${audited.verification_reasons[0]}.`
          : `All extracted fields grounded verbatim in citizen message.${safetyGuardNote}`,
    });

    const validated = ExtractedIncidentSchema.parse({
      language: audited.cleaned.language,
      location: audited.cleaned.location,
      location_evidence: audited.cleaned.location_evidence,
      people_count: audited.cleaned.people_count,
      injuries: audited.cleaned.injuries,
      resources_needed: audited.cleaned.resources_needed,
      urgency: audited.urgency,
      priority_score: audited.priority_score,
      confidence: Number(audited.cleaned.confidence.toFixed(2)),
      reason: audited.reason,
      is_prank_or_spam: audited.cleaned.is_prank_or_spam,
      needs_human_verification: audited.needs_human_verification,
      verification_reasons: audited.verification_reasons,
      suggested_resources,
      audit: {
        hallucination_detected: audited.hallucination_detected,
        scrubbed_fields: audited.scrubbed_fields,
        prompt_injection_detected: security.prompt_injection_detected,
        pii_entities_masked: security.pii_redacted_count,
        pipeline_mode: "gemini-multi-agent",
        prompt_version: ACTIVE_PROMPT_RELEASE,
        cache_hit: false,
        visual_hazard_summary: visualSummary,
        agent_trace: trace,
      },
    });

    const finalIncident = {
      ...validated,
      headline: audited.cleaned.headline,
    };

    if (!params.imageDataUrl) {
      triageCache.set(cacheKey, finalIncident);
    }

    return {
      security,
      incident: finalIncident,
      dedupe,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gemini request failed";
    const is429 = /429|resource_exhausted|quota|rate limit/i.test(errMsg);
    geminiCircuitBreaker.recordFailure(Date.now(), is429);

    const fallbackResult = runDeterministicFallback({
      maskedMessage,
      piiEntitiesMasked: security.pii_redacted_count,
      promptInjectionDetected: security.prompt_injection_detected,
      fallbackReason: is429 ? "HTTP 429 rate limit — switched to fallback" : errMsg.slice(0, 90),
    });

    if (params.imageDataUrl) {
      const vis = fallbackVisionAssessment(params.imageLabel);
      fallbackResult.audit.visual_hazard_summary = vis.visual_hazard_summary;
      fallbackResult.audit.agent_trace.unshift({
        agent: "Vision",
        version: getAgentPromptVersion("Vision"),
        agent_ref: formatAgentRef("Vision"),
        duration_ms: 2,
        summary: vis.visual_hazard_summary,
      });
    }

    const catchFbCoords = fallbackResult.location
      ? resolveKnownCoordinates(fallbackResult.location)
      : null;
    const dedupe = evaluateDuplicateMerge(
      {
        location: fallbackResult.location,
        location_evidence: fallbackResult.location_evidence,
        lat: catchFbCoords?.lat ?? null,
        lng: catchFbCoords?.lng ?? null,
        resources_needed: fallbackResult.resources_needed,
        headline: fallbackResult.headline,
        is_prank_or_spam: fallbackResult.is_prank_or_spam,
      },
      params.existingClusters
    );
    fallbackResult.audit.agent_trace.push({
      agent: "Deduper",
      version: getAgentPromptVersion("Deduper"),
      agent_ref: formatAgentRef("Deduper"),
      duration_ms: 1,
      summary: dedupe.reason,
    });

    return { security, incident: fallbackResult, dedupe };
  }
}
