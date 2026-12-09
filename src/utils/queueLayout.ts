import type { IncidentCluster } from "../types/incident";

export type QueueFilterKey =
  | "All"
  | "NeedsVerification"
  | "Critical"
  | "High"
  | "Medium"
  | "Low"
  | "Merged"
  | "Rejected";

export interface QueueSpringTransition {
  type: "spring";
  stiffness: number;
  damping: number;
  mass: number;
}

export interface QueueTweenTransition {
  duration: number;
  ease?: [number, number, number, number];
}

export interface QueueLayoutAnimationConfig {
  tabIndicatorTransition: QueueSpringTransition | QueueTweenTransition;
  layoutTransition: QueueSpringTransition | QueueTweenTransition;
  opacityDurationSec: number;
  enterOffsetY: number;
  exitOffsetY: number;
  maxStaggerSec: number;
  staggerStepSec: number;
}

/**
 * Pure filter function for the IncidentQueue priority list.
 * Keeps rejected items isolated to the Rejected tab and filters by urgency,
 * human-verification state, merged clusters, and free-text query.
 */
export function filterIncidentClusters(
  clusters: readonly IncidentCluster[],
  filter: QueueFilterKey,
  searchQuery: string,
  compact = false
): { filtered: IncidentCluster[]; visibleItems: IncidentCluster[] } {
  const query = searchQuery.trim().toLowerCase();

  const filtered = clusters.filter((c) => {
    if (filter === "Rejected") {
      if (c.verification_status !== "rejected") return false;
    } else if (c.verification_status === "rejected") {
      return false;
    }

    if (filter === "NeedsVerification" && c.verification_status !== "needs_verification") {
      return false;
    }
    if (
      (filter === "Critical" || filter === "High" || filter === "Medium" || filter === "Low") &&
      c.urgency !== filter
    ) {
      return false;
    }
    if (filter === "Merged" && c.report_count < 2) {
      return false;
    }

    if (!query) return true;
    return (
      c.headline.toLowerCase().includes(query) ||
      (c.location ?? "").toLowerCase().includes(query) ||
      c.reason.toLowerCase().includes(query) ||
      c.source_messages.some((m) => m.masked_text.toLowerCase().includes(query))
    );
  });

  return {
    filtered,
    visibleItems: compact ? filtered.slice(0, 6) : filtered,
  };
}

/**
 * Computes tuned Framer Motion layout & shared-element spring transitions for
 * switching urgency filter tabs in IncidentQueue, honoring prefers-reduced-motion.
 */
export function getQueueLayoutConfig(
  reducedMotion: boolean
): QueueLayoutAnimationConfig {
  if (reducedMotion) {
    return {
      tabIndicatorTransition: { duration: 0.01 },
      layoutTransition: { duration: 0.01 },
      opacityDurationSec: 0.01,
      enterOffsetY: 0,
      exitOffsetY: 0,
      maxStaggerSec: 0,
      staggerStepSec: 0,
    };
  }

  return {
    tabIndicatorTransition: {
      type: "spring",
      stiffness: 480,
      damping: 36,
      mass: 0.78,
    },
    layoutTransition: {
      type: "spring",
      stiffness: 420,
      damping: 34,
      mass: 0.84,
    },
    opacityDurationSec: 0.2,
    enterOffsetY: 10,
    exitOffsetY: -6,
    maxStaggerSec: 0.14,
    staggerStepSec: 0.026,
  };
}

/**
 * Computes capped micro-stagger delay for entering incident rows.
 */
export function computeRowStaggerDelay(
  index: number,
  config: Pick<QueueLayoutAnimationConfig, "staggerStepSec" | "maxStaggerSec">
): number {
  if (config.staggerStepSec <= 0 || config.maxStaggerSec <= 0) return 0;
  return Number(
    Math.min(Math.max(0, index) * config.staggerStepSec, config.maxStaggerSec).toFixed(3)
  );
}
