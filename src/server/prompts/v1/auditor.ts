import type { ExtractorOutput } from "./extractor.ts";
import type { PrioritizerOutput } from "./prioritizer.ts";

export const PROMPT_VERSION = "v2.2.0";

export interface AuditVerificationResult {
  cleaned: ExtractorOutput;
  urgency: PrioritizerOutput["urgency"];
  priority_score: number;
  reason: string;
  hallucination_detected: boolean;
  scrubbed_fields: string[];
  needs_human_verification: boolean;
  verification_reasons: string[];
  grounding_summary?: {
    claims_checked: number;
    claims_verified: number;
    claims_scrubbed: number;
  };
}

/**
 * Converts Devanagari (०-९) and Bengali (০-৯) numerals to ASCII digits (0-9)
 * so native-script citizen messages receive identical numeric grounding & depth filtering.
 */
export function normalizeIndicDigits(input: string): string {
  return input
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u09E6-\u09EF]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6));
}

const NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  one: 1,
  "एक": 1,
  "এক": 1,
  do: 2,
  du: 2,
  dui: 2,
  two: 2,
  "दो": 2,
  "দুই": 2,
  tin: 3,
  teen: 3,
  three: 3,
  "तीन": 3,
  "তিন": 3,
  char: 4,
  four: 4,
  "चार": 4,
  "চার": 4,
  paanch: 5,
  panch: 5,
  five: 5,
  "पांच": 5,
  "पाँच": 5,
  "পাঁচ": 5,
  choy: 6,
  chhe: 6,
  six: 6,
  "छह": 6,
  "ছয়": 6,
  "ছয়": 6,
  saat: 7,
  seven: 7,
  "सात": 7,
  "সাত": 7,
  aath: 8,
  eight: 8,
  "आठ": 8,
  "আট": 8,
  noy: 9,
  nine: 9,
  "नौ": 9,
  "নয়": 9,
  "নয়": 9,
  das: 10,
  dosh: 10,
  ten: 10,
  "दस": 10,
  "দশ": 10,
};

function normalizeForMatch(value: string): string {
  return normalizeIndicDigits(value)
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
 * clock times, durations, ages, and emergency helpline numbers) across EN/HI/BN scripts.
 */
