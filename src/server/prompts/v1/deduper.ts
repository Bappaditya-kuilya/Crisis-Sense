import { levenshteinDistance, resolveKnownCoordinates } from "../../geoGazetteer.ts";

export const PROMPT_VERSION = "v2.2.0";

export interface DedupeCandidate {
  id: string;
  location: string | null;
  location_evidence: string | null;
  resources_needed: string[];
  headline: string;
  created_at: string;
  is_prank_or_spam?: boolean;
  verification_status?: string;
}

export interface DedupeMatchSignals {
  location_score: number;
  resource_overlap: number;
  hazard_category: string;
  same_canonical_place: boolean;
  time_delta_minutes: number;
}

export interface DedupeDecision {
  should_merge: boolean;
  target_cluster_id: string | null;
  similarity: number;
  reason: string;
  signals?: DedupeMatchSignals;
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
    .replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return new Set(cleaned);
}

/**
 * Computes Jaccard similarity with edit-distance-1 typo tolerance for ASCII tokens >= 5 chars
 * (so "Kontai" matches "Contai" and "Haldya" matches "Haldia", while distinct towns like
 * "Egra" vs "Ramnagar" stay strictly at 0).
 */
function fuzzyLocationJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const matchedB = new Set<string>();
  let intersection = 0;

  for (const tokenA of a) {
    if (b.has(tokenA)) {
      intersection += 1;
      matchedB.add(tokenA);
      continue;
    }
    if (/^[a-z]{5,}$/.test(tokenA)) {
      for (const tokenB of b) {
        if (matchedB.has(tokenB) || !/^[a-z]{5,}$/.test(tokenB)) continue;
        if (Math.abs(tokenA.length - tokenB.length) > 1) continue;
        if (levenshteinDistance(tokenA, tokenB) === 1) {
          intersection += 1;
          matchedB.add(tokenB);
          break;
        }
      }
    }
  }

  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function hasIndicScript(text: string): boolean {
  return /[\u0900-\u097f\u0980-\u09ff]/.test(text);
}

function hazardCategory(text: string, resources: string[]): string {
  const combined = `${text} ${resources.join(" ")}`.toLowerCase();
  if (/(wire|electric|shock|current|transformer|बिजली|বিদ্যুৎ)/i.test(combined)) return "electrical";
  if (/(fire|smoke|blast|cylinder|आग|আগুন)/i.test(combined)) return "fire";
  if (/(flood|jol|paani|boat|trapped|water|surge|submerged|पानी|बाढ़|জল|বন্যা|নৌকা)/i.test(combined))
    return "flood";
  if (
    /(ambulance|injured|bleeding|medical|oxygen|doctor|hospital|एम्बुलेंस|घायल|অ্যাম্বুলেন্স|আহত)/i.test(
      combined
    )
  )
    return "medical";
  if (/(tree|road|bridge|collapse|wall|पेड़|গাছ|রাস্তা)/i.test(combined)) return "infrastructure";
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
  const incomingResources = new Set(incoming.resources_needed.map((r) => r.toLowerCase().trim()));
  const sixHoursMs = 6 * 60 * 60 * 1000;

  let bestMatch: DedupeDecision = {
    should_merge: false,
    target_cluster_id: null,
    similarity: 0,
    reason: "No matching active incident cluster within 6-hour location window.",
  };

  for (const existing of existingClusters) {
    if (existing.is_prank_or_spam) continue;
    // Never merge new incoming distress into already resolved or rejected clusters
    if (existing.verification_status === "resolved" || existing.verification_status === "rejected") {
      continue;
    }
    if (!canAttemptDuplicateMerge(incoming, existing)) continue;

    const existingTs = Date.parse(existing.created_at);
    const deltaMs = !Number.isNaN(existingTs) ? Math.abs(nowMs - existingTs) : 0;
    if (!Number.isNaN(existingTs) && deltaMs > sixHoursMs) {
      continue;
    }

    const existingTokens = tokenize(existing.location!);
    const existingCanonical = resolveKnownCoordinates(existing.location)?.canonical ?? null;
    const existingHazard = hazardCategory(existing.headline, existing.resources_needed);
    const existingResources = new Set(existing.resources_needed.map((r) => r.toLowerCase().trim()));

    // Never merge distinct specific hazards (e.g. electrical wire vs floodwater)
    if (
      incomingHazard !== "general" &&
      existingHazard !== "general" &&
      incomingHazard !== existingHazard
    ) {
      continue;
    }

    const tokenSim = fuzzyLocationJaccard(incomingTokens, existingTokens);
    const sameCanonical =
      Boolean(incomingCanonical && existingCanonical && incomingCanonical === existingCanonical);
    const crossScriptCanonical =
      sameCanonical && (hasIndicScript(incoming.location) !== hasIndicScript(existing.location!));

    // Prevent coarse-gazetteer cross-town merges (e.g. Egra vs Ramnagar) when ASCII tokens share 0 overlap
    if (tokenSim === 0 && !crossScriptCanonical) {
      continue;
    }

    // Weighted multi-signal scoring: location match + hazard compatibility + resource overlap + recency
    let locScore = tokenSim;
    if (sameCanonical && (tokenSim >= 0.25 || crossScriptCanonical)) {
      locScore = Math.max(locScore, 0.86);
    }

    const resourceOverlap = jaccardSet(incomingResources, existingResources);
    const recencyFactor = Math.max(0.85, 1 - (deltaMs / sixHoursMs) * 0.15);
    const hazardBoost = incomingHazard === existingHazard ? 0.14 : 0;
    const resourceBoost = resourceOverlap * 0.08;
    const combinedSim = Math.min(
      1,
      (locScore * 0.78 + hazardBoost + resourceBoost) * recencyFactor
    );

    const qualifies =
      (sameCanonical && (tokenSim >= 0.25 || crossScriptCanonical) && incomingHazard === existingHazard) ||
      combinedSim >= 0.75;

    if (qualifies && combinedSim > bestMatch.similarity) {
      const timeDeltaMin = Math.round(deltaMs / 60000);
      bestMatch = {
        should_merge: true,
        target_cluster_id: existing.id,
        similarity: Number(combinedSim.toFixed(2)),
        reason: `Merged with active incident at "${existing.location}" (location-verified similarity ${(combinedSim * 100).toFixed(0)}%, hazard=${incomingHazard}, Δt=${timeDeltaMin}m).`,
        signals: {
          location_score: Number(locScore.toFixed(2)),
          resource_overlap: Number(resourceOverlap.toFixed(2)),
          hazard_category: incomingHazard,
          same_canonical_place: sameCanonical,
          time_delta_minutes: timeDeltaMin,
        },
      };
    }
  }

  return bestMatch;
}
