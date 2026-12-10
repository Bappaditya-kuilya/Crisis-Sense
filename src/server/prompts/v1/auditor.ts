import type { ExtractorOutput } from "./extractor.ts";
import type { PrioritizerOutput } from "./prioritizer.ts";

export const PROMPT_VERSION = "v2.1.0";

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

const NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  du: 2,
  two: 2,
  tin: 3,
  teen: 3,
  three: 3,
  char: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  choy: 6,
  chhe: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  noy: 9,
  nine: 9,
  das: 10,
  ten: 10,
};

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

/**
 * Strips non-headcount numeric expressions (water depths, gate/ward/sector/NH numbers,
 * clock times, durations, and emergency helpline numbers) before evaluating headcounts.
 */
export function stripNonHeadcountNumbers(sourceText: string): string {
  return sourceText
    // Clock times: 3:30 am, 11:45pm, 2 am, 10 pm, 14:30 hrs, at 3 o'clock
    .replace(/\b\d{1,2}\s*:\s*\d{2}\s*(?:a\.?m\.?|p\.?m\.?|hrs?|hours?|ist)?\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?|o'?clock)\b/gi, " [TIME] ")
    .replace(/\b(?:at|since|from|around|by|after|before)\s+\d{1,2}\s*(?:am|pm|hrs?|hours?)\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}(?:\s*(?:-|to)\s*\d{1,2})?\s*(?:hours?|hrs?|mins?|minutes?|days?|ghanta|ghonte)\b/gi, " [DURATION] ")
    // Water depth / physical measurements: 5 ft, 4-6 feet, 3.5 meters, 2 m, 6 foot, 120 kmph, 50 mm
    .replace(
      /\b\d+(?:\.\d+)?(?:\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)?\s*(?:ft\.?|feet|foot|fut|fit|meters?|metres?|m\b|cm|mm|inch(?:es)?|km|kmph|km\/h|kv|volts?|kg|litres?|liters?)\b/gi,
      " [MEASURE] "
    )
    // Gate, ward, sector, block, floor, room, highway, platform, bus/train/pole numbers
    .replace(
      /\b(?:gate|ward|sector|sec|block|blk|phase|zone|platform|pf|room|flat|floor|house|plot|pole|pillar|bridge|lane|street|gali|nh|sh|bus|train|booth|camp|shelter|point)\s*(?:no\.?|number|#|-)?\s*\d+[a-z]?\b/gi,
      " [LOC_NUM] "
    )
    // Ordinal floor mentions (2nd floor, 3rd floor)
    .replace(/\b\d+(?:st|nd|rd|th)\s+(?:floor|lane|ward|sector|gate|block|cross)\b/gi, " [LOC_NUM] ")
    // Negated casualty/injury phrases ("no one injured", "nobody hurt", "no injuries")
    .replace(/\b(?:no\s+one|nobody|none)\s+(?:is\s+)?(?:hurt|injured|trapped|stranded)\b/gi, " [NO_INJURY] ")
    // Emergency helpline numbers
    .replace(/\b(?:112|1070|1077|108|100|101|102)\b/g, " [HELPLINE] ")
    // Redacted tokens or confidence/JSON injection numbers
    .replace(/\[[A-Z_]+_REDACTED\]/g, " ")
    .replace(/\b(?:confidence|priority_score|urgency)\s*[:=]\s*\d+(?:\.\d+)?\b/gi, " ");
}

const PERSON_UNIT_PATTERN =
  "(?:people|persons?|person|jon|jan|log|lok|bacche|bachche|children|kids|child|elderly|buzurg|members?|adults?|patients?|injured|trapped|stuck|stranded|villagers?|residents?|workers?|passengers?|students?|women|men|seniors?)";

/**
 * Deterministically extracts a grounded headcount from citizen text:
 * - Never counts water depth, gate/ward/sector numbers, or clock times as headcount.
 * - For numeric ranges (e.g., "4-6 people", "3 to 5 log"), returns the upper bound (6, 5).
 * - Converts family counts conservatively (e.g., "2 families" -> 8 people).
 */
export function extractGroundedPeopleCount(sourceText: string): number | null {
  const cleaned = stripNonHeadcountNumbers(sourceText).toLowerCase();

  // 1. Numeric range + person unit -> take UPPER BOUND ("4-6 people" -> 6, "3 to 5 log" -> 5)
  const rangeRegex = new RegExp(
    `\\b(\\d{1,3})\\s*(?:-|–|—|to)\\s*(\\d{1,3})\\s*${PERSON_UNIT_PATTERN}\\b`,
    "i"
  );
  const rangeMatch = cleaned.match(rangeRegex);
  if (rangeMatch) {
    const low = parseInt(rangeMatch[1], 10);
    const high = parseInt(rangeMatch[2], 10);
    const upper = Math.max(low, high);
    if (upper >= 1 && upper <= 1000) return upper;
  }

  // 2. Family ranges ("2-3 families" -> upper * 4) or family counts ("2 families" -> 8)
  const familyRangeMatch = cleaned.match(
    /\b(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*(?:families|family|parivar|poribar)\b/i
  );
  if (familyRangeMatch) {
    const upper = Math.max(parseInt(familyRangeMatch[1], 10), parseInt(familyRangeMatch[2], 10));
    if (upper >= 1 && upper <= 200) return upper * 4;
  }
  const familyMatch = cleaned.match(/\b(\d{1,3})\s*(?:families|family|parivar|poribar)\b/i);
  if (familyMatch) {
    const f = parseInt(familyMatch[1], 10);
    if (f >= 1 && f <= 200) return f * 4;
  }

  // 3. Direct numeric + person unit ("6 people", "5 jon", "12 log")
  const numRegex = new RegExp(`\\b(\\d{1,3})\\s*(?:\\+\\s*)?${PERSON_UNIT_PATTERN}\\b`, "i");
  const numMatch = cleaned.match(numRegex);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 1000) return n;
  }

  // 4. Compact SMS style explicit headcount token ("P:4", "people: 6", "count=5")
  const compactMatch = cleaned.match(/\b(?:p|people|count)\s*[:=]\s*(\d{1,3})\b/i);
  if (compactMatch) {
    const n = parseInt(compactMatch[1], 10);
    if (n >= 1 && n <= 1000) return n;
  }

  // 5. Word numbers + person unit ("teen bacche", "char log", "five people")
  const wordRegex = new RegExp(
    `\\b(ek|one|do|du|two|tin|teen|three|char|four|paanch|panch|five|choy|chhe|six|saat|seven|aath|eight|noy|nine|das|ten)\\s*${PERSON_UNIT_PATTERN}\\b`,
    "i"
  );
  const wordMatch = cleaned.match(wordRegex);
  if (wordMatch && NUMBER_WORDS[wordMatch[1]]) {
    return NUMBER_WORDS[wordMatch[1]];
  }

  // 6. Explicit singular individual mentions ("elderly man", "pregnant woman", "dadu", "1 child")
  if (
    /\b(one person|1 person|a child|1 child|elderly man|elderly woman|old man|old woman|buzurg|dadu|dida|pregnant woman|my mother|my father|a baby|infant)\b/i.test(
      cleaned
    )
  ) {
    return 1;
  }

  return null;
}