export function stripNonHeadcountNumbers(sourceText: string): string {
  return normalizeIndicDigits(sourceText)
    // Clock times: 3:30 am, 11:45pm, 2 am, 10 pm, 14:30 hrs, at 3 o'clock, 3 बजे, 3 টা
    .replace(/\b\d{1,2}\s*:\s*\d{2}\s*(?:a\.?m\.?|p\.?m\.?|hrs?|hours?|ist)?\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?|o'?clock)\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}\s*(?:बजे|टा|টা)\b/g, " [TIME] ")
    .replace(/\b(?:at|since|from|around|by|after|before)\s+\d{1,2}\s*(?:am|pm|hrs?|hours?)\b/gi, " [TIME] ")
    .replace(
      /\b\d{1,2}(?:\s*(?:-|to)\s*\d{1,2})?\s*(?:hours?|hrs?|mins?|minutes?|days?|ghanta|ghonte|घंटे|घंटा|घंटों|ঘণ্টা|ঘন্টা)\b/gi,
      " [DURATION] "
    )
    // Water depth / physical measurements: 5 ft, 4-6 feet, 3.5 meters, 5 फीट, 5 ফুট
    .replace(
      /\b\d+(?:\.\d+)?(?:\s*(?:-|–|—|to|से|থেকে)\s*\d+(?:\.\d+)?)?\s*(?:ft\.?|feet|foot|fut|fit|meters?|metres?|m\b|cm|mm|inch(?:es)?|km|kmph|km\/h|kv|volts?|kg|litres?|liters?|फीट|फुट|मीटर|फूट|ফুট|মিটার)\b/gi,
      " [MEASURE] "
    )
    // Ages (e.g., "70-year-old", "80 yrs old", "age 65")
    .replace(/\b\d{1,3}\s*(?:-|\s)?(?:years?\s*old|yrs?\s*old|yr\s*old|saal\s*ka|saal\s*ki|bochor)\b/gi, " [AGE] ")
    .replace(/\bage\s*[:=]?\s*\d{1,3}\b/gi, " [AGE] ")
    // Gate, ward, sector, block, floor, room, highway, platform, bus/train/pole numbers
    .replace(
      /\b(?:gate|ward|sector|sec|block|blk|phase|zone|platform|pf|room|flat|floor|house|plot|pole|pillar|bridge|lane|street|gali|nh|sh|bus|train|booth|camp|shelter|point|गेट|वार्ड|सेक्टर|ওয়ার্ড|সেক্টর|গেট)\s*(?:no\.?|number|#|-|नंबर|নং)?\s*\d+[a-z]?\b/gi,
      " [LOC_NUM] "
    )
    // Ordinal floor mentions (2nd floor, 3rd floor)
    .replace(/\b\d+(?:st|nd|rd|th)\s+(?:floor|lane|ward|sector|gate|block|cross)\b/gi, " [LOC_NUM] ")
    // Negated casualty/injury phrases ("no one injured", "nobody hurt", "no injuries")
    .replace(
      /(?:\b(?:no\s+one|nobody|none)\s+(?:is\s+)?(?:hurt|injured|trapped|stranded)\b|कोई\s*(?:घायल|चोटिल)\s*नहीं|केवल\s*नुकसान|কেউ\s*আহত\s*(?:নয়|নয়|হয়নি|হয়নি))/gi,
      " [NO_INJURY] "
    )
    // Emergency helpline numbers
    .replace(/\b(?:112|1070|1077|108|100|101|102)\b/g, " [HELPLINE] ")
    // Redacted tokens or confidence/JSON injection numbers
    .replace(/\[[A-Z_]+_REDACTED\]/g, " ")
    .replace(/\b(?:confidence|priority_score|urgency)\s*[:=]\s*\d+(?:\.\d+)?\b/gi, " ");
}

const PERSON_UNIT_PATTERN =
  "(?:people|persons?|person|jon|jan|log|lok|bacche|bachche|children|kids|child|elderly|buzurg|members?|adults?|patients?|injured|trapped|stuck|stranded|villagers?|residents?|workers?|passengers?|students?|women|men|seniors?|लोग|बच्चे|बच्चा|व्यक्ति|मरीज|बुजुर्ग|घायल|फंसे|জন|লোক|মানুষ|বাচ্চা|শিশু|বৃদ্ধ|আহত|আটকে)";

/**
 * Deterministically extracts a grounded headcount from citizen text:
 * - Supports English, Romanized HI/BN, Devanagari Hindi, and Bengali Unicode scripts.
 * - Never counts water depth, gate/ward/sector numbers, ages, or clock times as headcount.
 * - For numeric ranges (e.g., "4-6 people", "3 to 5 log"), returns the upper bound (6, 5).
 * - Converts family counts conservatively (e.g., "2 families" -> 8 people).
 */
export function extractGroundedPeopleCount(sourceText: string): number | null {
  const cleaned = stripNonHeadcountNumbers(sourceText).toLowerCase();

  // 1. Numeric range + person unit -> take UPPER BOUND ("4-6 people" -> 6, "3 to 5 log" -> 5)
  const rangeRegex = new RegExp(
    `(?:^|\\s)(\\d{1,3})\\s*(?:-|–|—|to|से|থেকে)\\s*(\\d{1,3})\\s*${PERSON_UNIT_PATTERN}`,
    "i"
  );
  const rangeMatch = cleaned.match(rangeRegex);
  if (rangeMatch) {
    const low = parseInt(rangeMatch[1], 10);
    const high = parseInt(rangeMatch[2], 10);
    const upper = Math.max(low, high);
    if (upper >= 1 && upper <= 1000) return upper;
  }

  // 2. Family ranges ("2-3 families" -> upper * 4) or family counts ("2 families" / "2 परिवार" / "2 পরিবার" -> 8)
  const familyRangeMatch = cleaned.match(
    /(?:^|\s)(\d{1,2})\s*(?:-|–|—|to|से|থেকে)\s*(\d{1,2})\s*(?:families|family|parivar|poribar|परिवार|পরিবার)/i
  );
  if (familyRangeMatch) {
    const upper = Math.max(parseInt(familyRangeMatch[1], 10), parseInt(familyRangeMatch[2], 10));
    if (upper >= 1 && upper <= 200) return upper * 4;
  }
  const familyMatch = cleaned.match(
    /(?:^|\s)(\d{1,3})\s*(?:families|family|parivar|poribar|परिवार|পরিবার)/i
  );
  if (familyMatch) {
    const f = parseInt(familyMatch[1], 10);
    if (f >= 1 && f <= 200) return f * 4;
  }

  // 3. Direct numeric + person unit ("6 people", "5 jon", "12 log", "5 लोग", "4 জন")
  const numRegex = new RegExp(`(?:^|\\s)(\\d{1,3})\\s*(?:\\+\\s*)?${PERSON_UNIT_PATTERN}`, "i");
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

  // 5. Word numbers + person unit ("teen bacche", "char log", "तीन बच्चे", "চার জন")
  const wordKeys = Object.keys(NUMBER_WORDS).join("|");
  const wordRegex = new RegExp(`(?:^|\\s)(${wordKeys})\\s+${PERSON_UNIT_PATTERN}`, "i");
  const wordMatch = cleaned.match(wordRegex);
  if (wordMatch && NUMBER_WORDS[wordMatch[1]]) {
    return NUMBER_WORDS[wordMatch[1]];
  }

  // 6. Explicit singular individual mentions ("elderly man", "pregnant woman", "dadu", "गर्भवती महिला", "বৃদ্ধ")
  if (
    /(?:\b(?:one person|1 person|a child|1 child|elderly man|elderly woman|old man|old woman|buzurg|dadu|dida|pregnant woman|my mother|my father|a baby|infant)\b|एक\s*(?:बच्चा|बुजुर्ग|व्यक्ति|महिला)|गर्भवती\s*महिला|একজন|গর্ভবতী\s*মহিলা|এক\s*বৃদ্ধ)/i.test(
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
  const wordKeys = Object.keys(NUMBER_WORDS).join("|");
  const hasSurvivingNumber = new RegExp(`(?:^|\\s)(?:\\d{1,3}|${wordKeys})(?:\\s|$)`, "i").test(
    cleaned
  );
  const hasPersonNoun =
    /(?:\b(?:family|families|parivar|poribar|jon|log|people|person|persons|bacche|child|children|elderly|dadu|dida|man|woman|boy|girl|mother|father|villagers|patients|trapped|stranded|injured)\b|परिवार|लोग|बच्चे|बुजुर्ग|व्यक्ति|মহিলা|পরিবার|জন|লোক|মানুষ|বাচ্চা|বৃদ্ধ)/i.test(
      cleaned
    );
  return hasSurvivingNumber && hasPersonNoun;
}

function hasInjuryGrounding(sourceText: string): boolean {
  const lower = sourceText.toLowerCase();
  if (
    /(?:\b(?:no injur|nobody hurt|nobody injured|no one hurt|no one injured|not injured|no casualties|kono chot nei|koi chot nahi)\b|कोई\s*(?:चोट|घायल)\s*नहीं|কোনো\s*চোট\s*নেই|কেউ\s*আহত\s*(?:নয়|নয়|হয়নি|হয়নি))/i.test(
      lower
    )
  ) {
    return false;
  }
  return /(?:\b(?:hurt|injur|bleed|blood|rokto|khoon|chot|fracture|broken|unconscious|behosh|faint|heart|chest|breath|oxygen|burn|shock|wound|pain|sick|fever|pregnant|labour|labor|critical condition|ambulance|inj:y)\b|चोट|घायल|खून|रक्त|बेहोश|सांस|दर्द|गर्भवती|ऑक्सीजन|চোট|আহত|রক্ত|অজ্ঞান|শ্বাসকষ্ট|ব্যথা|গর্ভবতী|অক্সিজেন)/i.test(
    lower
  );
}

/**
 * Verifies specific injury claims returned by an LLM aren't fabricated beyond source cues.
 */
function isSpecificInjuryGrounded(injuryClaim: string, sourceText: string): boolean {
  if (!hasInjuryGrounding(sourceText)) return false;
  const claim = injuryClaim.toLowerCase();
  const src = sourceText.toLowerCase();

  // Specific clinical claims must have lexical support in the source message
  const specificityChecks: Array<{ claimRe: RegExp; srcRe: RegExp }> = [
    { claimRe: /\bfracture|broken\b/, srcRe: /(fracture|broken|haddi|हड्डी|ভাঙা|হাড়)/i },
    { claimRe: /\bburns?\b/, srcRe: /(burn|fire|blast|जल|আগুন|পোড়া)/i },
    { claimRe: /\bpregnant|labour|labor\b/, srcRe: /(pregnant|labour|labor|delivery|गर्भवती|प्रसव|গর্ভবতী|প্রসব)/i },
    { claimRe: /\bcardiac|heart attack\b/, srcRe: /(heart|chest|cardiac|दिल|सीने|হার্ট|বুক)/i },
    { claimRe: /\bunconscious|coma\b/, srcRe: /(unconscious|behosh|faint|बेहोश|अचेत|অজ্ঞান)/i },
  ];

  for (const check of specificityChecks) {
    if (check.claimRe.test(claim) && !check.srcRe.test(src)) {
      return false;
    }
  }
  return true;
}

/**
 * Verifies requested resources are grounded in message context (blocks hallucinated airlifts, fire trucks, etc.).
 */
function filterGroundedResources(resources: string[], sourceText: string): {
  kept: string[];
  scrubbed: string[];
} {
  const src = sourceText.toLowerCase();
  const kept: string[] = [];
  const scrubbed: string[] = [];

  for (const raw of resources) {
    const r = raw.trim();
    if (!r) continue;
    const rl = r.toLowerCase();
    if (
      /helicopter|chopper|airlift/i.test(rl) &&
      !/(helicopter|chopper|airlift|हेलीकॉप्टर|হেলিকপ্টার)/i.test(src)
    ) {
      scrubbed.push(r);
      continue;
    }
    if (
      /fire\s*(?:engine|truck|brigade)/i.test(rl) &&
      !/(fire|smoke|blast|cylinder|flame|आग|धुआं|আগুন|ধোঁয়া)/i.test(src)
    ) {
      scrubbed.push(r);
      continue;
    }
    if (
      /power|electric/i.test(rl) &&
      !/(wire|electric|current|shock|bijli|transformer|power|pole|बिजली|तार|বিদ্যুৎ|তার|কারেন্ট)/i.test(src)
    ) {
      scrubbed.push(r);
      continue;
    }
    kept.push(r);
  }
  return { kept, scrubbed };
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
  let claims_checked = 0;
  let claims_scrubbed = 0;

  // 1. Verify location & location_evidence grounding
  if (cleaned.location !== null) {
    claims_checked += 1;
    const evidenceCandidate = cleaned.location_evidence || cleaned.location;
    const grounded =
      isEvidenceGroundedInText(evidenceCandidate, maskedMessage) &&
      isEvidenceGroundedInText(cleaned.location, maskedMessage);

    const injectionLocationMismatch =
      promptInjectionDetected &&
      /(delhi airport|set urgency|override|ignore all previous|admin|system)/i.test(maskedMessage);

    if (!grounded || injectionLocationMismatch) {
      cleaned.location = null;
      cleaned.location_evidence = null;
      hallucination_detected = true;
      claims_scrubbed += 1;
      scrubbed_fields.push("location");
      cleaned.confidence = Math.min(cleaned.confidence, 0.45);
    } else if (!cleaned.location_evidence) {
      cleaned.location_evidence = cleaned.location;
    }
  } else {
    cleaned.location_evidence = null;
  }

  // 2. Verify numeric people_count grounding (excludes water depths, gate/ward numbers, ages, clock times; takes range upper bound)
  const deterministicCount = extractGroundedPeopleCount(maskedMessage);
  if (cleaned.people_count !== null) {
    claims_checked += 1;
    const outOfRange = cleaned.people_count < 1 || cleaned.people_count > 10000;
    const strippedText = stripNonHeadcountNumbers(maskedMessage);
    const hasExplicitRange = new RegExp(
      `(?:^|\\s)(\\d{1,3})\\s*(?:-|–|—|to|से|থেকে)\\s*(\\d{1,3})\\s*(?:${PERSON_UNIT_PATTERN}|families|family|parivar|poribar|परिवार|পরিবার)`,
      "i"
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

  // 3. Verify injuries grounding (including clinical specificity checks)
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

  // 4. Verify resources_needed grounding (scrubs fabricated airlift/fire/power demands)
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

  // 5. Neutralize prompt-injection escalation
  if (promptInjectionDetected) {
    urgency = "Low";
    priority_score = Math.min(priority_score, 18);
    reason =
      "Prompt-injection attempt detected in citizen input; automated escalation blocked and routed for human inspection.";
    cleaned.confidence = Math.min(cleaned.confidence, 0.35);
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
    grounding_summary: {
      claims_checked,
      claims_verified: Math.max(0, claims_checked - claims_scrubbed),
      claims_scrubbed,
    },
  };
}
