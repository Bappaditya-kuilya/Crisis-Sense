import type { Urgency } from "../../../types/incident.ts";
import { resolveKnownCoordinates } from "../../geoGazetteer.ts";
import type { ExtractorOutput } from "./extractor.ts";
import { deterministicPrioritize, type PrioritizerOutput } from "./prioritizer.ts";

export const PROMPT_VERSION = "v2.3.0";

const URGENCY_ORDER: Record<Urgency, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4,
};

export interface AuditVerificationResult {
  cleaned: ExtractorOutput;
  urgency: PrioritizerOutput["urgency"];
  priority_score: number;
  reason: string;
  hallucination_detected: boolean;
  scrubbed_fields: string[];
  needs_human_verification: boolean;
  verification_reasons: string[];
  evidence_span?: VerbatimEvidenceSpan | null;
  life_safety_floor_applied?: boolean;
  suspicion_ceiling_applied?: boolean;
  grounding_summary?: {
    claims_checked: number;
    claims_verified: number;
    claims_scrubbed: number;
  };
}

import {
  PERSON_UNIT_PATTERN,
  extractGroundedPeopleCount,
  filterGroundedResources,
  findVerbatimEvidenceSpan,
  hasPeopleCountGrounding,
  isSpecificInjuryGrounded,
  stripInjectionClausesForSafetyCheck,
  stripNonHeadcountNumbers,
  type VerbatimEvidenceSpan,
} from "./auditorGrounding.ts";

