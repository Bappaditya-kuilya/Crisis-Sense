import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EMERGENCY_RELIEF_RESOURCES,
  computeNearestReliefRoutes,
  computeOccupancyPct,
  deriveResourceStatus,
  findNearestCoastalLandmark,
} from "../src/utils/reliefResources.ts";
import {
  buildCoastalFallbackWeather,
  classifyWeatherRisk,
} from "../src/server/weatherProxy.ts";
import {
  createPublicAdvisory,
  listLiveReliefResources,
  listPublicAdvisories,
  listRescueUnits,
  togglePublicAdvisory,
  updateReliefResourceOccupancy,
  updateRescueUnitStatus,
} from "../src/server/db.ts";
import { realtimeBus } from "../src/server/realtimeBus.ts";

describe("Nearest Relief Proximity Routing & Capacity Logic", () => {
  it("computes nearest Hospital, Shelter, and Supply Station with ETA and skips Full facilities when alternatives exist", () => {
    const simulatedLive = EMERGENCY_RELIEF_RESOURCES.map((r) => ({
      ...r,
      status: r.id === "res-hosp-haldia" ? ("Full" as const) : ("Operational" as const),
    }));

    // Haldia Station coordinates (22.0257, 88.0583)
    const routes = computeNearestReliefRoutes(22.0257, 88.0583, simulatedLive);
    assert.equal(routes.length, 3);

    const hosp = routes.find((l) => l.type === "hospital");
    assert.ok(hosp, "Hospital route leg expected");
    assert.notEqual(
      hosp.resource.id,
      "res-hosp-haldia",
      "Full hospital should be bypassed when other operational hospitals exist"
    );
    assert.ok(hosp.distanceKm > 0);
    assert.ok(hosp.etaMinutes >= 4);

    const shelter = routes.find((l) => l.type === "shelter");
    assert.ok(shelter);
    assert.equal(shelter.resource.id, "res-shelter-nandigram");
  });

  it("derives accurate occupancy percentages and operational statuses", () => {
    assert.equal(computeOccupancyPct(0, 100), 0);
    assert.equal(computeOccupancyPct(50, 100), 50);
    assert.equal(computeOccupancyPct(120, 100), 100);
    assert.equal(computeOccupancyPct(10, 0), 0);

    assert.equal(deriveResourceStatus(50, 100), "Operational");
    assert.equal(deriveResourceStatus(85, 100), "Near Capacity");
    assert.equal(deriveResourceStatus(99, 100), "Full");
    assert.equal(deriveResourceStatus(10, 100, "Standby"), "Standby");
  });

  it("snaps GPS coordinates to the nearest Purba Medinipur coastal landmark", () => {
    const nearDigha = findNearestCoastalLandmark(21.628, 87.51);
    assert.equal(nearDigha.landmark.block, "Digha");
    assert.ok(nearDigha.distanceKm < 5);
  });
});

describe("Coastal Weather Classification & Fallback", () => {
  it("classifies cyclone gusts and heavy rainfall into accurate flood risk tiers", () => {
    const severe = classifyWeatherRisk({
      windSpeedKmh: 68,
      windGustsKmh: 92,
      precipitationMm: 28,
      pressureHpa: 988,
    });
    assert.equal(severe.coastal_flood_risk, "Severe");
    assert.equal(severe.cyclone_advisory_tier, "Severe Cyclone");

    const high = classifyWeatherRisk({
      windSpeedKmh: 45,
      windGustsKmh: 60,
      precipitationMm: 14,
      pressureHpa: 997,
    });
    assert.equal(high.coastal_flood_risk, "High");

    const moderate = classifyWeatherRisk({
      windSpeedKmh: 26,
      windGustsKmh: 38,
      precipitationMm: 5.5,
      pressureHpa: 1005,
    });
    assert.equal(moderate.coastal_flood_risk, "Moderate");
  });

  it("returns deterministic Purba Medinipur fallback weather snapshot when offline", () => {
    const fallback = buildCoastalFallbackWeather();
    assert.equal(fallback.source, "coastal-fallback");
    assert.ok(fallback.location_name.includes("Purba Medinipur"));
    assert.ok(fallback.temperature_c > 15 && fallback.temperature_c < 45);
  });
});

describe("SQLite Persistence for Advisories, Relief Resources & Rescue Units", () => {
  it("creates and toggles multilingual public advisories", () => {
    const initialCount = listPublicAdvisories(false).length;
    const created = createPublicAdvisory({
      target_block: "Haldia & Durgachak",
      severity: "Orange Warning",
      title_en: "Test Flood Advisory",
      title_hi: "परीक्षण बाढ़ चेतावनी",
      title_bn: "পরীক্ষামূলক বন্যা সতর্কতা",
      body_en: "Move valuables to upper floor.",
      body_hi: "ऊपरी मंजिल पर जाएं।",
      body_bn: "উপরের তলায় যান।",
      published_by: "Unit Test Operator",
    });

    assert.equal(created.active, true);
    assert.equal(listPublicAdvisories(false).length, initialCount + 1);

    const toggled = togglePublicAdvisory(created.id, false);
    assert.ok(toggled);
    assert.equal(toggled.active, false);
  });

  it("updates live relief resource occupancy and auto-derives Full status", () => {
    const resources = listLiveReliefResources();
    assert.ok(resources.length >= 10);
    const target = resources[0];
    const originalOcc = target.occupied_count;

    const updated = updateReliefResourceOccupancy({
      id: target.id,
      occupied_count: target.total_capacity,
    });
    assert.ok(updated);
    assert.equal(updated.status, "Full");

    // Restore original occupancy
    updateReliefResourceOccupancy({
      id: target.id,
      occupied_count: originalOcc,
      status: "Operational",
    });
  });

  it("updates human-approved rescue unit status without auto-dispatch", () => {
    const units = listRescueUnits();
    assert.ok(units.length >= 5);
    const unit = units[0];

    const updated = updateRescueUnitStatus({
      id: unit.id,
      status: "Assigned (Approved)",
      assigned_location: "Haldia Station",
    });
    assert.ok(updated);
    assert.equal(updated.status, "Assigned (Approved)");
    assert.equal(updated.assigned_location, "Haldia Station");

    // Restore standby
    updateRescueUnitStatus({
      id: unit.id,
      status: "Standby",
      assigned_location: null,
    });
  });

  it("publishes and buffers real-time SSE bus events", () => {
    const ev = realtimeBus.publish({
      type: "advisory:published",
      severity: "high",
      title: "Orange Warning · Digha",
      detail: "Bus Check",
    });
    assert.ok(ev.id.startsWith("evt-"));
    assert.ok(realtimeBus.getRecentEvents().some((e) => e.id === ev.id));
  });
});
