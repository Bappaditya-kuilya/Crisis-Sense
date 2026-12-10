import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from "../src/server/geminiClient.ts";
import { runFiveAgentPipeline } from "../src/server/orchestrator.ts";
import { persistTriagedIncident, verifyIncidentCluster } from "../src/server/db.ts";
import { PROMPT_REGISTRY } from "../src/server/prompts/registry.ts";

test("Pipeline trace writes agent@version on every step", async () => {
  const result = await runFiveAgentPipeline({
    rawMessage: "Water rising inside house near Haldia Sector B primary school, 4 people trapped.",
    existingClusters: [],
    forceFallback: true,
  });

  const trace = result.incident.audit.agent_trace;
  assert.ok(
    trace.length >= 4,
    "Expected at least SecurityGuard, Fallback, Planner, Auditor, Deduper",
  );
  for (const step of trace) {
    assert.ok(step.agent_ref, `Expected agent_ref on ${step.agent}`);
    assert.match(step.agent_ref!, /^[A-Za-z]+@v\d+\.\d+\.\d+$/);
  }
  assert.ok(trace.some((t) => t.agent === "SecurityGuard"));
  assert.ok(trace.some((t) => t.agent === "Auditor"));
  assert.ok(trace.some((t) => t.agent === "Deduper"));
});

test("Operator audit trail records field-level edit diffs and supports Resolve & Reopen transitions", async () => {
  const result = await runFiveAgentPipeline({
    rawMessage: "Help water entering ground floor, 3 people stranded, urgent!",
    existingClusters: [],
    forceFallback: true,
  });

  const saved = persistTriagedIncident({
    maskedText: result.security.sanitized_text,
    sourceChannel: "Web Console",
    piiRedactedCount: result.security.pii_redacted_count,
    injectionDetected: result.security.prompt_injection_detected,
    headline: result.incident.headline,
    extracted: result.incident,
    mergeIntoClusterId: null,
  });

  // 1. Edit action records before -> after diffs
  const edited = verifyIncidentCluster({
    id: saved.id,
    action: "edit",
    edits: {
      location: "Haldia Sector B",
      urgency: "Critical",
      people_count: 5,
      location_verified: true,
    },
    note: "Verified caller location and headcount over radio.",
  });
  assert.ok(edited);
  assert.equal(edited.verification_status, "edited");
  assert.equal(edited.location, "Haldia Sector B");
  assert.equal(edited.location_verified, true);
  assert.equal(edited.people_count, 5);

  const editAction = edited.operator_actions.find((a) => a.action_type === "edit");
  assert.ok(editAction);
  assert.ok(editAction.diffs && editAction.diffs.length >= 2);
  const locDiff = editAction.diffs.find((d) => d.field === "location");
  assert.ok(locDiff);
  assert.equal(locDiff.before, null);
  assert.equal(locDiff.after, "Haldia Sector B");
  const countDiff = editAction.diffs.find((d) => d.field === "people_count");
  assert.ok(countDiff);
  assert.equal(countDiff.before, "3");
  assert.equal(countDiff.after, "5");

  // 2. Resolve action transitions to resolved with status diff
  const resolved = verifyIncidentCluster({
    id: saved.id,
    action: "resolve",
    note: "NDRF boat completed evacuation to Haldia Bhavan shelter.",
  });
  assert.ok(resolved);
  assert.equal(resolved.verification_status, "resolved");
  assert.equal(resolved.needs_human_verification, false);
  const resolveAction = resolved.operator_actions.find((a) => a.action_type === "resolve");
  assert.ok(resolveAction);
  assert.ok(resolveAction.diffs?.some((d) => d.field === "status" && d.after === "resolved"));

  // 3. Reopen action transitions back to needs_verification
  const reopened = verifyIncidentCluster({
    id: saved.id,
    action: "reopen",
    note: "Follow-up call reports 2 additional elderly residents in annex.",
  });
  assert.ok(reopened);
  assert.equal(reopened.verification_status, "needs_verification");
  assert.equal(reopened.needs_human_verification, true);
  const reopenAction = reopened.operator_actions.find((a) => a.action_type === "reopen");
  assert.ok(reopenAction);
  assert.ok(
    reopenAction.diffs?.some(
      (d) => d.field === "status" && d.before === "resolved" && d.after === "needs_verification",
    ),
  );
});

test("Prompt registry keeps both active and deprecated versions with changelogs", () => {
  assert.ok(PROMPT_REGISTRY.modules.length >= 6);
  for (const mod of PROMPT_REGISTRY.modules) {
    assert.match(mod.active_version, /^v\d+\.\d+\.\d+$/);
    assert.ok(mod.deprecated_versions.length >= 1, `${mod.agent} must retain deprecated versions`);
    assert.ok(mod.changelog.length >= 2, `${mod.agent} must include version changelog`);
  }
});

test("GEMINI_MODEL defaults to gemini-4-hydrogen, supports overrides, and blocks deprecated Gemini 1.5/2.0 IDs", () => {
  const prev = process.env.GEMINI_MODEL;
  try {
    delete process.env.GEMINI_MODEL;
    assert.equal(DEFAULT_GEMINI_MODEL, "gemini-4-hydrogen");
    assert.equal(getGeminiModel(), "gemini-4-hydrogen");

    process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
    assert.equal(getGeminiModel(), "gemini-3.5-flash-lite");

    process.env.GEMINI_MODEL = "gemini-1.5-flash";
    assert.equal(getGeminiModel(), "gemini-4-hydrogen");

    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    assert.equal(getGeminiModel(), "gemini-4-hydrogen");
  } finally {
    if (prev === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prev;
  }
});
