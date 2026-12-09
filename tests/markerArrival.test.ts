import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NEW_MARKER_HIGHLIGHT_MS,
  computeMarkerSelectionFlyTo,
  detectNewMarkerIds,
  getMarkerEntranceConfig,
  getMarkerSelectionConfig,
} from "../src/utils/markerArrival.ts";

describe("Incident Map Marker Framer Motion Arrival Logic", () => {
  it("suppresses new-arrival alert bursts on initial hydration and flags genuinely new markers afterwards", () => {
    const initial = detectNewMarkerIds({
      previousIds: new Set(),
      currentIds: ["inc-1", "inc-2", "inc-3"],
      initialized: false,
    });
    assert.deepEqual(initial, []);

    const afterNewSos = detectNewMarkerIds({
      previousIds: new Set(["inc-1", "inc-2", "inc-3"]),
      currentIds: ["inc-1", "inc-2", "inc-3", "inc-4"],
      initialized: true,
    });
    assert.deepEqual(afterNewSos, ["inc-4"]);

    const unchanged = detectNewMarkerIds({
      previousIds: new Set(["inc-1", "inc-2", "inc-3", "inc-4"]),
      currentIds: ["inc-1", "inc-2", "inc-3", "inc-4"],
      initialized: true,
    });
    assert.deepEqual(unchanged, []);
  });

  it("assigns stronger drop-in physics and dual attention shockwaves to new Critical/High markers", () => {
    const existingCritical = getMarkerEntranceConfig("Critical", false, 2);
    assert.equal(existingCritical.shockwaveCount, 0);
    assert.ok(existingCritical.delaySec > 0 && existingCritical.delaySec <= 0.36);

    const newCritical = getMarkerEntranceConfig("Critical", true, 0);
    const newHigh = getMarkerEntranceConfig("High", true, 0);
    const newLow = getMarkerEntranceConfig("Low", true, 0);

    assert.equal(newCritical.shockwaveCount, 2);
    assert.equal(newHigh.shockwaveCount, 2);
    assert.equal(newLow.shockwaveCount, 1);
    assert.ok(newCritical.dropDistancePx > newHigh.dropDistancePx);
    assert.ok(newHigh.dropDistancePx > newLow.dropDistancePx);
    assert.ok(NEW_MARKER_HIGHLIGHT_MS >= 4000);
  });

  it("computes smooth zoom-in camera transitions and honors reduced motion and compact viewports", () => {
    const fullFromOverview = computeMarkerSelectionFlyTo({ currentZoom: 9, compact: false });
    assert.equal(fullFromOverview.targetZoom, 12);
    assert.equal(fullFromOverview.animate, true);
    assert.ok(fullFromOverview.durationSec >= 0.7 && fullFromOverview.durationSec <= 1.15);
    assert.ok(fullFromOverview.easeLinearity > 0 && fullFromOverview.easeLinearity < 0.5);

    const fullAlreadyClose = computeMarkerSelectionFlyTo({ currentZoom: 14, compact: false });
    assert.equal(fullAlreadyClose.targetZoom, 14);

    const compactFromOverview = computeMarkerSelectionFlyTo({ currentZoom: 9, compact: true });
    assert.equal(compactFromOverview.targetZoom, 11);
    assert.ok(compactFromOverview.verticalOffsetPx < fullFromOverview.verticalOffsetPx);

    const reduced = computeMarkerSelectionFlyTo({
      currentZoom: 9,
      compact: false,
      reducedMotion: true,
    });
    assert.equal(reduced.animate, false);
    assert.equal(reduced.durationSec, 0);
  });

  it("returns urgency-harmonized glowing ring geometry and lift scale for selected markers", () => {
    const critGlow = getMarkerSelectionConfig("Critical");
    const highGlow = getMarkerSelectionConfig("High");
    const medGlow = getMarkerSelectionConfig("Medium");
    const lowGlow = getMarkerSelectionConfig("Low");

    assert.ok(critGlow.selectedScale > 1.15);
    assert.ok(critGlow.liftY < 0);
    assert.ok(critGlow.rippleScale > medGlow.rippleScale);
    assert.notEqual(critGlow.ringHex, highGlow.ringHex);
    assert.notEqual(highGlow.ringHex, medGlow.ringHex);
    assert.notEqual(medGlow.ringHex, lowGlow.ringHex);
  });
});

