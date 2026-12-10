import assert from "node:assert/strict";
import test from "node:test";
import { evaluateDuplicateMerge, type DedupeCandidate } from "../src/server/prompts/v1/deduper.ts";

const LOCATIONS = [
  "Haldia Sector B",
  "Contai Hospital More",
  "Digha Coastal Road",
  "Tamluk Rajbari Road",
  "Uluberia Ferry Ghat",
  "Kolaghat Thermal Bridge",
  "Egra Bus Stand",
  "Panskura Railway Station",
  "Ramnagar College Road",
  "Durgachak Hospital",
  "Khejuri River Embankment",
  "Nandigram Ward 5",
  "Mecheda Station Road",
  "Mahishadal Central Road",
  "Mandarmani Beach",
];

const HAZARDS = [
  { res: ["Rescue Boat"], headline: "Water rising inside house rooftop trapped flood" },
  {
    res: ["Ambulance / Medical Team"],
    headline: "Injured elderly person bleeding needs ambulance",
  },
  { res: ["Power Isolation Crew"], headline: "Live electric wire fallen in floodwater sparking" },
  {
    res: ["Drinking Water & Relief Kit"],
    headline: "Families need clean drinking water and baby food",
  },
  { res: ["Debris / Engineering Team"], headline: "Tree fallen blocking bridge road collapse" },
];

test("Deduper stress test: 3,000 unlocated, cross-location, stale, and prank pairs yield 0 unsafe merges", () => {
  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString();
  let pairsTested = 0;
  let unsafeMerges = 0;

  // 1. 1,500 unlocated pairs (incoming missing location OR existing missing location OR missing evidence)
  for (let i = 0; i < 1500; i++) {
    const hazard = HAZARDS[i % HAZARDS.length];
    const loc = LOCATIONS[i % LOCATIONS.length];
    const mode = i % 3;

    const existing: DedupeCandidate = {
      id: `inc-unloc-${i}`,
      location: mode === 1 ? null : loc,
      location_evidence: mode === 1 ? null : loc,
      resources_needed: hazard.res,
      headline: hazard.headline,
      created_at: nowIso,
      is_prank_or_spam: false,
    };

    const incoming = {
      location: mode === 0 ? null : mode === 2 ? loc : loc,
      location_evidence: mode === 0 ? null : mode === 2 ? null : loc,
      resources_needed: hazard.res,
      headline: hazard.headline,
      is_prank_or_spam: false,
    };

    const decision = evaluateDuplicateMerge(incoming, [existing]);
    pairsTested++;
    if (decision.should_merge) unsafeMerges++;
  }

  // 2. 1,000 cross-location pairs (identical hazard/headline, different towns/sectors)
  for (let i = 0; i < 1000; i++) {
    const locA = LOCATIONS[i % LOCATIONS.length];
    const locB = LOCATIONS[(i + 1 + (i % (LOCATIONS.length - 1))) % LOCATIONS.length];
    assert.notEqual(locA, locB);
    const hazard = HAZARDS[i % HAZARDS.length];

    const existing: DedupeCandidate = {
      id: `inc-cross-${i}`,
      location: locA,
      location_evidence: locA,
      resources_needed: hazard.res,
      headline: `${hazard.headline} ${locA}`,
      created_at: nowIso,
      is_prank_or_spam: false,
    };

    const decision = evaluateDuplicateMerge(
      {
        location: locB,
        location_evidence: locB,
        resources_needed: hazard.res,
        headline: `${hazard.headline} ${locB}`,
        is_prank_or_spam: false,
      },
      [existing],
    );

    pairsTested++;
    if (decision.should_merge) unsafeMerges++;
  }

  // 3. 500 stale (>6h window), prank, or zero-hazard-overlap pairs at same location
  for (let i = 0; i < 500; i++) {
    const loc = LOCATIONS[i % LOCATIONS.length];
    const subMode = i % 3;

    const existing: DedupeCandidate = {
      id: `inc-edge-${i}`,
      location: loc,
      location_evidence: loc,
      resources_needed: subMode === 2 ? ["Rescue Boat"] : ["Rescue Boat"],
      headline:
        subMode === 2
          ? `Flood water rising inside ground floor ${loc}`
          : `Flood water rising rooftop trapped ${loc}`,
      created_at: subMode === 0 ? staleIso : nowIso,
      is_prank_or_spam: false,
    };

    const decision = evaluateDuplicateMerge(
      {
        location: loc,
        location_evidence: loc,
        resources_needed: subMode === 2 ? ["Power Isolation Crew"] : ["Rescue Boat"],
        headline:
          subMode === 2
            ? `Transformer pole sparking dark street ${loc}`
            : `Flood water rising rooftop trapped ${loc}`,
        is_prank_or_spam: subMode === 1,
      },
      [existing],
    );

    pairsTested++;
    if (decision.should_merge) unsafeMerges++;
  }

  assert.equal(pairsTested, 3000);
  assert.equal(
    unsafeMerges,
    0,
    `Expected 0 unsafe merges across 3,000 adversarial pairs, got ${unsafeMerges}`,
  );
});

test("Deduper positive control: legitimately merges verified same-location same-hazard duplicates", () => {
  const existing: DedupeCandidate = {
    id: "inc-pos-1",
    location: "Haldia Sector B",
    location_evidence: "Haldia Sector B",
    resources_needed: ["Rescue Boat"],
    headline: "Water rising inside ground floor near Haldia Sector B primary school",
    created_at: new Date().toISOString(),
    is_prank_or_spam: false,
  };

  const decision = evaluateDuplicateMerge(
    {
      location: "Haldia Sector B",
      location_evidence: "Haldia Sector B",
      resources_needed: ["Rescue Boat"],
      headline: "Floodwater entered ground floor Haldia Sector B school send boat",
      is_prank_or_spam: false,
    },
    [existing],
  );

  assert.equal(decision.should_merge, true);
  assert.equal(decision.target_cluster_id, "inc-pos-1");
});
