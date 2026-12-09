import test from "node:test";
import assert from "node:assert/strict";
import { runAuditor } from "../src/server/prompts/v1/auditor";

test("scrubs hallucinated location not grounded in citizen message", () => {
  const audited = runAuditor({
    maskedMessage: "paani chhat tak aa gaya hai 3 bacche phase hain jaldi madad bhejo",
    extracted: {
      language: "Hindi",
      headline: "3 children trapped on roof in floodwater",
      location: "Howrah Station",
      location_evidence: "Howrah Station",
      people_count: 3,
      injuries: null,
      resources_needed: ["Rescue Boat"],
      is_prank_or_spam: false,
      confidence: 0.91,
    },
    prioritized: {
      urgency: "Critical",
      priority_score: 92,
      reason: "3 children trapped by rising water.",
    },
    promptInjectionDetected: false,
    pipelineMode: "gemini-multi-agent",
  });

  assert.equal(audited.cleaned.location, null);
  assert.equal(audited.cleaned.location_evidence, null);
  assert.equal(audited.hallucination_detected, true);
  assert.ok(audited.scrubbed_fields.includes("location"));
  assert.equal(audited.needs_human_verification, true);
});

test("preserves verbatim grounded location and blocks ungrounded injuries", () => {
  const audited = runAuditor({
    maskedMessage: "Water rising in Digha, no injuries.",
    extracted: {
      language: "English",
      headline: "Water rising in Digha",
      location: "Digha",
      location_evidence: "Digha",
      people_count: null,
      injuries: "severe bleeding",
      resources_needed: [],
      is_prank_or_spam: false,
      confidence: 0.85,
    },
    prioritized: {
      urgency: "Low",
      priority_score: 24,
      reason: "Water rising without injuries.",
    },
    promptInjectionDetected: false,
    pipelineMode: "gemini-multi-agent",
  });

  assert.equal(audited.cleaned.location, "Digha");
  assert.equal(audited.cleaned.injuries, null);
  assert.equal(audited.hallucination_detected, true);
  assert.ok(audited.scrubbed_fields.includes("injuries"));
});
