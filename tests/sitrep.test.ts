import test from "node:test";
import assert from "node:assert/strict";
import { buildCommandSitRep } from "../src/utils/sitrep";
import type { IncidentCluster, QueueStats } from "../src/types/incident";

const SAMPLE_CLUSTERS: IncidentCluster[] = [
  {
    id: "inc-1",
    headline: "5 people trapped in Uluberia Ward 7 with child injured",
    language: "English",
    location: "Uluberia Ward 7",
    location_evidence: "Uluberia Ward 7",
    lat: 22.47,
    lng: 88.11,
    location_verified: true,
    people_count: 5,
    injuries: "child injured",
    resources_needed: ["Rescue Boat", "Ambulance / Medical Team"],
    urgency: "Critical",
    priority_score: 96,
    confidence: 0.94,
    reason: "Trapped family with injured child.",
    is_prank_or_spam: false,
    needs_human_verification: true,
    verification_reasons: ["Critical severity"],
    verification_status: "needs_verification",
    report_count: 2,
    plan_approved: false,
    suggested_resources: [
      {
        rank: 1,
        team_or_resource: "NDRF Boat Rescue Unit",
        rationale: "Immediate water extraction required.",
        suggestion_only: true,
        operator_approved: false,
      },
    ],
    audit: {
      hallucination_detected: false,
      scrubbed_fields: [],
      prompt_injection_detected: false,
      pii_entities_masked: 2,
      pipeline_mode: "gemini-multi-agent",
      prompt_version: "v1.0.0",
      agent_trace: [],
    },
    source_messages: [],
    operator_actions: [],
    thumbnail_kind: "flood",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "inc-2",
    headline: "3 children trapped on roof — no location provided",
    language: "Hindi",
    location: null,
    location_evidence: null,
    lat: null,
    lng: null,
    location_verified: false,
    people_count: 3,
    injuries: null,
    resources_needed: ["Rescue Boat"],
    urgency: "Critical",
    priority_score: 91,
    confidence: 0.58,
    reason: "Missing location; operator callback required.",
    is_prank_or_spam: false,
    needs_human_verification: true,
    verification_reasons: ["Missing geographic location"],
    verification_status: "needs_verification",
    report_count: 1,
    plan_approved: false,
    suggested_resources: [
      {
        rank: 1,
        team_or_resource: "Operator Callback Verification",
        rationale: "Confirm location before allocating field unit.",
        suggestion_only: true,
        operator_approved: false,
      },
    ],
    audit: {
      hallucination_detected: false,
      scrubbed_fields: [],
      prompt_injection_detected: false,
      pii_entities_masked: 1,
      pipeline_mode: "deterministic-fallback",
      prompt_version: "v1.0.0",
      agent_trace: [],
    },
    source_messages: [],
    operator_actions: [],
    thumbnail_kind: "none",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

const SAMPLE_STATS: QueueStats = {
  total: 2,
  critical: 2,
  high: 0,
  medium: 0,
  low: 0,
  needs_verification: 2,
  merged_clusters: 1,
  verified_map_pins: 1,
  withheld_from_map: 1,
  rejected: 0,
  fallback_count: 1,
};

test("buildCommandSitRep produces accurate counts, suggestion-only guardrails, and unlocated callback list", () => {
  const report = buildCommandSitRep({
    clusters: SAMPLE_CLUSTERS,
    stats: SAMPLE_STATS,
  });

  assert.equal(report.total_active_incidents, 2);
  assert.equal(report.total_estimated_affected, 8);
  assert.equal(report.pii_entities_masked_total, 3);
  assert.equal(report.critical_hotspots.length, 2);
  assert.equal(report.unlocated_callbacks.length, 1);
  assert.equal(report.unlocated_callbacks[0].id, "inc-2");

  for (const r of report.resource_rollup) {
    assert.equal(r.suggestion_only, true);
  }

  assert.match(report.markdown, /SUGGESTION-ONLY DECISION SUPPORT/i);
  assert.match(report.markdown, /Uluberia Ward 7/);
  assert.match(report.markdown, /UNKNOWN \(Operator callback required\)/);
  assert.match(report.markdown, /No Auto-Dispatch/i);
});
