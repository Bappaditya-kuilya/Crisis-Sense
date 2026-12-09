import type { Urgency } from "../types/incident";

export const NEW_MARKER_HIGHLIGHT_MS = 6500;

export interface MarkerEntranceConfig {
  dropDistancePx: number;
  initialScale: number;
  stiffness: number;
  damping: number;
  mass: number;
  delaySec: number;
  shockwaveCount: number;
  shockwaveScale: number;
  shockwaveDurationSec: number;
}

/**
 * Pure detector that identifies genuinely newly plotted emergency marker IDs
 * after the map has completed its initial load.
 *
 * - On initial mount (`initialized === false`), returns `[]` so historical
 *   seed incidents play a subtle staggered entrance rather than triggering
 *   false-positive "NEW" alert shockwaves.
 * - After initialization (`initialized === true`), returns every currently
 *   plotted ID not previously seen—covering both brand-new incoming distress
 *   reports and unlocated incidents newly verified with coordinates.
 */
export function detectNewMarkerIds(params: {
  previousIds: ReadonlySet<string>;
  currentIds: readonly string[];
  initialized: boolean;
}): string[] {
  const { previousIds, currentIds, initialized } = params;
  if (!initialized) {
    return [];
  }
  const newlyArrived: string[] = [];
  for (const id of currentIds) {
    if (!previousIds.has(id)) {
      newlyArrived.push(id);
    }
  }
  return newlyArrived;
}

/**
 * Computes urgency-tuned Framer Motion spring & attention-shockwave parameters
 * for verified incident markers.
 */
export function getMarkerEntranceConfig(
  urgency: Urgency,
  isNewArrival: boolean,
  staggerIndex: number
): MarkerEntranceConfig {
  if (!isNewArrival) {
    return {
      dropDistancePx: 14,
      initialScale: 0.45,
      stiffness: 340,
      damping: 22,
      mass: 0.8,
      delaySec: Math.min(Math.max(0, staggerIndex) * 0.045, 0.36),
      shockwaveCount: 0,
      shockwaveScale: 1,
      shockwaveDurationSec: 0,
    };
  }

  switch (urgency) {
    case "Critical":
      return {
        dropDistancePx: 44,
        initialScale: 0.2,
        stiffness: 430,
        damping: 16,
        mass: 0.72,
        delaySec: 0,
        shockwaveCount: 2,
        shockwaveScale: 3.1,
        shockwaveDurationSec: 1.15,
      };
    case "High":
      return {
        dropDistancePx: 36,
        initialScale: 0.25,
        stiffness: 400,
        damping: 18,
        mass: 0.75,
        delaySec: 0,
        shockwaveCount: 2,
        shockwaveScale: 2.75,
        shockwaveDurationSec: 1.1,
      };
    case "Medium":
      return {
        dropDistancePx: 28,
        initialScale: 0.3,
        stiffness: 370,
        damping: 20,
        mass: 0.78,
        delaySec: 0,
        shockwaveCount: 1,
        shockwaveScale: 2.4,
        shockwaveDurationSec: 1.0,
      };
    case "Low":
    default:
      return {
        dropDistancePx: 22,
        initialScale: 0.35,
        stiffness: 340,
        damping: 21,
        mass: 0.8,
        delaySec: 0,
        shockwaveCount: 1,
        shockwaveScale: 2.1,
        shockwaveDurationSec: 0.95,
      };
  }
}

export interface MarkerSelectionFlyConfig {
  targetZoom: number;
  durationSec: number;
  easeLinearity: number;
  animate: boolean;
  verticalOffsetPx: number;
}

export interface MarkerSelectionGlowConfig {
  ringHex: string;
  glowRgba: string;
  outerGlowRgba: string;
  haloFillRgba: string;
  selectedScale: number;
  liftY: number;
  pulseDurationSec: number;
  rippleScale: number;
}

/**
 * Computes smooth Leaflet flyTo parameters when an operator selects an incident
 * marker on the verified map. Guarantees a gentle zoom-in without jarring jumps
 * or over-zooming, and honors prefers-reduced-motion.
 */
export function computeMarkerSelectionFlyTo(params: {
  currentZoom: number;
  compact?: boolean;
  reducedMotion?: boolean;
}): MarkerSelectionFlyConfig {
  const { currentZoom, compact = false, reducedMotion = false } = params;
  const minFocusZoom = compact ? 11 : 12;
  const maxFocusZoom = compact ? 13 : 14;

  const desiredZoom =
    currentZoom < minFocusZoom
      ? minFocusZoom
      : Math.min(maxFocusZoom, currentZoom + 1);
  const targetZoom = Math.max(minFocusZoom, Math.min(maxFocusZoom, desiredZoom));
  const zoomDelta = Math.abs(targetZoom - currentZoom);

  if (reducedMotion) {
    return {
      targetZoom,
      durationSec: 0,
      easeLinearity: 1,
      animate: false,
      verticalOffsetPx: compact ? 36 : 52,
    };
  }

  const durationSec = Number(
    Math.min(1.15, Math.max(0.7, 0.65 + zoomDelta * 0.14)).toFixed(2)
  );

  return {
    targetZoom,
    durationSec,
    easeLinearity: 0.22,
    animate: true,
    verticalOffsetPx: compact ? 36 : 52,
  };
}

/**
 * Returns urgency-harmonized glowing ring colors and spring lift geometry for
 * a selected emergency incident marker.
 */
export function getMarkerSelectionConfig(
  urgency: Urgency
): MarkerSelectionGlowConfig {
  switch (urgency) {
    case "Critical":
      return {
        ringHex: "#FF6B5B",
        glowRgba: "rgba(229, 77, 61, 0.72)",
        outerGlowRgba: "rgba(229, 77, 61, 0.34)",
        haloFillRgba: "rgba(229, 77, 61, 0.26)",
        selectedScale: 1.24,
        liftY: -4,
        pulseDurationSec: 1.85,
        rippleScale: 2.5,
      };
    case "High":
      return {
        ringHex: "#FBBF24",
        glowRgba: "rgba(245, 158, 11, 0.70)",
        outerGlowRgba: "rgba(245, 158, 11, 0.32)",
        haloFillRgba: "rgba(245, 158, 11, 0.24)",
        selectedScale: 1.22,
        liftY: -4,
        pulseDurationSec: 2.0,
        rippleScale: 2.4,
      };
    case "Medium":
      return {
        ringHex: "#60A5FA",
        glowRgba: "rgba(59, 130, 246, 0.68)",
        outerGlowRgba: "rgba(59, 130, 246, 0.30)",
        haloFillRgba: "rgba(59, 130, 246, 0.22)",
        selectedScale: 1.2,
        liftY: -3,
        pulseDurationSec: 2.15,
        rippleScale: 2.3,
      };
    case "Low":
    default:
      return {
        ringHex: "#CBD5E1",
        glowRgba: "rgba(148, 163, 184, 0.65)",
        outerGlowRgba: "rgba(148, 163, 184, 0.28)",
        haloFillRgba: "rgba(148, 163, 184, 0.22)",
        selectedScale: 1.18,
        liftY: -3,
        pulseDurationSec: 2.25,
        rippleScale: 2.2,
      };
  }
}

