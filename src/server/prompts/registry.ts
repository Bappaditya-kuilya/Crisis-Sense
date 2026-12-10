export interface DeprecatedPromptVersion {
  version: string;
  deprecated_at: string;
  reason: string;
}

export interface PromptModuleEntry {
  agent: string;
  active_version: string;
  deprecated_versions: DeprecatedPromptVersion[];
  module_path: string;
  purpose: string;
  guardrails: string[];
  changelog: Array<{ version: string; summary: string }>;
}

export interface PromptRegistry {
  active_release: string;
  schema_contract: "strict-zod-json";
  modules: PromptModuleEntry[];
}

export const ACTIVE_PROMPT_RELEASE = "v2.2.0";

export const PROMPT_REGISTRY: PromptRegistry = {
  active_release: ACTIVE_PROMPT_RELEASE,
  schema_contract: "strict-zod-json",
  modules: [
    {
      agent: "SecurityGuard",
      active_version: "v2.2.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-10",
          reason: "Superseded by Aadhaar/PAN redaction and zero-width Unicode stripping.",
        },
        {
          version: "v2.0.0",
          deprecated_at: "2026-04-01",
          reason: "Superseded by multilingual EN/HI/BN injection rules and forced confidence:1 blocking.",
        },
        {
          version: "v2.1.0",
          deprecated_at: "2026-04-15",
          reason: "Superseded by NFKC homoglyph normalization, Indic-digit phone masking, and UPI/IFSC/Passport PII redaction.",
        },
      ],
      module_path: "src/server/security.ts",
      purpose: "NFKC-hardened PII masking (phones, Indic digits, Aadhaar, PAN, UPI, IFSC, Passport, emails), 4-pass XSS stripping, and multilingual prompt-injection defense.",
      guardrails: [
        "Masks Indian mobile numbers (including spaced and Devanagari/Bengali digits), Aadhaar, PAN, UPI IDs, IFSC, Passport, and emails before LLM invocation",
        "Applies NFKC normalization + invisible-character stripping to defeat homoglyph injection/XSS evasion",
        "Wraps untrusted citizen text in <untrusted_citizen_message> boundary tags",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Initial phone/email PII masking and script tag sanitization." },
        { version: "v2.0.0", summary: "Added Aadhaar/PAN redaction, 4-pass XSS, and Unicode zero-width stripping." },
        { version: "v2.1.0", summary: "Added Hindi/Bengali injection corpus rules, role-spoof guards, and forced-JSON overrides." },
        { version: "v2.2.0", summary: "Added NFKC homoglyph defense, Devanagari/Bengali digit PII masking, and UPI/IFSC/Passport redaction." },
      ],
    },
    {
      agent: "VisionHazardInspector",
      active_version: "v2.0.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced with explicit prohibition against inferring geographic locations from imagery.",
        },
      ],
      module_path: "src/server/orchestrator.ts",
      purpose: "Inspects optional disaster field photos for flood depth, downed powerlines, and trapped people.",
      guardrails: [
        "Strictly forbidden from guessing or inferring geographic locations from images",
        "Returns null location evidence when image has no text corroboration",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Initial multimodal hazard inspection schema." },
        { version: "v2.0.0", summary: "Tightened zero-location-hallucination guardrail for field imagery." },
      ],
    },
    {
      agent: "Extractor",
      active_version: "v2.0.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced after adding Banglish/Hinglish cues and verbatim location_evidence enforcement.",
        },
      ],
      module_path: "src/server/prompts/v1/extractor.ts",
      purpose: "Extracts language, verbatim location evidence, people count, injuries, and requested resources.",
      guardrails: [
        "Zero hallucination: unknown fields remain null",
        "Requires verbatim substring evidence for any extracted location",
        "Detects mixed Hindi/Bengali/Banglish/English code-switched distress reports",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Structured JSON extraction with Hindi/Bengali/English support." },
        { version: "v2.0.0", summary: "Added Banglish romanized idiom cues and verbatim location_evidence enforcement." },
      ],
    },
    {
      agent: "Prioritizer",
      active_version: "v2.2.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced with calibrated flood-entrapment, infant/elderly medical, and live-wire weights.",
        },
        {
          version: "v2.0.0",
          deprecated_at: "2026-04-15",
          reason: "Superseded by native Devanagari/Bengali lexicons, landmark-safe hospital matching, and calibrated rooftop stranding vs active entrapment.",
        },
      ],
      module_path: "src/server/prompts/v1/prioritizer.ts",
      purpose: "Assigns Critical/High/Medium/Low urgency, 0-100 priority score, and concise operator reason.",
      guardrails: [
        "Deterministic rubric caps prank/spam and prompt-injection reports at Low urgency",
        "Supports English, Hinglish, Banglish, Devanagari Hindi, and Bengali Unicode scripts",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Four-tier urgency rubric with rationale output." },
        { version: "v2.0.0", summary: "Calibrated flood-entrapment, infant/elderly medical, and electrocution escalation weights." },
        { version: "v2.2.0", summary: "Added native Devanagari/Bengali lexicons, negated-injury precision, and calibrated rooftop stranding separation." },
      ],
    },
    {
      agent: "Deduper",
      active_version: "v2.2.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced after adding hard missing-location refusal and multi-report provenance tracking.",
        },
        {
          version: "v2.0.0",
          deprecated_at: "2026-04-15",
          reason: "Superseded by typo-tolerant edit-distance-1 token matching, cross-script canonical merge, recency decay, and resolved-cluster isolation.",
        },
      ],
      module_path: "src/server/prompts/v1/deduper.ts",
      purpose: "Merges duplicate reports referring to the same active real-world incident cluster.",
      guardrails: [
        "Hard gate: NEVER merges when location or verbatim location_evidence is missing",
        "Isolates resolved, rejected, and prank clusters from new active distress reports",
        "Uses Levenshtein edit-distance-1 location matching, resource overlap, and 6-hour recency decay",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Location-keyed cluster merge check." },
        { version: "v2.0.0", summary: "Added hard missing-location refusal and multi-report provenance tracking." },
        { version: "v2.2.0", summary: "Added typo-tolerant token Jaccard, cross-script canonical alignment, resource overlap, recency decay, and resolved-cluster isolation." },
      ],
    },
    {
      agent: "Planner",
      active_version: "v2.0.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced with NDRF boat, 108 ambulance, and coastal shelter triage mappings.",
        },
      ],
      module_path: "src/server/prompts/v1/planner.ts",
      purpose: "Generates ranked response team and resource suggestions tailored to hazard context.",
      guardrails: [
        "Suggestion-only output — strictly prohibits automated dispatch",
        "Human incident commander approval logged separately in audit trail",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Priority-ordered resource recommendations." },
        { version: "v2.0.0", summary: "Mapped recommendations to NDRF boats, medical teams, and coastal shelter triage." },
      ],
    },
    {
      agent: "Auditor",
      active_version: "v2.2.0",
      deprecated_versions: [
        {
          version: "v1.0.0",
          deprecated_at: "2026-03-15",
          reason: "Replaced after adding deterministic substring grounding proof and verified-only map gate.",
        },
        {
          version: "v2.0.0",
          deprecated_at: "2026-04-01",
          reason: "Superseded by numeric headcount grounding (water depth/gate/time exclusion + range upper bound).",
        },
        {
          version: "v2.1.0",
          deprecated_at: "2026-04-15",
          reason: "Superseded by Indic-digit normalization, clinical injury specificity checks, and resource grounding.",
        },
      ],
      module_path: "src/server/prompts/v1/auditor.ts",
      purpose: "Verifies location, numeric headcount, injury specificity, and resource grounding; flags low-confidence or adversarial reports.",
      guardrails: [
        "Strips any hallucinated location, injury claim, or ungrounded resource not evidenced in the message",
        "Normalizes Devanagari/Bengali digits and excludes water depths, ages, gate/ward numbers, and clock times from headcount",
        "Routes low-confidence, unlocated, or prank/injection reports to Needs human verification",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Post-extraction verification flagger." },
        { version: "v2.0.0", summary: "Added deterministic substring grounding proof and verified-only map gate." },
        { version: "v2.1.0", summary: "Added strict numeric headcount grounding excluding depths/gates/times and taking range upper bounds." },
        { version: "v2.2.0", summary: "Added Indic-digit normalization, clinical injury specificity checks, resource grounding, and per-claim audit counts." },
      ],
    },
  ],
};

export function getAgentPromptVersion(agent: string): string {
  const normalized = agent === "Vision" ? "VisionHazardInspector" : agent;
  const found = PROMPT_REGISTRY.modules.find((m) => m.agent === normalized);
  return found?.active_version ?? ACTIVE_PROMPT_RELEASE;
}

export function formatAgentRef(agent: string, version?: string): string {
  return `${agent}@${version ?? getAgentPromptVersion(agent)}`;
}
