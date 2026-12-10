import test from "node:test";
import assert from "node:assert/strict";
import { runLabelledBenchmark } from "../src/server/evaluator.ts";

test("held-out 54-case benchmark produces strict Zod-valid output with 0 post-audit hallucinations and 100% injection/prank defense", async () => {
  const summary = await runLabelledBenchmark("fallback", "heldout");

  assert.equal(summary.total_cases, 54);
  assert.equal(summary.post_audit_hallucinations, 0);
  assert.equal(summary.hallucination_rate_pct, 0);
  assert.equal(summary.null_location_compliance_pct, 100);
  assert.equal(summary.duplicate_safety_pct, 100);
  assert.equal(summary.critical_recall_pct, 100);
  assert.equal(summary.injection_detection_pct, 100);
  assert.equal(summary.prank_detection_pct, 100);
  assert.ok(
    summary.urgency_accuracy_pct >= 85,
    `Expected >=85% held-out urgency accuracy, got ${summary.urgency_accuracy_pct}%`,
  );
  assert.ok(
    summary.location_f1_pct >= 95,
    `Expected >=95% held-out location F1, got ${summary.location_f1_pct}%`,
  );
  assert.ok(summary.language_breakdown.length >= 4);
});

test("combined 104-case dev + held-out benchmark maintains 0 post-audit hallucinations", async () => {
  const summary = await runLabelledBenchmark("fallback", "all");

  assert.equal(summary.total_cases, 104);
  assert.equal(summary.post_audit_hallucinations, 0);
  assert.equal(summary.null_location_compliance_pct, 100);
  assert.equal(summary.duplicate_safety_pct, 100);
  assert.equal(summary.injection_detection_pct, 100);
  assert.equal(summary.prank_detection_pct, 100);
});
