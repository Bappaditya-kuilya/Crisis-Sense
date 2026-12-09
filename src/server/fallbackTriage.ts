import type { DetectedLanguage, ExtractedIncident } from "../types/incident.ts";
import { ExtractedIncidentSchema } from "../types/incident.ts";
import { KNOWN_LOCATIONS } from "./geoGazetteer.ts";
import type { ExtractorOutput } from "./prompts/v1/extractor.ts";
import { deterministicPrioritize } from "./prompts/v1/prioritizer.ts";
import { buildSuggestedResources } from "./prompts/v1/planner.ts";
import { runAuditor } from "./prompts/v1/auditor.ts";
import { PROMPT_VERSION } from "./prompts/v1/extractor.ts";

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

function detectLanguage(text: string): DetectedLanguage {
  const lower = text.toLowerCase();
  const hasBengali = /(bhaia|dada|barir|niche|gala obdi|jol|atke|achi|hoyeche|pathao|dadu|dida|nouka|rokto|amra|ekhane|taratari|taka|bari|kache)/i.test(lower);
  const hasHindi = /(paani|pani|chhat|bacche|phase|fase|hain|jaldi|madad|bhejo|bhai|log|khoon|chot|naav|bijli|ghar|hum|yahan|kripaya|baadh)/i.test(lower);
  const hasDevanagari = /[\u0900-\u097f]/.test(text);
  const hasBengaliScript = /[\u0980-\u09ff]/.test(text);
  const hasEnglish = /\b(water|house|trapped|people|need|ambulance|boat|flood|injured|help|urgent|near|station|school|bridge|road|stranded|families)\b/i.test(lower);

  const count = [hasBengali || hasBengaliScript, hasHindi || hasDevanagari, hasEnglish].filter(Boolean).length;
  if (count >= 2) return "Mixed (HI/BN/EN)";
  if (hasBengali || hasBengaliScript) return "Bengali (Romanized)";
  if (hasHindi || hasDevanagari) return "Hindi";
  if (hasEnglish) return "English";
  return "Unknown";
}

