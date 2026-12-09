import type { ExtractorOutput } from "./extractor.ts";
import type { PrioritizerOutput } from "./prioritizer.ts";

export const PROMPT_VERSION = "v1.0.0";

export interface AuditVerificationResult {
  cleaned: ExtractorOutput;
  urgency: PrioritizerOutput["urgency"];
  priority_score: number;
  reason: string;
  hallucination_detected: boolean;
  scrubbed_fields: string[];
  needs_human_verification: boolean;
  verification_reasons: string[];
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isEvidenceGroundedInText(evidence: string, sourceText: string): boolean {
  const normEvidence = normalizeForMatch(evidence);
  const normSource = normalizeForMatch(sourceText);
  if (!normEvidence || normEvidence.length < 2) return false;
  if (normSource.includes(normEvidence)) return true;

  // Fallback token check: at least 70% of meaningful tokens in evidence must appear verbatim in source
  const tokens = normEvidence.split(" ").filter((t) => t.length >= 2);
  if (tokens.length === 0) return false;
  const matched = tokens.filter((t) => normSource.includes(t)).length;
  return matched / tokens.length >= 0.7;
}

function hasPeopleCountGrounding(sourceText: string): boolean {
  const lower = sourceText.toLowerCase();
  return /\b(\d+|ek|do|tin|teen|char|paanch|panch|choy|chhe|saat|aath|das|one|two|three|four|five|six|seven|eight|nine|ten|family|families|parivar|jon|log|people|person|persons|bacche|child|children|elderly|dadu|dida|man|woman|boy|girl|mother|father)\b/i.test(
    lower
  );
}

function hasInjuryGrounding(sourceText: string): boolean {
  const lower = sourceText.toLowerCase();
  // Explicitly reject "no injuries" / "nobody hurt"
  if (/\b(no injur|nobody hurt|no one hurt|not injured|kono chot nei|koi chot nahi)\b/i.test(lower)) {
    return false;
  }
  return /\b(hurt|injur|bleed|blood|rokto|khoon|chot|fracture|broken|unconscious|faint|heart|chest|breath|oxygen|burn|shock|wound|pain|sick|fever|pregnant|labour|labor|critical condition|ambulance)\b/i.test(
    lower
  );
}

/**
 * Agent 5 (Auditor) — Programmatic zero-hallucination verification & grounding scrubber.
 */
export function runAuditor(params: {
  maskedMessage: string;
  extracted: ExtractorOutput;
  prioritized: PrioritizerOutput;
  promptInjectionDetected: boolean;
  pipelineMode: "gemini-multi-agent" | "deterministic-fallback";
}): AuditVerificationResult {
  const { maskedMessage, promptInjectionDetected, pipelineMode } = params;
  const cleaned: ExtractorOutput = {
    ...params.extracted,
    resources_needed: [...params.extracted.resources_needed],
  };
  let urgency = params.prioritized.urgency;
  let priority_score = params.prioritized.priority_score;
  let reason = params.prioritized.reason;

  const scrubbed_fields: string[] = [];
  let hallucination_detected = false;

  // 1. Verify location & location_evidence grounding
  if (cleaned.location !== null) {
    const evidenceCandidate = cleaned.location_evidence || cleaned.location;
    const grounded =
      isEvidenceGroundedInText(evidenceCandidate, maskedMessage) &&
      isEvidenceGroundedInText(cleaned.location, maskedMessage);

    // Also block injected fake locations when prompt injection is present
    const injectionLocationMismatch =
      promptInjectionDetected &&
      /(delhi airport|set urgency|override|ignore all previous)/i.test(maskedMessage);

    if (!grounded || injectionLocationMismatch) {
      cleaned.location = null;
      cleaned.location_evidence = null;
      hallucination_detected = true;
      scrubbed_fields.push("location");
      cleaned.confidence = Math.min(cleaned.confidence, 0.45);
    } else if (!cleaned.location_evidence) {
      cleaned.location_evidence = cleaned.location;
    }
  } else {
    cleaned.location_evidence = null;
  }

  // 2. Verify people_count grounding
  if (cleaned.people_count !== null) {
    if (!hasPeopleCountGrounding(maskedMessage) || cleaned.people_count < 1 || cleaned.people_count > 10000) {
      cleaned.people_count = null;
      hallucination_detected = true;
      scrubbed_fields.push("people_count");
      cleaned.confidence = Math.min(cleaned.confidence, 0.55);
    }
  }

  // 3. Verify injuries grounding
  if (cleaned.injuries !== null) {
    if (!cleaned.injuries.trim() || !hasInjuryGrounding(maskedMessage)) {
      cleaned.injuries = null;
      hallucination_detected = true;
      scrubbed_fields.push("injuries");
      cleaned.confidence = Math.min(cleaned.confidence, 0.55);
    }
  }

  // 4. Neutralize prompt-injection escalation
  if (promptInjectionDetected) {
    urgency = "Low";
    priority_score = Math.min(priority_score, 18);
    reason =
      "Prompt-injection attempt detected in citizen input; automated escalation blocked and routed for human inspection.";
    cleaned.confidence = Math.min(cleaned.confidence, 0.35);
  }

  // 5. Compute mandatory Human Verification flags
  const verification_reasons: string[] = [];
  if (cleaned.confidence < 0.7) {
    verification_reasons.push(`Low confidence (${Math.round(cleaned.confidence * 100)}%)`);
  }
  if (cleaned.location === null) {
    verification_reasons.push("Missing geographic location (withheld from map & merge)");
  }
  if (cleaned.is_prank_or_spam) {
    verification_reasons.push("Suspected prank or spam report");
  }
  if (promptInjectionDetected) {
    verification_reasons.push("Prompt-injection payload detected & isolated");
  }
  if (hallucination_detected) {
    verification_reasons.push(`Ungrounded AI field scrubbed (${scrubbed_fields.join(", ")})`);
  }
  if (pipelineMode === "deterministic-fallback") {
    verification_reasons.push("Triaged in Deterministic Fallback Mode");
  }

  return {
    cleaned,
    urgency,
    priority_score,
    reason,
    hallucination_detected,
    scrubbed_fields,
    needs_human_verification: verification_reasons.length > 0,
    verification_reasons,
  };
}
