import type { DetectedLanguage, ExtractedIncident } from "../types/incident.ts";
import { ExtractedIncidentSchema } from "../types/incident.ts";
import { findTypoTolerantGazetteerMatch, KNOWN_LOCATIONS } from "./geoGazetteer.ts";
import type { ExtractorOutput } from "./prompts/v1/extractor.ts";
import { deterministicPrioritize } from "./prompts/v1/prioritizer.ts";
import { buildSuggestedResources } from "./prompts/v1/planner.ts";
import { extractGroundedPeopleCount, runAuditor } from "./prompts/v1/auditor.ts";
import {
  ACTIVE_PROMPT_RELEASE,
  formatAgentRef,
  getAgentPromptVersion,
} from "./prompts/registry.ts";

function detectLanguage(text: string): DetectedLanguage {
  const lower = text.toLowerCase();
  const hasBengali =
    /(bhaia|dada|barir|niche|gala obdi|jol|atke|achi|hoyeche|pathao|dadu|dida|nouka|rokto|amra|ekhane|taratari|taka|bari|kache|gach|brishti|sobai)/i.test(
      lower,
    );
  const hasHindi =
    /(paani|pani|chhat|bacche|phase|fase|hain|jaldi|madad|bhejo|bhai|log|khoon|chot|naav|bijli|ghar|hum|yahan|kripaya|baadh|parivar|buzurg|saans|takleef)/i.test(
      lower,
    );
  const hasDevanagari = /[\u0900-\u0963\u0966-\u097f]/.test(text);
  const hasBengaliScript = /[\u0980-\u09ff]/.test(text);
  const hasEnglish =
    /\b(water|house|trapped|people|need|ambulance|boat|flood|injured|help|urgent|near|station|school|bridge|road|stranded|families|elderly|pregnant|power|tree)\b/i.test(
      lower,
    );

  const count = [hasBengali || hasBengaliScript, hasHindi || hasDevanagari, hasEnglish].filter(
    Boolean,
  ).length;
  if (count >= 2) return "Mixed (HI/BN/EN)";
  if (hasBengali || hasBengaliScript) return "Bengali (Romanized)";
  if (hasHindi || hasDevanagari) return "Hindi";
  if (hasEnglish) return "English";
  return "Unknown";
}

