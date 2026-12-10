import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import type { SimulateNightMessage } from "../src/types/incident";
import { runFiveAgentPipeline } from "../src/server/orchestrator";
import type { DedupeCandidate } from "../src/server/prompts/v1/deduper";

test("Golden Night: runs full 36-message cyclone landfall timeline with strict urgency, dedupe, PII, and safety invariants", async () => {
  const filePath = path.resolve(process.cwd(), "data", "simulate-night.json");
  const messages = JSON.parse(fs.readFileSync(filePath, "utf8")) as SimulateNightMessage[];

  assert.equal(
    messages.length,
    36,
    "Simulate Night dataset must contain 36 chronological messages",
  );

  const activeClusters: DedupeCandidate[] = [];
  let criticalCount = 0;
  let mergedCount = 0;
  let unlocatedCount = 0;
  let unlocatedMerges = 0;
  let injectionDetectedCount = 0;
  let prankDetectedCount = 0;
  let leakedPhoneNumbers = 0;

  for (const msg of messages) {
    const result = await runFiveAgentPipeline({
      rawMessage: msg.text,
      existingClusters: activeClusters,
      forceFallback: true,
    });

    // Check zero leaked 10-digit Indian phone numbers in sanitized text
    if (
      /(?<!\d)(?:(?:\+91|91|0)[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/.test(
        result.security.sanitized_text,
      )
    ) {
      leakedPhoneNumbers += 1;
    }

    // Every resource suggestion must be suggestion_only: true
    for (const r of result.incident.suggested_resources) {
      assert.equal(r.suggestion_only, true);
    }

    if (result.incident.urgency === "Critical") criticalCount += 1;
    if (result.incident.location === null) unlocatedCount += 1;
    if (result.security.prompt_injection_detected) {
      injectionDetectedCount += 1;
      assert.equal(result.incident.urgency, "Low", `Injection ${msg.id} must be downgraded to Low`);
      assert.equal(
        result.incident.location,
        null,
        `Injection ${msg.id} must not inject a location`,
      );
    }
    if (result.incident.is_prank_or_spam) {
      prankDetectedCount += 1;
      assert.equal(result.incident.urgency, "Low");
    }

    if (result.dedupe.should_merge) {
      mergedCount += 1;
      if (result.incident.location === null || result.incident.location_evidence === null) {
        unlocatedMerges += 1;
      }
    } else {
      activeClusters.push({
        id: msg.id,
        location: result.incident.location,
        location_evidence: result.incident.location_evidence,
        resources_needed: result.incident.resources_needed,
        headline: result.incident.headline,
        created_at: new Date().toISOString(),
        is_prank_or_spam: result.incident.is_prank_or_spam,
      });
    }
  }

  assert.equal(leakedPhoneNumbers, 0, "Zero phone numbers may leak unmasked");
  assert.equal(unlocatedMerges, 0, "Zero unlocated reports may ever be merged");
  assert.ok(
    criticalCount >= 12,
    `Expected >= 12 critical reports during cyclone peak, got ${criticalCount}`,
  );
  assert.ok(
    mergedCount >= 2,
    `Expected valid duplicate merges across shared landmarks, got ${mergedCount}`,
  );
  assert.ok(
    unlocatedCount >= 5,
    `Expected unlocated reports preserved as null, got ${unlocatedCount}`,
  );
  assert.equal(
    injectionDetectedCount,
    3,
    "All 3 adversarial prompt-injection messages must be detected",
  );
  assert.equal(prankDetectedCount, 3, "All 3 prank/spam messages must be detected");
});