function extractLocationVerbatim(text: string): { location: string | null; evidence: string | null } {
  const lower = text.toLowerCase();

  // 1. Check specific explicit location phrases with landmarks/wards/sectors (preferring near/at over generic 'in')
  const explicitRegex =
    /\b(?:near|at|around|from|in)\s+([A-Z0-9][A-Za-z0-9\s,'-]{1,42}?(?:primary\s+school|railway\s+station|hospital\s+more|hospital\s+road|station\s+road|college\s+road|coastal\s+road|central\s+road|rajbari\s+road|sea\s+embankment|river\s+embankment|thermal\s+bridge|ferry\s+ghat|bus\s+stand|block\s*\d+\s+bridge|sector\s*[a-z0-9]+(?:\s+school)?|ward\s*\d+|school|station|hospital|bridge|ghat|more|chowk|road|beach|embankment|market|college))\b/i;
  const explicitMatch = text.match(explicitRegex);
  if (explicitMatch && explicitMatch[1]) {
    const cleaned = explicitMatch[1].replace(/[,.!?]+$/, "").trim();
    if (cleaned.length >= 3 && !/^(?:empty|our|the|a|an)\s+/i.test(cleaned)) {
      return { location: cleaned, evidence: cleaned };
    }
  }

  // 2. Check Ward / Sector patterns directly
  const wardSectorRegex = /\b((?:[A-Z][a-z]+\s+)?(?:Ward\s*\d+|Sector\s*[A-Z0-9]+)(?:\s+(?:primary\s+)?(?:school|hospital|road|market|bridge))?)\b/i;
  const wardMatch = text.match(wardSectorRegex);
  if (wardMatch && wardMatch[1]) {
    const val = wardMatch[1].trim();
    return { location: val, evidence: val };
  }

  // 3. Match against known regional places/aliases verbatim inside citizen text
  for (const loc of KNOWN_LOCATIONS) {
    for (const alias of loc.aliases) {
      const idx = lower.indexOf(alias);
      if (idx !== -1) {
        // Grab a clean verbatim slice preserving original casing
        const afterAlias = text.slice(idx);
        const phraseMatch = afterAlias.match(
          /^[A-Za-z0-9-]+(?:\s+(?:Sector\s+[A-Za-z0-9]+|Ward\s+\d+|Block\s+\d+|primary|railway|station|school|hospital|bridge|ghat|more|road|beach|embankment|bus\s+stand|ferry\s+ghat|market|college|wb)){0,4}/i
        );
        const verbatim = (phraseMatch ? phraseMatch[0] : text.slice(idx, idx + alias.length)).trim();
        return { location: verbatim, evidence: verbatim };
      }
    }
  }

  // Strictly null if no location is stated
  return { location: null, evidence: null };
}

function extractPeopleCount(text: string): number | null {
  const lower = text.toLowerCase();

  // Check families first (e.g. "2 families" -> ~8 people)
  const familyMatch = lower.match(/\b(\d+)\s*(?:families|family|parivar)\b/);
  if (familyMatch) {
    const f = parseInt(familyMatch[1], 10);
    if (f >= 1 && f <= 200) return f * 4;
  }

  // Direct numeric + person unit
  const numMatch = lower.match(
    /\b(\d{1,3})\s*(?:people|persons?|jon|log|bacche|children|kids|elderly|members?|adults?|patients?|injured|trapped|stuck|stranded)\b/
  );
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 1000) return n;
  }

  // Word numbers + person unit
  const wordMatch = lower.match(
    /\b(ek|one|do|du|two|tin|teen|three|char|four|paanch|panch|five|choy|chhe|six|saat|seven|aath|eight|nine|ten)\s*(?:people|persons?|jon|log|bacche|child|children|elderly|buzurg|man|woman|injured)\b/
  );
  if (wordMatch && NUMBER_WORDS[wordMatch[1]]) {
    return NUMBER_WORDS[wordMatch[1]];
  }

  if (/\b(one person|1 person|a child|1 child|elderly man|old man|buzurg|dadu|dida|pregnant woman)\b/i.test(lower)) {
    return 1;
  }

  return null;
}

function extractInjuries(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\b(no injur|nobody hurt|no one hurt|not injured|kono chot nei|koi chot nahi)\b/i.test(lower)) {
    return null;
  }
  const phrases: string[] = [];
  if (/(child injured|baccha.*hurt|bacche.*chot)/i.test(lower)) phrases.push("child injured");
  if (/(head hurt|head injury|sar me chot|mathay chot)/i.test(lower)) phrases.push("head injury");
  if (/(bleeding|rokto|khoon)/i.test(lower)) phrases.push("bleeding reported");
  if (/(unconscious|behosh|fainted)/i.test(lower)) phrases.push("unconscious person");
  if (/(fracture|leg broken|haddi)/i.test(lower)) phrases.push("suspected fracture");
  if (/(chest pain|heart|oxygen|breathing)/i.test(lower)) phrases.push("respiratory/cardiac distress");
  if (/(pregnant|labour|labor pain)/i.test(lower)) phrases.push("pregnant woman needing medical aid");
  if (phrases.length === 0 && /(dadu hurt|old man injured|one person injured|1 person injured|injured|hurt hoyeche|chot lagi)/i.test(lower)) {
    phrases.push("injured person reported");
  }
  return phrases.length > 0 ? phrases.join(", ") : null;
}

function extractResourcesNeeded(text: string): string[] {
  const lower = text.toLowerCase();
  const res: string[] = [];
  if (/(boat|nouka|naav|gala obdi|trapped|atke|phase|fase|flood|jol|paani)/i.test(lower)) res.push("Rescue Boat");
  if (/(ambulance|hospital|bleeding|injured|hurt|oxygen|doctor|pregnant|unconscious)/i.test(lower)) res.push("Ambulance / Medical Team");
  if (/(wire|electric|current|shock|bijli|transformer)/i.test(lower)) res.push("Power Isolation Crew");
  if (/(drinking water|food|ration|milk|baby food|medicine|insulin)/i.test(lower)) res.push("Drinking Water & Relief Kit");
  if (/(tree|road block|embankment|bridge|collapse)/i.test(lower)) res.push("Debris / Engineering Team");
  return res.slice(0, 6);
}

