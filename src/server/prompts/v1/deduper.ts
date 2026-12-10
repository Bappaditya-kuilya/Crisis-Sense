import { levenshteinDistance, resolveKnownCoordinates } from "../../geoGazetteer.ts";

export const PROMPT_VERSION = "v2.3.0";

/** Tight 90-minute temporal deduplication window (replaces legacy 6-hour window). */
export const MAX_DEDUPE_WINDOW_MS = 90 * 60 * 1000;

/** Strict spatial Haversine merge radius in kilometers. */
export const MAX_DEDUPE_DISTANCE_KM = 1.5;

export interface DedupeCandidate {
  id: string;
  location: string | null;
  location_evidence: string | null;
  lat?: number | null;
  lng?: number | null;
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
  distance_km: number;
  time_delta_minutes: number;
  window_limit_minutes: number;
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
 * Computes great-circle Haversine distance in kilometers between two WGS84 coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function resolveVerifiedCoordinates(input: {
  location: string | null;
  lat?: number | null;
  lng?: number | null;
}): { lat: number; lng: number; canonical: string | null } | null {
  const gaz = input.location ? resolveKnownCoordinates(input.location) : null;
  if (
    typeof input.lat === "number" &&
    Number.isFinite(input.lat) &&
    typeof input.lng === "number" &&
    Number.isFinite(input.lng)
  ) {
    return {
      lat: input.lat,
      lng: input.lng,
      canonical: gaz?.canonical ?? null,
    };
  }
  if (gaz) {
    return {
      lat: gaz.lat,
      lng: gaz.lng,
      canonical: gaz.canonical,
    };
  }
  return null;
}

/**
 * HARD-CODED NON-NEGOTIABLE SAFETY GATE:
 * Duplicate merging is strictly prohibited whenever location or location_evidence is missing or null.
 */
export function canAttemptDuplicateMerge(
  incoming: { location: string | null; location_evidence: string | null },
  existing: { location: string | null; location_evidence: string | null },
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
      combined,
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
    lat?: number | null;
    lng?: number | null;
    resources_needed: string[];
    headline: string;
    is_prank_or_spam?: boolean;
  },
  existingClusters: DedupeCandidate[],
  nowMs: number = Date.now(),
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
      reason:
        "Location-gated safety rule: cannot merge reports without verified location evidence.",
    };
  }

  const incomingCoords = resolveVerifiedCoordinates(incoming);
  if (!incomingCoords) {
    return {
      should_merge: false,
      target_cluster_id: null,
      similarity: 0,
      reason:
        "Spatial safety gate: incoming location lacks verified gazetteer/GPS coordinates; kept as separate cluster.",
    };
  }

  const incomingTokens = tokenize(incoming.location);
  const incomingCanonical = incomingCoords.canonical;
  const incomingHazard = hazardCategory(incoming.headline, incoming.resources_needed);
  const incomingResources = new Set(incoming.resources_needed.map((r) => r.toLowerCase().trim()));
  const windowLimitMinutes = Math.round(MAX_DEDUPE_WINDOW_MS / 60000);

  let bestMatch: DedupeDecision = {
    should_merge: false,
    target_cluster_id: null,
    similarity: 0,
    reason: `No matching active incident cluster within ${MAX_DEDUPE_DISTANCE_KM} km and ${windowLimitMinutes}-minute spatial-temporal window.`,
  };

  for (const existing of existingClusters) {
    if (existing.is_prank_or_spam) continue;
    // Never merge new incoming distress into already resolved or rejected clusters
    if (
      existing.verification_status === "resolved" ||
      existing.verification_status === "rejected"
    ) {
      continue;
    }
    if (!canAttemptDuplicateMerge(incoming, existing)) continue;

    // Hard temporal gate: strict 90-minute window
    const existingTs = Date.parse(existing.created_at);
    const deltaMs = !Number.isNaN(existingTs) ? Math.abs(nowMs - existingTs) : 0;
    if (!Number.isNaN(existingTs) && deltaMs > MAX_DEDUPE_WINDOW_MS) {
      continue;
    }

    // Hard spatial gate: verified coordinates on both sides & Haversine distance <= 1.5 km
    const existingCoords = resolveVerifiedCoordinates(existing);
    if (!existingCoords) {
      continue;
    }
    const distanceKm = haversineDistanceKm(
      incomingCoords.lat,
      incomingCoords.lng,
      existingCoords.lat,
      existingCoords.lng,
    );
    if (distanceKm > MAX_DEDUPE_DISTANCE_KM) {
      continue;
    }

    const existingTokens = tokenize(existing.location!);
    const existingCanonical = existingCoords.canonical;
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
    const sameCanonical = Boolean(
      incomingCanonical && existingCanonical && incomingCanonical === existingCanonical,
    );
    const crossScriptCanonical =
      sameCanonical && hasIndicScript(incoming.location) !== hasIndicScript(existing.location!);

    // Prevent merging distinct named landmarks that happen to fall within 1.5 km when ASCII tokens share 0 overlap
    if (tokenSim === 0 && !crossScriptCanonical) {
      continue;
    }

    // Weighted multi-signal scoring: spatial proximity + location text + hazard + resource overlap + 90m recency
    let locScore = tokenSim;
    if (sameCanonical && (tokenSim >= 0.25 || crossScriptCanonical)) {
      locScore = Math.max(locScore, 0.86);
    }
    const spatialFactor = Math.max(0.75, 1 - (distanceKm / MAX_DEDUPE_DISTANCE_KM) * 0.25);
    const resourceOverlap = jaccardSet(incomingResources, existingResources);
    const recencyFactor = Math.max(0.85, 1 - (deltaMs / MAX_DEDUPE_WINDOW_MS) * 0.15);
    const hazardBoost = incomingHazard === existingHazard ? 0.14 : 0;
    const resourceBoost = resourceOverlap * 0.08;
    const combinedSim = Math.min(
      1,
      (locScore * 0.78 + hazardBoost + resourceBoost) * spatialFactor * recencyFactor,
    );

    const qualifies =
      (sameCanonical &&
        (tokenSim >= 0.25 || crossScriptCanonical) &&
        incomingHazard === existingHazard) ||
      combinedSim >= 0.75;

    if (qualifies && combinedSim > bestMatch.similarity) {
      const timeDeltaMin = Math.round(deltaMs / 60000);
      const roundedDist = Number(distanceKm.toFixed(2));
      bestMatch = {
        should_merge: true,
        target_cluster_id: existing.id,
        similarity: Number(combinedSim.toFixed(2)),
        reason: `Merged with active incident at "${existing.location}" (verified spatial distance ${roundedDist} km <= ${MAX_DEDUPE_DISTANCE_KM} km, similarity ${(combinedSim * 100).toFixed(0)}%, hazard=${incomingHazard}, Δt=${timeDeltaMin}m/${windowLimitMinutes}m).`,
        signals: {
          location_score: Number(locScore.toFixed(2)),
          resource_overlap: Number(resourceOverlap.toFixed(2)),
          hazard_category: incomingHazard,
          same_canonical_place: sameCanonical,
          distance_km: roundedDist,
          time_delta_minutes: timeDeltaMin,
          window_limit_minutes: windowLimitMinutes,
        },
      };
    }
  }

  return bestMatch;
}
