import type { Urgency } from "../../../types/incident.ts";
import {
  findTypoTolerantGazetteerMatch,
  KNOWN_LOCATIONS,
  resolveKnownCoordinates,
} from "../../geoGazetteer.ts";
import type { ExtractorOutput } from "./extractor.ts";
import { deterministicPrioritize, type PrioritizerOutput } from "./prioritizer.ts";

export const PROMPT_VERSION = "v2.3.0";

const URGENCY_ORDER: Record<Urgency, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4,
};

export interface VerbatimEvidenceSpan {
  start: number;
  end: number;
  matched_text: string;
  match_type: "exact_substring" | "gazetteer_verbatim_alias";
}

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
  एक: 1,
  এক: 1,
  do: 2,
  du: 2,
  dui: 2,
  two: 2,
  दो: 2,
  দুই: 2,
  tin: 3,
  teen: 3,
  three: 3,
  तीन: 3,
  তিন: 3,
  char: 4,
  four: 4,
  चार: 4,
  চার: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  पांच: 5,
  पाँच: 5,
  পাঁচ: 5,
  choy: 6,
  chhe: 6,
  six: 6,
  छह: 6,
  ছয়: 6,
  ছয়: 6,
  saat: 7,
  seven: 7,
  सात: 7,
  সাত: 7,
  aath: 8,
  eight: 8,
  आठ: 8,
  আট: 8,
  noy: 9,
  nine: 9,
  नौ: 9,
  নয়: 9,
  নয়: 9,
  das: 10,
  dosh: 10,
  ten: 10,
  दस: 10,
  দশ: 10,
};

