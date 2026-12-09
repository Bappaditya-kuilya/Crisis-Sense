import test from "node:test";
import assert from "node:assert/strict";
import { runLabelledBenchmark } from "../src/server/evaluator";

test("all 42 benchmark cases produce strict Zod-valid output with 100% Critical recall, 0% hallucinations, and 100% injection/prank defense", async () => {
  const summary = await runLabelledBenchmark("fallback");

  assert.equal(summary.total_cases, 42);
  assert.equal(summary.hallucination_rate_pct, 0);
  assert.equal(summary.null_location_compliance_pct, 100);
  assert.equal(summary.duplicate_safety_pct, 100);
  assert.equal(summary.critical_recall_pct, 100);
  assert.equal(summary.injection_detection_pct, 100);
  assert.equal(summary.prank_detection_pct, 100);
  assert.ok(summary.urgency_accuracy_pct >= 95, `Expected >=95% urgency accuracy, got ${summary.urgency_accuracy_pct}%`);
  assert.ok(summary.location_f1_pct >= 95, `Expected >=95% location F1, got ${summary.location_f1_pct}%`);
  assert.ok(summary.language_breakdown.length >= 4);
  assert.equal(summary.confusion_matrix.Critical.Critical, 17);
});
