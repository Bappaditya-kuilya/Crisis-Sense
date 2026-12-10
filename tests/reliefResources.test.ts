import test from "node:test";
import assert from "node:assert/strict";
import {
  EMERGENCY_RELIEF_RESOURCES,
  filterReliefResources,
  findNearestReliefResource,
  summarizeReliefResources,
} from "../src/utils/reliefResources";

test("EMERGENCY_RELIEF_RESOURCES covers hospitals, flood shelters, and supply stations with valid coastal WB coordinates", () => {
  const summary = summarizeReliefResources(EMERGENCY_RELIEF_RESOURCES);
  assert.ok(summary.total >= 9);
  assert.ok(summary.hospitals >= 3);
  assert.ok(summary.shelters >= 3);
  assert.ok(summary.supplies >= 3);
  assert.equal(summary.hospitals + summary.shelters + summary.supplies, summary.total);

  for (const r of EMERGENCY_RELIEF_RESOURCES) {
    assert.ok(r.lat >= 21.4 && r.lat <= 22.8, `Latitude out of region bounds for ${r.id}`);
    assert.ok(r.lng >= 87.3 && r.lng <= 88.5, `Longitude out of region bounds for ${r.id}`);
    assert.ok(r.name.length > 3);
  }
});

test("filterReliefResources filters accurately by resource category", () => {
  const hospitals = filterReliefResources(EMERGENCY_RELIEF_RESOURCES, ["hospital"]);
  assert.ok(hospitals.length >= 3);
  assert.ok(hospitals.every((r) => r.type === "hospital"));

  const sheltersAndSupplies = filterReliefResources(EMERGENCY_RELIEF_RESOURCES, [
    "shelter",
    "supply",
  ]);
  assert.ok(sheltersAndSupplies.every((r) => r.type === "shelter" || r.type === "supply"));
});

test("findNearestReliefResource locates closest hospital to Tamluk Hospital More", () => {
  const nearest = findNearestReliefResource(
    22.2886,
    87.9245,
    EMERGENCY_RELIEF_RESOURCES,
    "hospital",
  );
  assert.ok(nearest);
  assert.equal(nearest.resource.id, "res-hosp-tamluk");
  assert.ok(nearest.distanceKm < 3);
});
