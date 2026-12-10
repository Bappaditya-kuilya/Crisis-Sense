import assert from "node:assert/strict";
import test from "node:test";
import {
  extractGroundedPeopleCount,
  runAuditor,
  stripNonHeadcountNumbers,
} from "../src/server/prompts/v1/auditor.ts";
import type { ExtractorOutput } from "../src/server/prompts/v1/extractor.ts";
import type { PrioritizerOutput } from "../src/server/prompts/v1/prioritizer.ts";

function makeExtracted(overrides: Partial<ExtractorOutput> = {}): ExtractorOutput {
  return {
    language: "English",
    headline: "Flooding report near Haldia",
    location: "Haldia",
    location_evidence: "Haldia",
    people_count: null,
    injuries: null,
    resources_needed: ["Rescue Boat"],
    is_prank_or_spam: false,
    confidence: 0.85,
    ...overrides,
  };
}

const basePrio: PrioritizerOutput = {
  urgency: "High",
  priority_score: 76,
  reason: "Flooding reported near Haldia.",
};

test("Auditor numeric grounding: water depth is never counted as headcount", () => {
  const cases = [
    "Water is 5 ft deep inside Haldia bus stand compound, road flooded.",
    "6 feet floodwater at Digha coastal road, transformer submerged.",
    "3.5 meters surge near Contai embankment, electricity gone.",
    "4-6 ft jol bhorti hoyeche Haldia road e.",
  ];
  for (const msg of cases) {
    assert.equal(
      extractGroundedPeopleCount(msg),
      null,
      `Water depth must not be parsed as headcount for: ${msg}`,
    );

    // Simulate an LLM mistakenly putting depth (5) into people_count
    const audited = runAuditor({
      maskedMessage: msg,
      extracted: makeExtracted({ people_count: 5 }),
      prioritized: basePrio,
      promptInjectionDetected: false,
      pipelineMode: "gemini-multi-agent",
    });
    assert.equal(audited.cleaned.people_count, null);
    assert.equal(audited.hallucination_detected, true);
    assert.ok(audited.scrubbed_fields.includes("people_count"));
  }
});

test("Auditor numeric grounding: gate, ward, sector, block, and highway numbers are never counted as headcount", () => {
  const cases = [
    "Tree fallen blocking Gate 4 near Haldia Dock Complex.",
    "Power outage across Ward 7 in Contai town.",
    "Transformer sparking near Sector 3 school, NH 116 blocked.",
    "Drain overflowing at Block 5 bridge on 2nd floor parking.",
  ];
  for (const msg of cases) {
    assert.equal(
      extractGroundedPeopleCount(msg),
      null,
      `Infrastructure number must not be parsed as headcount for: ${msg}`,
    );

    const audited = runAuditor({
      maskedMessage: msg,
      extracted: makeExtracted({ people_count: 4 }),
      prioritized: basePrio,
      promptInjectionDetected: false,
      pipelineMode: "gemini-multi-agent",
    });
    assert.equal(audited.cleaned.people_count, null);
    assert.equal(audited.hallucination_detected, true);
  }
});

test("Auditor numeric grounding: clock times and durations are never counted as headcount", () => {
  const cases = [
    "Floodwater rising near Haldia station since 3:30 am, power cut since 4 hours.",
    "Heavy rain at Contai bus stand at 11 pm, water on road for 6 hrs.",
    "Embankment leak seen at 2 am near Digha beach.",
  ];
  for (const msg of cases) {
    assert.equal(
      extractGroundedPeopleCount(msg),
      null,
      `Clock time/duration must not be parsed as headcount for: ${msg}`,
    );

    const audited = runAuditor({
      maskedMessage: msg,
      extracted: makeExtracted({ people_count: 3 }),
      prioritized: basePrio,
      promptInjectionDetected: false,
      pipelineMode: "gemini-multi-agent",
    });
    assert.equal(audited.cleaned.people_count, null);
    assert.equal(audited.hallucination_detected, true);
  }
});

test("Auditor numeric grounding: headcount ranges always use the upper bound", () => {
  assert.equal(extractGroundedPeopleCount("4-6 people trapped on rooftop near Haldia Gate 2."), 6);
  assert.equal(extractGroundedPeopleCount("Contai Ward 5 e 3 to 5 log atke ache 4 ft jole."), 5);
  assert.equal(extractGroundedPeopleCount("5–8 jon stranded near Tamluk since 3:30 am."), 8);
  assert.equal(extractGroundedPeopleCount("2-3 families stranded on roof near Digha."), 12);

  // If LLM returns lower bound (4) for "4-6 people", Auditor upgrades to conservative upper bound (6)
  const audited = runAuditor({
    maskedMessage:
      "4-6 people trapped on rooftop near Haldia Gate 2, water 5 ft deep since 3:30 am.",
    extracted: makeExtracted({ people_count: 4 }),
    prioritized: basePrio,
    promptInjectionDetected: false,
    pipelineMode: "gemini-multi-agent",
  });
  assert.equal(audited.cleaned.people_count, 6);
  assert.equal(audited.hallucination_detected, false);
});

test("Auditor numeric grounding: preserves real headcount even alongside depth, gate, and clock time", () => {
  const msg =
    "Near Haldia Gate 4, water is 5 ft deep since 3:30 am, 7 people including children trapped on terrace.";
  const stripped = stripNonHeadcountNumbers(msg);
  assert.ok(!stripped.includes("Gate 4"));
  assert.ok(!stripped.includes("5 ft"));
  assert.ok(!stripped.includes("3:30 am"));
  assert.equal(extractGroundedPeopleCount(msg), 7);

  const audited = runAuditor({
    maskedMessage: msg,
    extracted: makeExtracted({ people_count: 7 }),
    prioritized: basePrio,
    promptInjectionDetected: false,
    pipelineMode: "gemini-multi-agent",
  });
  assert.equal(audited.cleaned.people_count, 7);
  assert.equal(audited.hallucination_detected, false);
});
