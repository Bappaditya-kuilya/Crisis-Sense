import assert from "node:assert/strict";
import test from "node:test";
import {
  findTypoTolerantGazetteerMatch,
  levenshteinDistance,
  resolveKnownCoordinates,
} from "../src/server/geoGazetteer.ts";
import { runFiveAgentPipeline } from "../src/server/orchestrator.ts";
import { persistTriagedIncident } from "../src/server/db.ts";

test("Levenshtein distance helper computes exact single-character edits", () => {
  assert.equal(levenshteinDistance("haldia", "haldia"), 0);
  assert.equal(levenshteinDistance("haldia", "haldya"), 1);
  assert.equal(levenshteinDistance("contai", "kontai"), 1);
  assert.equal(levenshteinDistance("uluberia", "uluberya"), 1);
  assert.equal(levenshteinDistance("digha", "dighaa"), 1);
  assert.equal(levenshteinDistance("haldia", "kolkata"), 5);
});

test("Local gazetteer resolves exact known locations to local coordinates only", () => {
  const haldia = resolveKnownCoordinates("Haldia Sector B");
  assert.ok(haldia);
  assert.equal(haldia.canonical, "Haldia Railway Station");
  assert.equal(haldia.match_type, "exact");
  assert.equal(typeof haldia.lat, "number");
  assert.equal(typeof haldia.lng, "number");

  const digha = resolveKnownCoordinates("New Digha sea embankment");
  assert.ok(digha);
  assert.equal(digha.canonical, "Old Digha Sea Embankment");
});

test("Local gazetteer matches edit-distance-1 typos safely", () => {
  const cases: Array<[string, string]> = [
    ["Haldya bus stand", "Haldia"],
    ["Kontai primary school", "Contai"],
    ["Uluberya ferry ghat", "Uluberia"],
    ["Durgachk hospital", "Durgachak"],
    ["Kolaght bridge", "Kolaghat"],
    ["Panskra station", "Panskura"],
  ];

  for (const [input, expectedPrefix] of cases) {
    const resolved = resolveKnownCoordinates(input);
    assert.ok(resolved, `Expected typo-tolerant match for "${input}"`);
    assert.equal(resolved.match_type, "typo_ed1");
    assert.ok(
      resolved.canonical.startsWith(expectedPrefix),
      `Expected canonical starting with ${expectedPrefix}, got ${resolved.canonical}`,
    );
  }

  const tokenMatch = findTypoTolerantGazetteerMatch(
    "Help! Water entering ground floor at Kontai, 4 people trapped.",
  );
  assert.ok(tokenMatch);
  assert.equal(tokenMatch.matchedToken, "Kontai");
});

test("Unknown villages strictly return null coordinates (lat: null, lng: null)", async () => {
  const unknownPlaces = [
    "Bishnupur Para",
    "Sundergram Village",
    "Chandanpur Colony",
    "Xyzpur Hamlet",
    "Madanmohanpur Ghat",
  ];

  for (const place of unknownPlaces) {
    assert.equal(
      resolveKnownCoordinates(place),
      null,
      `Unknown village "${place}" must strictly return null`,
    );
  }

  // Full pipeline + DB persistence check for an unknown village
  const pipeline = await runFiveAgentPipeline({
    rawMessage: "Water rising fast near Sundergram Village primary school, 3 people trapped.",
    existingClusters: [],
    forceFallback: true,
  });

  const saved = persistTriagedIncident({
    maskedText: pipeline.security.sanitized_text,
    sourceChannel: "Web Console",
    piiRedactedCount: pipeline.security.pii_redacted_count,
    injectionDetected: pipeline.security.prompt_injection_detected,
    headline: pipeline.incident.headline,
    extracted: pipeline.incident,
    mergeIntoClusterId: null,
  });

  assert.equal(saved.lat, null, "Unknown village must persist lat: null");
  assert.equal(saved.lng, null, "Unknown village must persist lng: null");
  assert.equal(
    saved.location_verified,
    false,
    "Unknown village must stay withheld from verified map",
  );
});