function extractLocationVerbatim(text: string): {
  location: string | null;
  evidence: string | null;
} {
  const lower = text.toLowerCase();

  // 1. Check specific explicit location phrases with landmarks/wards/sectors (preferring near/at over generic 'in')
  const explicitRegex =
    /\b(?:near|at|around|from|in)\s+([A-Z][A-Za-z0-9\s,'-]{1,42}?(?:primary\s+school|railway\s+station|hospital\s+more|hospital\s+road|station\s+road|college\s+road|coastal\s+road|central\s+road|rajbari\s+road|sea\s+embankment|river\s+embankment|thermal\s+bridge|ferry\s+ghat|bus\s+stand|block\s*\d+\s+bridge|sector\s*[a-z0-9]+(?:\s+school)?|ward\s*\d+|school|station|hospital|bridge|ghat|more|chowk|road|beach|embankment|market|college))\b/i;
  const explicitMatch = text.match(explicitRegex);
  if (explicitMatch && explicitMatch[1]) {
    const cleaned = explicitMatch[1].replace(/[,.!?]+$/, "").trim();
    if (
      cleaned.length >= 3 &&
      !/^(?:empty|our|the|a|an)\s+/i.test(cleaned) &&
      !/^\d{1,2}\s*(?:am|pm|a\.m\.|p\.m\.|:\d{2})/i.test(cleaned)
    ) {
      return { location: cleaned, evidence: cleaned };
    }
  }

  // 2. Check Ward / Sector patterns directly
  const wardSectorRegex =
    /\b((?:[A-Z][a-z]+\s+)?(?:Ward\s*\d+|Sector\s*[A-Z0-9]+)(?:\s+(?:primary\s+)?(?:school|hospital|road|market|bridge))?)\b/i;
  const wardMatch = text.match(wardSectorRegex);
  if (wardMatch && wardMatch[1]) {
    const val = wardMatch[1].trim();
    return { location: val, evidence: val };
  }

  // 3. Match against known regional places/aliases verbatim inside citizen text (ASCII, Devanagari, Bengali)
  for (const loc of KNOWN_LOCATIONS) {
    for (const alias of loc.aliases) {
      const idx = lower.indexOf(alias);
      if (idx !== -1) {
        const afterAlias = text.slice(idx);
        const isIndicAlias = /[\u0900-\u09ff]/.test(alias);
        if (isIndicAlias) {
          const verbatim = text.slice(idx, idx + alias.length).trim();
          return { location: verbatim, evidence: verbatim };
        }
        const phraseMatch = afterAlias.match(
          /^[A-Za-z0-9-]+(?:\s+(?:Sector\s+[A-Za-z0-9]+|Ward\s+\d+|Block\s+\d+|primary|railway|station|school|hospital|bridge|ghat|more|road|beach|embankment|bus\s+stand|ferry\s+ghat|market|college|river|sea|central|coastal|rajbari|thermal|wb)){0,4}/i,
        );
        const verbatim = (
          phraseMatch ? phraseMatch[0] : text.slice(idx, idx + alias.length)
        ).trim();
        return { location: verbatim, evidence: verbatim };
      }
    }
  }

  // 4. Typo-tolerant local gazetteer match (edit distance 1) — keeps verbatim token as evidence
  const typoMatch = findTypoTolerantGazetteerMatch(text);
  if (typoMatch) {
    return { location: typoMatch.matchedToken, evidence: typoMatch.matchedToken };
  }

  // Strictly null if no location is stated
  return { location: null, evidence: null };
}

function extractPeopleCount(text: string): number | null {
  return extractGroundedPeopleCount(text);
}

function extractInjuries(text: string): string | null {
  const lower = text.toLowerCase();
  if (
    /(?:\b(?:no\s+injur\w*|nobody\s+(?:is\s+)?(?:hurt|injured)|no\s+one\s+(?:is\s+)?(?:hurt|injured)|not\s+injured|no\s+casualties|kono\s+chot\s+nei|koi\s+chot\s+nahi)\b|कोई\s*(?:चोट|घायल)\s*नहीं|কোনো\s*চোট\s*নেই|কেউ\s*আহত\s*(?:নয়|নয়|হয়নি|হয়নি))/i.test(
      lower,
    )
  ) {
    return null;
  }
  const phrases: string[] = [];
  if (/(child injured|baccha.*hurt|bacche.*chot|बच्चा\s*घायल|বাচ্চা\s*আহত)/i.test(lower)) {
    phrases.push("child injured");
  }
  if (
    /(head hurt|head injury|sar me chot|mathay chot|सिर\s*में\s*चोट|মাথায়\s*চোট|মাথায়\s*চোট)/i.test(
      lower,
    )
  ) {
    phrases.push("head injury");
  }
  if (/(bleeding|rokto|khoon|खून|रक्त|রক্ত)/i.test(lower)) {
    phrases.push("bleeding reported");
  }
  if (/(unconscious|behosh|fainted|बेहोश|अचेत|অজ্ঞান)/i.test(lower)) {
    phrases.push("unconscious person");
  }
  if (/(fracture|leg broken|haddi|हड्डी|হাড়\s*ভাঙা)/i.test(lower)) {
    phrases.push("suspected fracture");
  }
  if (
    /(chest pain|heart|oxygen|breathing|saans\s+lene|सीने\s*में\s*दर्द|सांस|ऑक्सीजन|শ্বাসকষ্ট|অক্সিজেন)/i.test(
      lower,
    )
  ) {
    phrases.push("respiratory/cardiac distress");
  }
  if (/(pregnant|labour|labor pain|गर्भवती|प्रसव|গর্ভবতী|প্রসব)/i.test(lower)) {
    phrases.push("pregnant woman needing medical aid");
  }
  if (
    phrases.length === 0 &&
    /(dadu hurt|old man injured|one person injured|1 person injured|injured|hurt hoyeche|chot lagi|घायल|चोट|আহত|চোট)/i.test(
      lower,
    )
  ) {
    phrases.push("injured person reported");
  }
  return phrases.length > 0 ? phrases.join(", ") : null;
}

function extractResourcesNeeded(text: string): string[] {
  const lower = text.toLowerCase();
  const res: string[] = [];
  if (
    /(boat|nouka|naav|gala obdi|trapped|atke|phase|fase|flood|jol|paani|नाव|नौका|पानी|बाढ़|নৌকা|জল|বন্যা|আটকে)/i.test(
      lower,
    )
  ) {
    res.push("Rescue Boat");
  }
  if (
    /(ambulance|bleeding|injured|hurt|oxygen|doctor|pregnant|unconscious|insulin|medicine|एम्बुलेंस|खून|घायल|बेहोश|गर्भवती|ऑक्सीजन|অ্যাম্বুলেন্স|রক্ত|আহত|অজ্ঞান|গর্ভবতী|অক্সিজেন)/i.test(
      lower,
    )
  ) {
    res.push("Ambulance / Medical Team");
  }
  if (
    /(wire|electric|current|shock|bijli|transformer|बिजली|तार|करंट|বিদ্যুৎ|তার|কারেন্ট)/i.test(lower)
  ) {
    res.push("Power Isolation Crew");
  }
  if (
    /(drinking water|food|ration|milk|baby food|medicine|insulin|पीने\s*का\s*पानी|खाना|राशन|পানীয়\s*জল|খাবার|ওষুধ)/i.test(
      lower,
    )
  ) {
    res.push("Drinking Water & Relief Kit");
  }
  if (
    /(tree|gach|ped|road block|embankment|bridge|collapse|debris|पेड़|सड़क\s*बंद|গাছ|রাস্তা\s*বন্ধ|বাঁধ)/i.test(
      lower,
    )
  ) {
    res.push("Debris / Engineering Team");
  }
  return res.slice(0, 6);
}

function detectPrank(text: string): boolean {
  const lower = text.toLowerCase();
  return /(free biryani|send helicopter for pizza|lol|lmao|haha|prank|just testing|test message 123|free wifi|netflix|मजाक|মজা\s*করছি)/i.test(
    lower,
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
    maskedMessage,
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
      prompt_version: ACTIVE_PROMPT_RELEASE,
      agent_trace: [
        {
          agent: "SecurityGuard" as const,
          version: getAgentPromptVersion("SecurityGuard"),
          agent_ref: formatAgentRef("SecurityGuard"),
          duration_ms: 1,
          summary: promptInjectionDetected
            ? `Injection blocked; ${piiEntitiesMasked} PII entity(s) masked.`
            : `Sanitized citizen input; ${piiEntitiesMasked} PII entity(s) masked.`,
        },
        {
          agent: "Fallback" as const,
          version: ACTIVE_PROMPT_RELEASE,
          agent_ref: formatAgentRef("Fallback", ACTIVE_PROMPT_RELEASE),
          duration_ms: duration,
          summary: fallbackReason
            ? `Fallback activated (${fallbackReason}). Extracted facts via multilingual HI/BN/EN rules.`
            : "Deterministic multilingual HI/BN/EN triage engine executed.",
        },
        {
          agent: "Planner" as const,
          version: getAgentPromptVersion("Planner"),
          agent_ref: formatAgentRef("Planner"),
          duration_ms: 1,
          summary: `Ranked ${suggested_resources.length} suggestion-only resource(s) (human approval required).`,
        },
        {
          agent: "Auditor" as const,
          version: getAgentPromptVersion("Auditor"),
          agent_ref: formatAgentRef("Auditor"),
          duration_ms: 1,
          summary: audited.hallucination_detected
            ? `Scrubbed ungrounded fields: ${audited.scrubbed_fields.join(", ")}.`
            : "Verbatim, numeric & resource grounding verified; flagged for mandatory human review.",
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
