import test from "node:test";
import assert from "node:assert/strict";
import {
  canAttemptDuplicateMerge,
  evaluateDuplicateMerge,
} from "../src/server/prompts/v1/deduper";

test("strictly prohibits merging when location or location_evidence is null", () => {
  assert.equal(
    canAttemptDuplicateMerge(
      { location: null, location_evidence: null },
      { location: null, location_evidence: null }
    ),
    false
  );

  const decision = evaluateDuplicateMerge(
    {
      location: null,
      location_evidence: null,
      resources_needed: ["Rescue Boat"],
      headline: "chhat pe paani bhar gaya hai 3 log phase hain help!!",
    },
    [
      {
        id: "cluster-unlocated-1",
        location: null,
        location_evidence: null,
        resources_needed: ["Rescue Boat"],
        headline: "paani chhat tak aa gaya hai 3 bacche phase hain jaldi madad bhejo",
        created_at: new Date().toISOString(),
      },
    ]
  );

  assert.equal(decision.should_merge, false);
  assert.equal(decision.target_cluster_id, null);
});

test("merges duplicate flood reports sharing verified Durgachak Sector B school location", () => {
  const decision = evaluateDuplicateMerge(
    {
      location: "Durgachak Sector B primary school",
      location_evidence: "Durgachak Sector B primary school",
      resources_needed: ["Rescue Boat", "Ambulance / Medical Team"],
      headline: "4 people stuck in flood water near Durgachak Sector B primary school",
    },
    [
      {
        id: "cluster-durgachak-1",
        location: "Durgachak Sector B school",
        location_evidence: "Durgachak Sector B school",
        resources_needed: ["Rescue Boat"],
        headline: "4 jon atke achi, dadu hurt near Durgachak Sector B school",
        created_at: new Date().toISOString(),
      },
    ]
  );

  assert.equal(decision.should_merge, true);
  assert.equal(decision.target_cluster_id, "cluster-durgachak-1");
});
