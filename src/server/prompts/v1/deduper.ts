import { resolveKnownCoordinates } from "../../geoGazetteer.ts";

export const PROMPT_VERSION = "v1.0.0";

export interface DedupeCandidate {
  id: string;
  location: string | null;
  location_evidence: string | null;
  resources_needed: string[];
  headline: string;
  created_at: string;
  is_prank_or_spam?: boolean;
}

export interface DedupeDecision {
  should_merge: boolean;
  target_cluster_id: string | null;
  similarity: number;
  reason: string;
}

const STOP_WORDS = new Set([
  "near",
  "at",
  "in",
  "the",
  "of",
  "wb",
  "west",
  "bengal",
  "purba",
  "medinipur",
  "road",
  "area",
  "pls",
  "please",
  "urgent",
  "help",
  "and",
  "or",
  "for",
  "to",
  "with",
]);

/**
 * HARD-CODED NON-NEGOTIABLE SAFETY GATE:
 * Duplicate merging is strictly prohibited whenever location or location_evidence is missing or null.
 */
export function canAttemptDuplicateMerge(
  incoming: { location: string | null; location_evidence: string | null },
  existing: { location: string | null; location_evidence: string | null }
): boolean {
  if (!incoming.location || !incoming.location.trim()) return false;
  if (!incoming.location_evidence || !incoming.location_evidence.trim()) return false;
  if (!existing.location || !existing.location.trim()) return false;
  if (!existing.location_evidence || !existing.location_evidence.trim()) return false;
  return true;
}

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return new Set(cleaned);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function hazardCategory(text: string, resources: string[]): string {
  const combined = `${text} ${resources.join(" ")}`.toLowerCase();
  if (/(wire|electric|shock|current|transformer)/i.test(combined)) return "electrical";
  if (/(fire|smoke|blast|cylinder)/i.test(combined)) return "fire";
  if (/(flood|jol|paani|boat|trapped|water|surge|submerged)/i.test(combined)) return "flood";
  if (/(ambulance|injured|bleeding|medical|oxygen|doctor|hospital)/i.test(combined)) return "medical";
  if (/(tree|road|bridge|collapse|wall)/i.test(combined)) return "infrastructure";
  return "general";
}

export function evaluateDuplicateMerge(
  incoming: {
    location: string | null;
    location_evidence: string | null;
    resources_needed: string[];
    headline: string;
    is_prank_or_spam?: boolean;
  },
  existingClusters: DedupeCandidate[],
  nowMs: number = Date.now()
): DedupeDecision {
  if (incoming.is_prank_or_spam) {
    return {
      should_merge: false,
      target_cluster_id: null,
      similarity: 0,
      reason: "Skipped deduplication for suspected prank/spam report.",
    };
  }

  if (!incoming.location || !incoming.location_evidence) {
    return {
      should_merge: false,
      target_cluster_id: null,
      similarity: 0,
      reason: "Location-gated safety rule: cannot merge reports without verified location evidence.",
    };
  }

  const incomingTokens = tokenize(incoming.location);
  const incomingCanonical = resolveKnownCoordinates(incoming.location)?.canonical ?? null;
  const incomingHazard = hazardCategory(incoming.headline, incoming.resources_needed);
  const sixHoursMs = 6 * 60 * 60 * 1000;

  let bestMatch: DedupeDecision = {
    should_merge: false,
    target_cluster_id: null,
    similarity: 0,
    reason: "No matching active incident cluster within 6-hour location window.",
  };

  for (const existing of existingClusters) {
    if (existing.is_prank_or_spam) continue;
    if (!canAttemptDuplicateMerge(incoming, existing)) continue;

    const existingTs = Date.parse(existing.created_at);
    if (!Number.isNaN(existingTs) && Math.abs(nowMs - existingTs) > sixHoursMs) {
      continue;
    }

    const existingTokens = tokenize(existing.location!);
    const existingCanonical = resolveKnownCoordinates(existing.location)?.canonical ?? null;
    const existingHazard = hazardCategory(existing.headline, existing.resources_needed);

    // Never merge distinct specific hazards (e.g. electrical wire vs floodwater)
    if (
      incomingHazard !== "general" &&
      existingHazard !== "general" &&
      incomingHazard !== existingHazard
    ) {
      continue;
    }

    const tokenSim = jaccardSimilarity(incomingTokens, existingTokens);
    const sameCanonical =
      Boolean(incomingCanonical && existingCanonical && incomingCanonical === existingCanonical);

    // Prevent coarse-gazetteer cross-town merges (e.g. Egra vs Ramnagar) when verbatim tokens share 0 overlap
    if (tokenSim === 0) {
      continue;
    }

    // Require strong location match + compatible hazard
    let locScore = tokenSim;
    if (sameCanonical && tokenSim >= 0.25) {
      locScore = Math.max(locScore, 0.85);
    }

    const hazardBoost = incomingHazard === existingHazard ? 0.15 : 0;
    const combinedSim = Math.min(1, locScore * 0.85 + hazardBoost);

    if ((sameCanonical && tokenSim >= 0.25 && incomingHazard === existingHazard) || combinedSim >= 0.78) {
      if (combinedSim > bestMatch.similarity) {
        bestMatch = {
          should_merge: true,
          target_cluster_id: existing.id,
          similarity: Number(combinedSim.toFixed(2)),
          reason: `Merged with active incident at "${existing.location}" (location-verified similarity ${(combinedSim * 100).toFixed(0)}%).`,
        };
      }
    }
  }

  return bestMatch;
}
