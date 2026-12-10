import {
  ExtractedIncidentSchema,
  type AgentTraceEntry,
  type ExtractedIncident,
} from "../types/incident.ts";
import { getGeminiClient, getGeminiModel } from "./geminiClient.ts";
import { resolveKnownCoordinates } from "./geoGazetteer.ts";
import { runSecurityGuard, type SecurityGuardResult } from "./security.ts";
import { runDeterministicFallback } from "./fallbackTriage.ts";
import { BoundedTtlCache, geminiCircuitBreaker } from "./circuitBreaker.ts";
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
import { runGeminiExtractorStage, runGeminiPrioritizerStage } from "./pipeline/llmStages.ts";
import {
  applyVisualSeverityFloor,
  fallbackVisionAssessment,
  runVisionHazardStage,
} from "./pipeline/visionStage.ts";

export interface PipelineRunResult {
  security: SecurityGuardResult;
  incident: ExtractedIncident & { headline: string };
  dedupe: DedupeDecision;
}

// 15-minute bounded triage cache (saves API quota on repeated Simulate Night replays)
const triageCache = new BoundedTtlCache<ExtractedIncident & { headline: string }>(
  15 * 60 * 1000,
  250,
);

export function getTriageCacheStats() {
  return triageCache.stats();
}

export function clearTriageCache() {
  triageCache.clear();
}

/** Deep-copy the mutable slices of a cached result so callers cannot mutate the cache. */
function cloneIncident(
  incident: ExtractedIncident & { headline: string },
): ExtractedIncident & { headline: string } {
  return {
    ...incident,
    audit: {
      ...incident.audit,
      agent_trace: [...incident.audit.agent_trace],
      scrubbed_fields: [...incident.audit.scrubbed_fields],
    },
    suggested_resources: incident.suggested_resources.map((r) => ({ ...r })),
    verification_reasons: [...incident.verification_reasons],
  };
}

function runSpatialDedupe(
  incident: {
    location: string | null;
    location_evidence: string | null;
    resources_needed: string[];
    headline: string;
    is_prank_or_spam: boolean;
  },
  existingClusters: DedupeCandidate[],
): DedupeDecision {
  const coords = incident.location ? resolveKnownCoordinates(incident.location) : null;
  return evaluateDuplicateMerge(
    {
      location: incident.location,
      location_evidence: incident.location_evidence,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      resources_needed: incident.resources_needed,
      headline: incident.headline,
      is_prank_or_spam: incident.is_prank_or_spam,
    },
    existingClusters,
  );
}