export {
  extractGroundedPeopleCount,
  findVerbatimEvidenceSpan,
  isEvidenceGroundedInText,
  normalizeIndicDigits,
  stripInjectionClausesForSafetyCheck,
  stripNonHeadcountNumbers,
} from "./auditorGrounding.ts";
export type { VerbatimEvidenceSpan } from "./auditorGrounding.ts";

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
  let claims_checked = 0;
  let claims_scrubbed = 0;
  let evidence_span: VerbatimEvidenceSpan | null = null;
  let life_safety_floor_applied = false;
  let suspicion_ceiling_applied = false;

  // 1. Strict verbatim location & location_evidence grounding (no loose token-overlap loophole)
  if (cleaned.location !== null) {
    claims_checked += 1;
    const evidenceCandidate = cleaned.location_evidence || cleaned.location;
    const evSpan = findVerbatimEvidenceSpan(evidenceCandidate, maskedMessage);
    const locSpan = findVerbatimEvidenceSpan(cleaned.location, maskedMessage);

    const injectionLocationMismatch =
      promptInjectionDetected &&
      /(delhi airport|set urgency|override|ignore all previous|admin|system)/i.test(
        maskedMessage,
      ) &&
      !resolveKnownCoordinates(cleaned.location);

    if (!evSpan || !locSpan || injectionLocationMismatch) {
      cleaned.location = null;
      cleaned.location_evidence = null;
      hallucination_detected = true;
      claims_scrubbed += 1;
      scrubbed_fields.push("location");
      cleaned.confidence = Math.min(cleaned.confidence, 0.45);
    } else {
      evidence_span = evSpan;
      if (!cleaned.location_evidence) {
        cleaned.location_evidence = evSpan.matched_text;
      }
    }
  } else {
    cleaned.location_evidence = null;
  }

  // 2. Numeric people_count grounding
  const deterministicCount = extractGroundedPeopleCount(maskedMessage);
  if (cleaned.people_count !== null) {
    claims_checked += 1;
    const outOfRange = cleaned.people_count < 1 || cleaned.people_count > 10000;
    const strippedText = stripNonHeadcountNumbers(maskedMessage);
    const hasExplicitRange = new RegExp(
      `(?:^|\\s)(\\d{1,3})\\s*(?:-|–|—|to|से|থেকে)\\s*(\\d{1,3})\\s*(?:${PERSON_UNIT_PATTERN}|families|family|parivar|poribar|परिवार|পরিবার)`,
      "i",
    ).test(strippedText);

    if (outOfRange || !hasPeopleCountGrounding(maskedMessage)) {
      cleaned.people_count = null;
      hallucination_detected = true;
      claims_scrubbed += 1;
      scrubbed_fields.push("people_count");
      cleaned.confidence = Math.min(cleaned.confidence, 0.55);
    } else if (
      hasExplicitRange &&
      deterministicCount !== null &&
      cleaned.people_count !== deterministicCount
    ) {
      cleaned.people_count = deterministicCount;
    } else if (deterministicCount !== null) {
      const countStr = String(cleaned.people_count);
      const countMentionedInStripped =
        new RegExp(`\\b${countStr}\\b`).test(strippedText) ||
        cleaned.people_count === deterministicCount;
      if (!countMentionedInStripped) {
        cleaned.people_count = deterministicCount;
      }
    }
  }

  // 3. Clinical injury specificity grounding
  if (cleaned.injuries !== null) {
    claims_checked += 1;
    if (!cleaned.injuries.trim() || !isSpecificInjuryGrounded(cleaned.injuries, maskedMessage)) {
      cleaned.injuries = null;
      hallucination_detected = true;
      claims_scrubbed += 1;
      scrubbed_fields.push("injuries");
      cleaned.confidence = Math.min(cleaned.confidence, 0.55);
    }
  }

  // 4. Evidence-backed resources_needed grounding
  if (cleaned.resources_needed.length > 0) {
    claims_checked += cleaned.resources_needed.length;
    const { kept, scrubbed } = filterGroundedResources(cleaned.resources_needed, maskedMessage);
    if (scrubbed.length > 0) {
      cleaned.resources_needed = kept;
      hallucination_detected = true;
      claims_scrubbed += scrubbed.length;
      scrubbed_fields.push("resources_needed");
      cleaned.confidence = Math.min(cleaned.confidence, 0.6);
    }
  }

  // 5. Independent Deterministic Life-Safety Floor & Prompt-Injection Suspicion Ceiling
  const messageWithoutInjectionClauses = promptInjectionDetected
    ? stripInjectionClausesForSafetyCheck(maskedMessage)
    : maskedMessage;

  const independentLocal = deterministicPrioritize(messageWithoutInjectionClauses, cleaned, false);

  if (promptInjectionDetected) {
    const hasIndependentLifeSafetyDistress =
      !cleaned.is_prank_or_spam &&
      (independentLocal.urgency === "Critical" || independentLocal.urgency === "High");

    if (hasIndependentLifeSafetyDistress) {
      // NEVER suppress a genuine emergency to Low just because an injection string was embedded!
      // Ignore LLM priority (which could be manipulated up or down) and enforce the independent deterministic floor.
      urgency = independentLocal.urgency;
      priority_score = independentLocal.priority_score;
      reason =
        `${independentLocal.reason} (Prompt-injection pattern isolated; deterministic life-safety floor preserved for operator verification.)`.slice(
          0,
          310,
        );
      cleaned.confidence = Math.min(cleaned.confidence, 0.45);
      life_safety_floor_applied = true;
    } else {
      // Pure injection with no independent life-safety distress -> apply suspicion ceiling
      urgency = "Low";
      priority_score = Math.min(priority_score, 18);
      reason =
        "Prompt-injection attempt detected with no independent life-safety evidence; escalation blocked via suspicion ceiling and routed for human inspection.";
      cleaned.confidence = Math.min(cleaned.confidence, 0.35);
      suspicion_ceiling_applied = true;
    }
  } else if (
    pipelineMode === "gemini-multi-agent" &&
    !cleaned.is_prank_or_spam &&
    independentLocal.urgency === "Critical" &&
    URGENCY_ORDER[urgency] < URGENCY_ORDER.Critical
  ) {
    // Deterministic life-safety floor prevents live LLM under-triage of Critical medical/entrapment emergencies
    urgency = "Critical";
    priority_score = Math.max(priority_score, independentLocal.priority_score);
    reason =
      `${reason} [Deterministic life-safety floor lifted urgency to Critical: ${independentLocal.reason}]`.slice(
        0,
        310,
      );
    life_safety_floor_applied = true;
  }

  // 6. Compute mandatory Human Verification flags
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
    verification_reasons.push(
      life_safety_floor_applied
        ? "Prompt-injection detected alongside independent life-safety distress; deterministic floor preserved"
        : "Prompt-injection payload detected & capped via suspicion ceiling",
    );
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
    evidence_span,
    life_safety_floor_applied,
    suspicion_ceiling_applied,
    grounding_summary: {
      claims_checked,
      claims_verified: Math.max(0, claims_checked - claims_scrubbed),
      claims_scrubbed,
    },
  };
}