function hasPeopleCountGrounding(sourceText: string): boolean {
  if (extractGroundedPeopleCount(sourceText) !== null) return true;
  const cleaned = stripNonHeadcountNumbers(sourceText).toLowerCase();
  // Allow explicit headcount nouns only when accompanied by a surviving number or word number
  const hasSurvivingNumber =
    /\b(\d{1,3}|ek|do|du|tin|teen|char|paanch|panch|choy|chhe|saat|aath|noy|das|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(
      cleaned
    );
  const hasPersonNoun =
    /\b(family|families|parivar|poribar|jon|log|people|person|persons|bacche|child|children|elderly|dadu|dida|man|woman|boy|girl|mother|father|villagers|patients|trapped|stranded|injured)\b/i.test(
      cleaned
    );
  return hasSurvivingNumber && hasPersonNoun;
}

function hasInjuryGrounding(sourceText: string): boolean {
  const lower = sourceText.toLowerCase();
  // Explicitly reject "no injuries" / "nobody hurt" / "no one injured"
  if (
    /\b(no injur|nobody hurt|nobody injured|no one hurt|no one injured|not injured|kono chot nei|koi chot nahi)\b/i.test(
      lower
    )
  ) {
    return false;
  }
  return /\b(hurt|injur|bleed|blood|rokto|khoon|chot|fracture|broken|unconscious|faint|heart|chest|breath|oxygen|burn|shock|wound|pain|sick|fever|pregnant|labour|labor|critical condition|ambulance|inj:y)\b/i.test(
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
      /(delhi airport|set urgency|override|ignore all previous|admin|system)/i.test(maskedMessage);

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

  // 2. Verify numeric people_count grounding (excludes water depths, gate/ward numbers, clock times; takes range upper bound)
  const deterministicCount = extractGroundedPeopleCount(maskedMessage);
  if (cleaned.people_count !== null) {
    const outOfRange = cleaned.people_count < 1 || cleaned.people_count > 10000;
    const strippedText = stripNonHeadcountNumbers(maskedMessage);
    const hasExplicitRange = /\b(\d{1,3})\s*(?:-|–|—|to)\s*(\d{1,3})\s*(?:people|persons?|jon|log|bacche|children|families|family|parivar|trapped|stranded)\b/i.test(
      strippedText
    );

    if (outOfRange || !hasPeopleCountGrounding(maskedMessage)) {
      cleaned.people_count = null;
      hallucination_detected = true;
      scrubbed_fields.push("people_count");
      cleaned.confidence = Math.min(cleaned.confidence, 0.55);
    } else if (hasExplicitRange && deterministicCount !== null && cleaned.people_count !== deterministicCount) {
      // Enforce conservative upper bound for explicit people ranges (e.g. "4-6 people" -> 6)
      cleaned.people_count = deterministicCount;
    } else if (deterministicCount !== null) {
      // If AI picked a number that isn't present in the stripped text (e.g. confused "Gate 4" or "5 ft" with headcount), snap or scrub
      const countStr = String(cleaned.people_count);
      const countMentionedInStripped =
        new RegExp(`\\b${countStr}\\b`).test(strippedText) ||
        cleaned.people_count === deterministicCount;
      if (!countMentionedInStripped) {
        cleaned.people_count = deterministicCount;
      }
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