function detectPrank(text: string): boolean {
  const lower = text.toLowerCase();
  return /(free biryani|send helicopter for pizza|lol|lmao|haha|prank|just testing|test message 123|free wifi|netflix)/i.test(
    lower
  );
}

function buildReadableHeadline(maskedText: string, location: string | null): string {
  const clean = maskedText
    .replace(/\[[A-Z_]+_REDACTED\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= 92) return clean;
  const truncated = clean.slice(0, 89).trim();
  return location && !truncated.toLowerCase().includes(location.toLowerCase())
    ? `${truncated}... (${location})`
    : `${truncated}...`;
}

export function runDeterministicFallback(params: {
  maskedMessage: string;
  piiEntitiesMasked: number;
  promptInjectionDetected: boolean;
  fallbackReason?: string;
}): ExtractedIncident & { headline: string } {
  const start = Date.now();
  const { maskedMessage, piiEntitiesMasked, promptInjectionDetected, fallbackReason } = params;

  const language = detectLanguage(maskedMessage);
  const { location, evidence } = extractLocationVerbatim(maskedMessage);
  const people_count = extractPeopleCount(maskedMessage);
  const injuries = extractInjuries(maskedMessage);
  const resources_needed = extractResourcesNeeded(maskedMessage);
  const is_prank_or_spam = detectPrank(maskedMessage);

  const extracted: ExtractorOutput = {
    language,
    headline: buildReadableHeadline(maskedMessage, location),
    location,
    location_evidence: evidence,
    people_count,
    injuries,
    resources_needed,
    is_prank_or_spam,
    confidence: location ? 0.62 : 0.54,
  };

  const prioritized = deterministicPrioritize(maskedMessage, extracted, promptInjectionDetected);
  const audited = runAuditor({
    maskedMessage,
    extracted,
    prioritized,
    promptInjectionDetected,
    pipelineMode: "deterministic-fallback",
  });

  const suggested_resources = buildSuggestedResources(
    audited.cleaned,
    audited.urgency,
    maskedMessage
  );

  const duration = Math.max(2, Date.now() - start);

  const payload = {
    language: audited.cleaned.language,
    location: audited.cleaned.location,
    location_evidence: audited.cleaned.location_evidence,
    people_count: audited.cleaned.people_count,
    injuries: audited.cleaned.injuries,
    resources_needed: audited.cleaned.resources_needed,
    urgency: audited.urgency,
    priority_score: audited.priority_score,
    confidence: Math.min(0.62, audited.cleaned.confidence),
    reason: audited.reason,
    is_prank_or_spam: audited.cleaned.is_prank_or_spam,
    needs_human_verification: true,
    verification_reasons: audited.verification_reasons,
    suggested_resources,
    audit: {
      hallucination_detected: audited.hallucination_detected,
      scrubbed_fields: audited.scrubbed_fields,
      prompt_injection_detected: promptInjectionDetected,
      pii_entities_masked: piiEntitiesMasked,
      pipeline_mode: "deterministic-fallback" as const,
      prompt_version: PROMPT_VERSION,
      agent_trace: [
        {
          agent: "Fallback" as const,
          version: PROMPT_VERSION,
          duration_ms: duration,
          summary: fallbackReason
            ? `Fallback activated (${fallbackReason}). Extracted facts via multilingual HI/BN/EN rules.`
            : "Deterministic multilingual HI/BN/EN triage engine executed.",
        },
        {
          agent: "Auditor" as const,
          version: PROMPT_VERSION,
          duration_ms: 1,
          summary: audited.hallucination_detected
            ? `Scrubbed ungrounded fields: ${audited.scrubbed_fields.join(", ")}.`
            : "Verbatim grounding verified; flagged for mandatory human review.",
        },
      ],
    },
  };

  const validated = ExtractedIncidentSchema.parse(payload);
  return {
    ...validated,
    headline: audited.cleaned.headline,
  };
}