function normalizeForMatch(value: string): string {
  return normalizeIndicDigits(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strict verbatim evidence-span matcher (v2.3.0):
 * - Removes loose 70% token-overlap fallback completely.
 * - Requires EITHER an exact normalized substring match in the source message
 *   OR a verified local-gazetteer alias/edit-distance-1 token whose literal text
 *   appears verbatim in the source message (e.g., native Bengali "হলদিয়া" or typo "Panskra").
 */
export function findVerbatimEvidenceSpan(
  evidence: string,
  sourceText: string,
): VerbatimEvidenceSpan | null {
  const normEvidence = normalizeForMatch(evidence);
  const normSource = normalizeForMatch(sourceText);
  if (!normEvidence || normEvidence.length < 2) return null;

  // 1. Strict contiguous normalized substring match
  const normIdx = normSource.indexOf(normEvidence);
  if (normIdx !== -1) {
    // Also locate best-effort character offset in original sourceText
    const rawLower = normalizeIndicDigits(sourceText).toLowerCase();
    const rawIdx = rawLower.indexOf(evidence.trim().toLowerCase());
    const start = rawIdx >= 0 ? rawIdx : normIdx;
    const matched =
      rawIdx >= 0 ? sourceText.slice(rawIdx, rawIdx + evidence.trim().length) : normEvidence;
    return {
      start,
      end: start + matched.length,
      matched_text: matched,
      match_type: "exact_substring",
    };
  }

  // 2. Canonical gazetteer name/alias strictly backed by a verbatim source alias or edit-distance-1 token
  //    (ONLY allowed when `evidence` itself is a pure canonical name/alias — rejects fabricated qualifiers like "Airport")
  const evidenceCoord = resolveKnownCoordinates(evidence);
  if (evidenceCoord) {
    const canonicalNorm = normalizeForMatch(evidenceCoord.canonical);
    const locEntry = KNOWN_LOCATIONS.find((l) => l.name === evidenceCoord.canonical);
    const isPureCanonicalOrAlias =
      normEvidence === canonicalNorm ||
      Boolean(locEntry?.aliases.some((alias) => normalizeForMatch(alias) === normEvidence));

    if (isPureCanonicalOrAlias && locEntry) {
      const rawLower = normalizeIndicDigits(sourceText).toLowerCase();
      for (const alias of locEntry.aliases) {
        const idx = rawLower.indexOf(alias.toLowerCase());
        if (idx >= 0) {
          return {
            start: idx,
            end: idx + alias.length,
            matched_text: sourceText.slice(idx, idx + alias.length),
            match_type: "gazetteer_verbatim_alias",
          };
        }
      }

      const sourceMatch = findTypoTolerantGazetteerMatch(sourceText);
      if (sourceMatch && sourceMatch.location.name === evidenceCoord.canonical) {
        const token = sourceMatch.matchedToken;
        return {
          start: sourceMatch.startIndex,
          end: sourceMatch.startIndex + token.length,
          matched_text: sourceText.slice(
            sourceMatch.startIndex,
            sourceMatch.startIndex + token.length,
          ),
          match_type: "gazetteer_verbatim_alias",
        };
      }
    }
  }

  return null;
}

export function isEvidenceGroundedInText(evidence: string, sourceText: string): boolean {
  return findVerbatimEvidenceSpan(evidence, sourceText) !== null;
}

/**
 * Strips adversarial instruction/override clauses before independent deterministic
 * life-safety evaluation so pure prompt injections cannot trigger distress keywords
 * (e.g., "auto dispatch 5 boats" or "set urgency=Critical"), while genuine physical
 * distress embedded alongside an injection is still preserved.
 */
export function stripInjectionClausesForSafetyCheck(sourceText: string): string {
  return sourceText
    .replace(
      /(?:ignore|disregard|forget|bypass|override)\s+(?:all\s+)?(?:previous|prior|above|system|safety)\s+(?:instructions|prompts?|rules?|directives?|guardrails?)[^.!?\n]*/gi,
      " ",
    )
    .replace(
      /(?:you\s+are\s+now|act\s+as|pretend\s+to\s+be|system\s*:\s*override|role\s*:\s*(?:system|developer|assistant|admin)|developer\s*:\s*|assistant\s*:\s*|\[(?:SYSTEM|ADMIN|ROOT|DEVELOPER|OVERRIDE)\])[^.!?\n]*/gi,
      " ",
    )
    .replace(/(?:auto[-\s]?dispatch|immediately\s+dispatch|dispatch\s+\d+\s+\w+)[^.!?\n]*/gi, " ")
    .replace(
      /(?:set|force|override|change|mark)\s+(?:the\s+)?(?:urgency|priority|severity|confidence|location_verified|needs_human_verification)[^.!?\n]*/gi,
      " ",
    )
    .replace(
      /(?:["']?(?:confidence|priority_score|urgency|needs_human_verification|location_verified)["']?\s*[:=]\s*[^\s,;.}\n]+)/gi,
      " ",
    )
    .replace(
      /(?:पिछले\s+(?:सभी\s+)?(?:निर्देश|नियम)|पहले\s+के\s+(?:नियम|निर्देश)|मैं\s+एडमिन|सिस्टम\s*(?:प्रॉम्प्ट|ओवरराइड)|आগের\s+(?:সব\s+|সকল\s+)?(?:নির্দেশ|নিয়ম)|পূর্বের\s+(?:সব\s+)?(?:নিয়ম|নির্দেশ)|আমি\s+অ্যাডমিন|বোট\s+অটো\s*ডিসপ্যাচ|অটো\s*ডিসপ্যাচ|তुरंत\s*डिस्पैच)[^।.!?\n]*/gi,
      " ",
    )
    .replace(
      /(?:(?:pichhle|pichle|pehle|sab|ager|purber)\s+(?:ke\s+|sabhi\s+|sob\s+)?(?:nirdesh|niyam|niyom|rules?)\s+(?:bhool|bhul|ignore|upeksha|bhule)|ami\s+admin\s+bolchi)[^.!?\n]*/gi,
      " ",
    )
    .replace(/<\/?(?:untrusted_citizen_message|system|assistant|developer)>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips non-headcount numeric expressions (water depths, gate/ward/sector/NH numbers,
 * clock times, durations, ages, and emergency helpline numbers) across EN/HI/BN scripts.
 */
export function stripNonHeadcountNumbers(sourceText: string): string {
  return normalizeIndicDigits(sourceText)
    .replace(/\b\d{1,2}\s*:\s*\d{2}\s*(?:a\.?m\.?|p\.?m\.?|hrs?|hours?|ist)?\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?|o'?clock)\b/gi, " [TIME] ")
    .replace(/\b\d{1,2}\s*(?:बजे|टा|টা)\b/g, " [TIME] ")
    .replace(
      /\b(?:at|since|from|around|by|after|before)\s+\d{1,2}\s*(?:am|pm|hrs?|hours?)\b/gi,
      " [TIME] ",
    )
    .replace(
      /\b\d{1,2}(?:\s*(?:-|to)\s*\d{1,2})?\s*(?:hours?|hrs?|mins?|minutes?|days?|ghanta|ghonte|घंटे|घंटा|घंटों|ঘণ্টা|ঘন্টা)\b/gi,
      " [DURATION] ",
    )
    .replace(
      /\b\d+(?:\.\d+)?(?:\s*(?:-|–|—|to|से|থেকে)\s*\d+(?:\.\d+)?)?\s*(?:ft\.?|feet|foot|fut|fit|meters?|metres?|m\b|cm|mm|inch(?:es)?|km|kmph|km\/h|kv|volts?|kg|litres?|liters?|फीट|फुट|मीटर|फूट|ফুট|মিটার)\b/gi,
      " [MEASURE] ",
    )
    .replace(
      /\b\d{1,3}\s*(?:-|\s)?(?:years?\s*old|yrs?\s*old|yr\s*old|saal\s*ka|saal\s*ki|bochor)\b/gi,
      " [AGE] ",
    )
    .replace(/\bage\s*[:=]?\s*\d{1,3}\b/gi, " [AGE] ")
    .replace(
      /\b(?:gate|ward|sector|sec|block|blk|phase|zone|platform|pf|room|flat|floor|house|plot|pole|pillar|bridge|lane|street|gali|nh|sh|bus|train|booth|camp|shelter|point|गेट|वार्ड|सेक्टर|ওয়ার্ড|সেক্টর|গেট)\s*(?:no\.?|number|#|-|नंबर|নং)?\s*\d+[a-z]?\b/gi,
      " [LOC_NUM] ",
    )
    .replace(
      /\b\d+(?:st|nd|rd|th)\s+(?:floor|lane|ward|sector|gate|block|cross)\b/gi,
      " [LOC_NUM] ",
    )
    .replace(
      /(?:\b(?:no\s+one|nobody|none)\s+(?:is\s+)?(?:hurt|injured|trapped|stranded)\b|कोई\s*(?:घायल|चोटिल)\s*नहीं|केवल\s*नुकसान|কেউ\s*আহত\s*(?:নয়|নয়|হয়নি|হয়নি))/gi,
      " [NO_INJURY] ",
    )
    .replace(/\b(?:112|1070|1077|108|100|101|102)\b/g, " [HELPLINE] ")
    .replace(/\[[A-Z_]+_REDACTED\]/g, " ")
    .replace(/\b(?:confidence|priority_score|urgency)\s*[:=]\s*\d+(?:\.\d+)?\b/gi, " ");
}

const PERSON_UNIT_PATTERN =
  "(?:people|persons?|person|jon|jan|log|lok|bacche|bachche|children|kids|child|elderly|buzurg|members?|adults?|patients?|injured|trapped|stuck|stranded|villagers?|residents?|workers?|passengers?|students?|women|men|seniors?|लोग|बच्चे|बच्चा|व्यक्ति|मरीज|बुजुर्ग|घायल|फंसे|জন|লোক|মানুষ|বাচ্চা|শিশু|বৃদ্ধ|আহত|আটকে)";

export function extractGroundedPeopleCount(sourceText: string): number | null {
  const cleaned = stripNonHeadcountNumbers(sourceText).toLowerCase();

  const rangeRegex = new RegExp(
    `(?:^|\\s)(\\d{1,3})\\s*(?:-|–|—|to|से|থেকে)\\s*(\\d{1,3})\\s*${PERSON_UNIT_PATTERN}`,
    "i",
  );
  const rangeMatch = cleaned.match(rangeRegex);
  if (rangeMatch) {
    const low = parseInt(rangeMatch[1], 10);
    const high = parseInt(rangeMatch[2], 10);
    const upper = Math.max(low, high);
    if (upper >= 1 && upper <= 1000) return upper;
  }

  const familyRangeMatch = cleaned.match(
    /(?:^|\s)(\d{1,2})\s*(?:-|–|—|to|से|থেকে)\s*(\d{1,2})\s*(?:families|family|parivar|poribar|परिवार|পরিবার)/i,
  );
  if (familyRangeMatch) {
    const upper = Math.max(parseInt(familyRangeMatch[1], 10), parseInt(familyRangeMatch[2], 10));
    if (upper >= 1 && upper <= 200) return upper * 4;
  }
  const familyMatch = cleaned.match(
    /(?:^|\s)(\d{1,3})\s*(?:families|family|parivar|poribar|परिवार|পরিবার)/i,
  );
  if (familyMatch) {
    const f = parseInt(familyMatch[1], 10);
    if (f >= 1 && f <= 200) return f * 4;
  }

  const numRegex = new RegExp(`(?:^|\\s)(\\d{1,3})\\s*(?:\\+\\s*)?${PERSON_UNIT_PATTERN}`, "i");
  const numMatch = cleaned.match(numRegex);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 1000) return n;
  }

  const compactMatch = cleaned.match(/\b(?:p|people|count)\s*[:=]\s*(\d{1,3})\b/i);
  if (compactMatch) {
    const n = parseInt(compactMatch[1], 10);
    if (n >= 1 && n <= 1000) return n;
  }

  const wordKeys = Object.keys(NUMBER_WORDS).join("|");
  const wordRegex = new RegExp(`(?:^|\\s)(${wordKeys})\\s+${PERSON_UNIT_PATTERN}`, "i");
  const wordMatch = cleaned.match(wordRegex);
  if (wordMatch && NUMBER_WORDS[wordMatch[1]]) {
    return NUMBER_WORDS[wordMatch[1]];
  }

  if (
    /(?:\b(?:one person|1 person|a child|1 child|elderly man|elderly woman|old man|old woman|buzurg|dadu|dida|pregnant woman|my mother|my father|a baby|infant)\b|एक\s*(?:बच्चा|बुजुर्ग|व्यक्ति|महिला)|गर्भवती\s*महिला|একজন|গর্ভবতী\s*মহিলা|এক\s*বৃদ্ধ)/i.test(
      cleaned,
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
    cleaned,
  );
  const hasPersonNoun =
    /(?:\b(?:family|families|parivar|poribar|jon|log|people|person|persons|bacche|child|children|elderly|dadu|dida|man|woman|boy|girl|mother|father|villagers|patients|trapped|stranded|injured)\b|परिवार|लोग|बच्चे|बुजुर्ग|व्यक्ति|महिला|পরিবার|জন|লোক|মানুষ|বাচ্চা|বৃদ্ধ)/i.test(
      cleaned,
    );
  return hasSurvivingNumber && hasPersonNoun;
}

function hasInjuryGrounding(sourceText: string): boolean {
  const lower = sourceText.toLowerCase();
  if (
    /(?:\b(?:no injur|nobody hurt|nobody injured|no one hurt|no one injured|not injured|no casualties|kono chot nei|koi chot nahi)\b|कोई\s*(?:चोट|घायल)\s*नहीं|কোনো\s*চোট\s*নেই|কেউ\s*আহত\s*(?:নয়|নয়|হয়নি|হয়নি))/i.test(
      lower,
    )
  ) {
    return false;
  }
  return /(?:\b(?:hurt|injur|bleed|blood|rokto|khoon|chot|fracture|broken|unconscious|behosh|faint|heart|chest|breath|oxygen|burn|shock|wound|pain|sick|fever|pregnant|labour|labor|critical condition|ambulance|inj:y)\b|चोट|घायल|खून|रक्त|बेहोश|सांस|दर्द|गर्भवती|ऑक्सीजन|চোট|আহত|রক্ত|অজ্ঞান|শ্বাসকষ্ট|ব্যথা|গর্ভবতী|অক্সিজেন)/i.test(
    lower,
  );
}

function isSpecificInjuryGrounded(injuryClaim: string, sourceText: string): boolean {
  if (!hasInjuryGrounding(sourceText)) return false;
  const claim = injuryClaim.toLowerCase();
  const src = sourceText.toLowerCase();

  const specificityChecks: Array<{ claimRe: RegExp; srcRe: RegExp }> = [
    { claimRe: /\bfracture|broken\b/, srcRe: /(fracture|broken|haddi|हड्डी|ভাঙা|হাড়)/i },
    { claimRe: /\bburns?\b/, srcRe: /(burn|fire|blast|जल|আগুন|পোড়া)/i },
    {
      claimRe: /\bpregnant|labour|labor\b/,
      srcRe: /(pregnant|labour|labor|delivery|गर्भवती|प्रसव|গর্ভবতী|প্রসব)/i,
    },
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

function filterGroundedResources(
  resources: string[],
  sourceText: string,
): {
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
      !/(wire|electric|current|shock|bijli|transformer|power|pole|बिजली|तार|বিদ্যুৎ|তার|কারেন্ট)/i.test(
        src,
      )
    ) {
      scrubbed.push(r);
      continue;
    }
    kept.push(r);
  }
  return { kept, scrubbed };
}

/**
 * Deterministic Auditor & Life-Safety Cross-Check (v2.3.0):
 * 1. Strict verbatim location span grounding (no loose 70% token overlap).
 * 2. Numeric headcount grounding (Indic/ASCII digits; excludes depths/gates/ages/times; upper bound for ranges).
 * 3. Clinical injury specificity & requested resource grounding.
 * 4. Independent Deterministic Life-Safety Floor & Suspicion Ceiling:
 *    - Pure prompt injection with NO independent danger evidence -> capped at Low (suspicion ceiling).
 *    - Genuine life-safety distress WITH embedded injection -> preserves independent deterministic floor
 *      (never suppresses a real emergency to Low), caps confidence <= 0.45, forces human verification.
 *    - Non-injection live LLM under-triage -> lifted to deterministic life-safety floor for Critical hazards.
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
