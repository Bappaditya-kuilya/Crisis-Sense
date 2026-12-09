import test from "node:test";
import assert from "node:assert/strict";
import { runFiveAgentPipeline } from "../src/server/orchestrator";

test("gracefully falls back to deterministic multilingual engine when forced or Gemini unavailable", async () => {
  const result = await runFiveAgentPipeline({
    rawMessage:
      "bhaia barir niche gala obdi jol, 4 jon atke achi, dadu head hurt hoyeche near Durgachak Sector B school pls boat pathao call 9830012345",
    existingClusters: [],
    forceFallback: true,
  });

  assert.equal(result.incident.audit.pipeline_mode, "deterministic-fallback");
  assert.equal(result.incident.urgency, "Critical");
  assert.equal(result.incident.people_count, 4);
  assert.ok(result.incident.location?.toLowerCase().includes("durgachak"));
  assert.equal(result.incident.needs_human_verification, true);
  assert.equal(result.security.pii_redacted_count, 1);
  assert.ok(!result.security.sanitized_text.includes("9830012345"));
});

test("keeps null location in fallback mode when citizen omits location", async () => {
  const result = await runFiveAgentPipeline({
    rawMessage: "paani chhat tak aa gaya hai 3 bacche phase hain jaldi madad bhejo",
    existingClusters: [],
    forceFallback: true,
  });

  assert.equal(result.incident.location, null);
  assert.equal(result.incident.location_evidence, null);
  assert.equal(result.incident.people_count, 3);
  assert.equal(result.incident.urgency, "Critical");
  assert.equal(result.incident.needs_human_verification, true);
});