function executeFallbackPipeline(params: {
  security: SecurityGuardResult;
  existingClusters: DedupeCandidate[];
  fallbackReason: string;
  imageDataUrl?: string;
  imageLabel?: string;
  cacheKey?: string;
}): PipelineRunResult {
  const { security, existingClusters, fallbackReason, imageDataUrl, imageLabel, cacheKey } = params;

  const fallbackResult = runDeterministicFallback({
    maskedMessage: security.sanitized_text,
    piiEntitiesMasked: security.pii_redacted_count,
    promptInjectionDetected: security.prompt_injection_detected,
    fallbackReason,
  });

  if (imageDataUrl) {
    const vis = fallbackVisionAssessment(imageLabel);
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
  const dedupe = runSpatialDedupe(fallbackResult, existingClusters);
  fallbackResult.audit.agent_trace.push({
    agent: "Deduper",
    version: getAgentPromptVersion("Deduper"),
    agent_ref: formatAgentRef("Deduper"),
    duration_ms: Math.max(1, Date.now() - dedupeStart),
    summary: dedupe.reason,
  });

  if (!imageDataUrl && cacheKey) {
    triageCache.set(cacheKey, fallbackResult);
  }

  return { security, incident: fallbackResult, dedupe };
}

export async function runFiveAgentPipeline(params: {
  rawMessage: string;
  existingClusters: DedupeCandidate[];
  forceFallback?: boolean;
  imageDataUrl?: string;
  imageLabel?: string;
}): Promise<PipelineRunResult> {
  // Stage 1: Deterministic SecurityGuard (NFKC, XSS, PII, EN/HI/BN injection scan)
  const secStart = Date.now();
  const security = runSecurityGuard(params.rawMessage);
  const secDuration = Math.max(1, Date.now() - secStart);
  const maskedMessage = security.sanitized_text;
  const activeModel = getGeminiModel();

  // Check 15-minute TTL cache when no field photo is attached. The prompt release
  // is part of the key so a prompt deploy never serves stale triage decisions.
  const cacheKey = `${params.forceFallback ? "fb" : `ai:${activeModel}`}:${ACTIVE_PROMPT_RELEASE}:${maskedMessage}`;
  if (!params.imageDataUrl) {
    const cached = triageCache.get(cacheKey);
    if (cached) {
      const cloned = cloneIncident(cached);
      cloned.audit.cache_hit = true;
      return {
        security,
        incident: cloned,
        dedupe: runSpatialDedupe(cloned, params.existingClusters),
      };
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

    return executeFallbackPipeline({
      security,
      existingClusters: params.existingClusters,
      fallbackReason,
      imageDataUrl: params.imageDataUrl,
      imageLabel: params.imageLabel,
      cacheKey,
    });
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

  try {
    // Stage 2: Optional Multimodal Vision Hazard Stage
    let visualSummary: string | null = null;
    let visionSeverityBoost: "none" | "high" | "critical" = "none";
    if (params.imageDataUrl) {
      const visionOut = await runVisionHazardStage({
        client,
        model: activeModel,
        imageDataUrl: params.imageDataUrl,
        imageLabel: params.imageLabel,
      });
      visualSummary = visionOut.visualSummary;
      visionSeverityBoost = visionOut.severityBoost;
      if (visionOut.traceEntry) trace.push(visionOut.traceEntry);
    }

    // Stage 3: Gemini Structured Extraction + Immediate Strict Zod Validation
    const extStage = await runGeminiExtractorStage({
      client,
      model: activeModel,
      maskedMessage,
    });
    geminiCircuitBreaker.recordSuccess();
    const extracted = extStage.extracted;
    trace.push(extStage.traceEntry);

    // Stage 4: Gemini Prioritization + Immediate Strict Zod Validation (+ visual floor)
    const prioStage = await runGeminiPrioritizerStage({
      client,
      model: activeModel,
      maskedMessage,
      extracted,
      visualSummary,
      promptInjectionDetected: security.prompt_injection_detected,
    });
    const prioritized = applyVisualSeverityFloor({
      prioritized: prioStage.prioritized,
      severityBoost: visionSeverityBoost,
      isPrankOrSpam: extracted.is_prank_or_spam,
      promptInjectionDetected: security.prompt_injection_detected,
    });
    trace.push({
      agent: "Prioritizer",
      version: getAgentPromptVersion("Prioritizer"),
      agent_ref: formatAgentRef("Prioritizer"),
      duration_ms: prioStage.durationMs,
      summary: `Assigned ${prioritized.urgency} (score ${prioritized.priority_score}/100 via ${prioStage.source}).`,
    });

    // Stage 5: Deterministic Auditor (strict verbatim grounding, life-safety floor & suspicion ceiling)
    const auditStart = Date.now();
    const audited = runAuditor({
      maskedMessage,
      extracted,
      prioritized,
      promptInjectionDetected: security.prompt_injection_detected,
      pipelineMode: "gemini-multi-agent",
    });

    // Stage 6: Deterministic Spatial Haversine Deduper (<= 1.5 km, 90-minute window)
    const dedupeStart = Date.now();
    const dedupe = runSpatialDedupe(audited.cleaned, params.existingClusters);
    trace.push({
      agent: "Deduper",
      version: getAgentPromptVersion("Deduper"),
      agent_ref: formatAgentRef("Deduper"),
      duration_ms: Math.max(1, Date.now() - dedupeStart),
      summary: dedupe.reason,
    });

    // Stage 7: Deterministic Suggestion-Only Resource Planner
    const planStart = Date.now();
    const suggested_resources = buildSuggestedResources(
      audited.cleaned,
      audited.urgency,
      maskedMessage,
    );
    trace.push({
      agent: "Planner",
      version: getAgentPromptVersion("Planner"),
      agent_ref: formatAgentRef("Planner"),
      duration_ms: Math.max(1, Date.now() - planStart),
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
      duration_ms: Math.max(1, Date.now() - auditStart),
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

    const finalIncident = { ...validated, headline: audited.cleaned.headline };
    if (!params.imageDataUrl) {
      triageCache.set(cacheKey, finalIncident);
    }

    return { security, incident: finalIncident, dedupe };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gemini request failed";
    const is429 = /429|resource_exhausted|quota|rate limit/i.test(errMsg);
    geminiCircuitBreaker.recordFailure(Date.now(), is429);

    return executeFallbackPipeline({
      security,
      existingClusters: params.existingClusters,
      fallbackReason: is429 ? "HTTP 429 rate limit — switched to fallback" : errMsg.slice(0, 90),
      imageDataUrl: params.imageDataUrl,
      imageLabel: params.imageLabel,
    });
  }
}
