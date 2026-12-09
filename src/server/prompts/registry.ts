export interface PromptModuleEntry {
  agent: string;
  active_version: string;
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

export const ACTIVE_PROMPT_RELEASE = "v2.0.0";

export const PROMPT_REGISTRY: PromptRegistry = {
  active_release: ACTIVE_PROMPT_RELEASE,
  schema_contract: "strict-zod-json",
  modules: [
    {
      agent: "SecurityGuard",
      active_version: "v2.0.0",
      module_path: "src/server/security.ts",
      purpose: "PII masking (phones, Aadhaar, emails), HTML/XSS stripping, and prompt-injection isolation.",
      guardrails: [
        "Masks Indian mobile/landline numbers and Aadhaar IDs before LLM invocation",
        "Wraps untrusted citizen text in <untrusted_citizen_message> boundary tags",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Initial phone/email PII masking and script tag sanitization." },
        { version: "v2.0.0", summary: "Added Aadhaar redaction, multi-pattern prompt-injection flagging, and advisory sanitization." },
      ],
    },
    {
      agent: "VisionHazardInspector",
      active_version: "v2.0.0",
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
      active_version: "v2.0.0",
      module_path: "src/server/prompts/v1/prioritizer.ts",
      purpose: "Assigns Critical/High/Medium/Low urgency, 0-100 priority score, and concise operator reason.",
      guardrails: [
        "Deterministic rubric caps prank/spam reports at Low urgency",
        "Every queue card includes a plain-language explainable reason",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Four-tier urgency rubric with rationale output." },
        { version: "v2.0.0", summary: "Calibrated flood-entrapment, infant/elderly medical, and electrocution escalation weights." },
      ],
    },
    {
      agent: "Deduper",
      active_version: "v2.0.0",
      module_path: "src/server/prompts/v1/deduper.ts",
      purpose: "Merges duplicate reports referring to the same real-world incident cluster.",
      guardrails: [
        "Hard gate: NEVER merges when location or verbatim location_evidence is missing",
        "Preserves every source report inside the merged cluster for auditability",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Location-keyed cluster merge check." },
        { version: "v2.0.0", summary: "Added hard missing-location refusal and multi-report provenance tracking." },
      ],
    },
    {
      agent: "Planner",
      active_version: "v2.0.0",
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
      active_version: "v2.0.0",
      module_path: "src/server/prompts/v1/auditor.ts",
      purpose: "Verifies schema grounding, flags unverified locations or suspicious/low-confidence reports.",
      guardrails: [
        "Strips any hallucinated location not present verbatim in the citizen message",
        "Routes low-confidence, unlocated, or prank/injection reports to Needs human verification",
      ],
      changelog: [
        { version: "v1.0.0", summary: "Post-extraction verification flagger." },
        { version: "v2.0.0", summary: "Added deterministic substring grounding proof and verified-only map gate." },
      ],
    },
  ],
};
