import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { IncidentCluster } from "../src/types/incident.ts";
import {
  computeRowStaggerDelay,
  filterIncidentClusters,
  getQueueLayoutConfig,
} from "../src/utils/queueLayout.ts";

function makeCluster(id: string, overrides: Partial<IncidentCluster> = {}): IncidentCluster {
  return {
    id,
    headline: `Incident ${id}`,
    language: "English",
    location: "Haldia",
    location_evidence: "Haldia",
    location_verified: true,
    lat: 22.066,
    lng: 88.069,
    people_count: 3,
    injuries: null,
    resources_needed: ["boat"],
    urgency: "High",
    priority_score: 75,
    confidence: 0.9,
    reason: "Severe flooding reported",
    is_prank_or_spam: false,
    needs_human_verification: false,
    verification_status: "confirmed",
    verification_reasons: [],
    plan_approved: false,
    suggested_resources: [],
    operator_actions: [],
    source_messages: [
      {
        id: `msg-${id}`,
        masked_text: "Water rising in Haldia sector",
        received_at: "2026-12-09T10:00:00Z",
        source_channel: "WhatsApp",
        pii_redacted_count: 0,
        injection_detected: false,
      },
    ],
    report_count: 1,
    created_at: "2026-12-09T10:00:00Z",
    updated_at: "2026-12-09T10:00:00Z",
    thumbnail_kind: "flood",
    audit: {
      hallucination_detected: false,
      scrubbed_fields: [],
      prompt_injection_detected: false,
      pii_entities_masked: 0,
      pipeline_mode: "gemini-multi-agent",
      prompt_version: "v2",
      agent_trace: [],
    },
    ...overrides,
  };
}

describe("IncidentQueue Filter & Framer Motion Layout Config", () => {
  const sampleClusters: IncidentCluster[] = [
    makeCluster("c1", { urgency: "Critical", priority_score: 96, report_count: 2 }),
    makeCluster("c2", { urgency: "High", verification_status: "needs_verification" }),
    makeCluster("c3", { urgency: "Medium", location: "Contai" }),
    makeCluster("c4", { urgency: "Low", location: "Digha" }),
    makeCluster("c5", { urgency: "Critical", verification_status: "rejected" }),
  ];

  it("filters clusters strictly by urgency, verification, merged, rejected, and search query", () => {
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "All", "").filtered.map((c) => c.id),
      ["c1", "c2", "c3", "c4"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "Critical", "").filtered.map((c) => c.id),
      ["c1"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "High", "").filtered.map((c) => c.id),
      ["c2"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "Medium", "").filtered.map((c) => c.id),
      ["c3"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "Low", "").filtered.map((c) => c.id),
      ["c4"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "NeedsVerification", "").filtered.map((c) => c.id),
      ["c2"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "Merged", "").filtered.map((c) => c.id),
      ["c1"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "Rejected", "").filtered.map((c) => c.id),
      ["c5"],
    );
    assert.deepEqual(
      filterIncidentClusters(sampleClusters, "All", "contai").filtered.map((c) => c.id),
      ["c3"],
    );
  });

  it("returns spring layout transitions for standard motion and instant zero-offset transitions for reduced motion", () => {
    const standard = getQueueLayoutConfig(false);
    assert.equal(
      "type" in standard.tabIndicatorTransition && standard.tabIndicatorTransition.type,
      "spring",
    );
    assert.equal("type" in standard.layoutTransition && standard.layoutTransition.type, "spring");
    assert.ok(standard.enterOffsetY > 0);
    assert.ok(standard.exitOffsetY < 0);
    assert.equal(computeRowStaggerDelay(0, standard), 0);
    assert.ok(computeRowStaggerDelay(2, standard) > 0);
    assert.equal(computeRowStaggerDelay(20, standard), standard.maxStaggerSec);

    const reduced = getQueueLayoutConfig(true);
    assert.equal(reduced.enterOffsetY, 0);
    assert.equal(reduced.exitOffsetY, 0);
    assert.equal(computeRowStaggerDelay(3, reduced), 0);
    assert.ok(
      "duration" in reduced.tabIndicatorTransition &&
        reduced.tabIndicatorTransition.duration <= 0.02,
    );
  });
});
