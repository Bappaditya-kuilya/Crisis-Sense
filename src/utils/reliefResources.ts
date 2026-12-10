import type { LiveReliefResource } from "../types/incident";

export type ReliefResourceType = "hospital" | "shelter" | "supply";

export interface EmergencyReliefResource {
  id: string;
  name: string;
  type: ReliefResourceType;
  district: string;
  lat: number;
  lng: number;
  capacityLabel: string;
  suppliesSummary: string;
  status: "Operational" | "Standby";
}

/**
 * Verified Purba Medinipur & coastal West Bengal emergency relief staging locations
 * for map overlay reference (decision-support prototype catalog).
 */
export const EMERGENCY_RELIEF_RESOURCES: EmergencyReliefResource[] = [
  {
    id: "res-hosp-tamluk",
    name: "Tamluk District Hospital",
    type: "hospital",
    district: "Purba Medinipur, WB",
    lat: 22.2974,
    lng: 87.9218,
    capacityLabel: "420 beds · 24/7 Trauma & Oxygen",
    suppliesSummary: "Emergency ER, backup generators, 6 ambulances staged",
    status: "Operational",
  },
  {
    id: "res-hosp-haldia",
    name: "Haldia Sub-Divisional Hospital",
    type: "hospital",
    district: "Purba Medinipur, WB",
    lat: 22.0542,
    lng: 88.0986,
    capacityLabel: "250 beds · Emergency Ward",
    suppliesSummary: "Trauma bay, oxygen concentrators, flood ambulance staging",
    status: "Operational",
  },
  {
    id: "res-hosp-contai",
    name: "Contai Sub-Divisional Hospital",
    type: "hospital",
    district: "Purba Medinipur, WB",
    lat: 21.7819,
    lng: 87.7468,
    capacityLabel: "300 beds · Maternity & Trauma",
    suppliesSummary: "Emergency obstetrics, trauma care, diesel power backup",
    status: "Operational",
  },
  {
    id: "res-hosp-uluberia",
    name: "Uluberia Medical College & Hospital",
    type: "hospital",
    district: "Howrah, WB",
    lat: 22.4738,
    lng: 88.1021,
    capacityLabel: "500 beds · ICU & Pediatric ER",
    suppliesSummary: "Pediatric trauma unit, blood bank, 108 ambulance dispatch bay",
    status: "Operational",
  },
  {
    id: "res-shelter-digha",
    name: "Digha Multi-Purpose Cyclone Shelter",
    type: "shelter",
    district: "Purba Medinipur, WB",
    lat: 21.6312,
    lng: 87.5234,
    capacityLabel: "650 evacuees capacity",
    suppliesSummary: "Elevated RCC building, drinking water tanks, solar lighting",
    status: "Operational",
  },
  {
    id: "res-shelter-nandigram",
    name: "Nandigram Block 1 Flood Shelter",
    type: "shelter",
    district: "Purba Medinipur, WB",
    lat: 22.0165,
    lng: 87.9742,
    capacityLabel: "480 evacuees capacity",
    suppliesSummary: "Dry rations, medical first-aid desk, women & child safe bay",
    status: "Operational",
  },
  {
    id: "res-shelter-mandarmani",
    name: "Mandarmani Coastal Relief Camp",
    type: "shelter",
    district: "Purba Medinipur, WB",
    lat: 21.6745,
    lng: 87.7164,
    capacityLabel: "400 evacuees capacity",
    suppliesSummary: "High-ground concrete shelter, clean water, tarpaulins",
    status: "Operational",
  },
  {
    id: "res-shelter-diamond",
    name: "Diamond Harbour Flood Relief Centre",
    type: "shelter",
    district: "South 24 Parganas, WB",
    lat: 22.1995,
    lng: 88.1812,
    capacityLabel: "520 evacuees capacity",
    suppliesSummary: "Community kitchen, ORS packets, infant care kits",
    status: "Operational",
  },
  {
    id: "res-supply-kolaghat",
    name: "Kolaghat NDRF Boat & Supply Depot",
    type: "supply",
    district: "Purba Medinipur, WB",
    lat: 22.4292,
    lng: 87.8794,
    capacityLabel: "8 Inflatable Boats · Heavy Clearance",
    suppliesSummary: "Chainsaws, floodlights, life jackets, satellite comms",
    status: "Operational",
  },
  {
    id: "res-supply-panskura",
    name: "Panskura District Relief & Water Hub",
    type: "supply",
    district: "Purba Medinipur, WB",
    lat: 22.3935,
    lng: 87.7524,
    capacityLabel: "15,000 L Water · 2,000 Dry Kits",
    suppliesSummary: "Bottled water, chlorine tablets, insulin cold-chain storage",
    status: "Operational",
  },
  {
    id: "res-supply-mahishadal",
    name: "Mahishadal Forward Supply Station",
    type: "supply",
    district: "Purba Medinipur, WB",
    lat: 22.1764,
    lng: 87.9838,
    capacityLabel: "4 Rescue Boats · Ration Staging",
    suppliesSummary: "Baby formula, blankets, portable power banks, medical kits",
    status: "Standby",
  },
];

/** Local demo fallback when live resource feeds are unavailable. */
export function toFallbackLiveResources(): LiveReliefResource[] {
  return EMERGENCY_RELIEF_RESOURCES.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    district: r.district,
    lat: r.lat,
    lng: r.lng,
    total_capacity: 300,
    occupied_count: 140,
    capacityLabel: r.capacityLabel,
    suppliesSummary: r.suppliesSummary,
    status: r.status,
    updated_at: new Date().toISOString(),
  }));
}

export function filterReliefResources(
  resources: EmergencyReliefResource[],
  allowedTypes?: ReliefResourceType[],
): EmergencyReliefResource[] {
  if (!allowedTypes || allowedTypes.length === 0) return resources;
  const set = new Set(allowedTypes);
  return resources.filter((r) => set.has(r.type));
}

export function summarizeReliefResources(resources: EmergencyReliefResource[]): {
  total: number;
  hospitals: number;
  shelters: number;
  supplies: number;
} {
  let hospitals = 0;
  let shelters = 0;
  let supplies = 0;

  for (const r of resources) {
    if (r.type === "hospital") hospitals += 1;
    else if (r.type === "shelter") shelters += 1;
    else if (r.type === "supply") supplies += 1;
  }

  return {
    total: resources.length,
    hospitals,
    shelters,
    supplies,
  };
}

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
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestReliefResource<
  T extends { lat: number; lng: number; type: ReliefResourceType },
>(
  lat: number,
  lng: number,
  resources: T[] = EMERGENCY_RELIEF_RESOURCES as unknown as T[],
  type?: ReliefResourceType,
): { resource: T; distanceKm: number } | null {
  const candidates = type ? resources.filter((r) => r.type === type) : resources;
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestDist = haversineDistanceKm(lat, lng, best.lat, best.lng);

  for (let i = 1; i < candidates.length; i++) {
    const d = haversineDistanceKm(lat, lng, candidates[i].lat, candidates[i].lng);
    if (d < bestDist) {
      bestDist = d;
      best = candidates[i];
    }
  }

  return {
    resource: best,
    distanceKm: Number(bestDist.toFixed(1)),
  };
}

export interface ReliefRouteLeg<
  T extends { id: string; name: string; type: ReliefResourceType; lat: number; lng: number },
> {
  type: ReliefResourceType;
  resource: T;
  distanceKm: number;
  etaMinutes: number;
}

/**
 * Computes nearest operational relief corridor legs (Hospital, Flood Shelter, Supply Station)
 * for any verified incident or citizen GPS coordinate. Uses conservative 22 km/h flood-corridor
 * emergency transit speed with a 4-minute staging floor.
 */
export function computeNearestReliefRoutes<
  T extends {
    id: string;
    name: string;
    type: ReliefResourceType;
    lat: number;
    lng: number;
    status?: string;
  },
>(lat: number, lng: number, resources: T[]): ReliefRouteLeg<T>[] {
  const types: ReliefResourceType[] = ["hospital", "shelter", "supply"];
  const legs: ReliefRouteLeg<T>[] = [];

  for (const type of types) {
    const available = resources.filter((r) => r.type === type && r.status !== "Full");
    const pool = available.length > 0 ? available : resources.filter((r) => r.type === type);
    const nearest = findNearestReliefResource(lat, lng, pool, type);
    if (nearest) {
      const etaMinutes = Math.max(4, Math.round((nearest.distanceKm / 22) * 60));
      legs.push({
        type,
        resource: nearest.resource,
        distanceKm: nearest.distanceKm,
        etaMinutes,
      });
    }
  }

  return legs;
}

export function computeOccupancyPct(occupied: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((occupied / total) * 100)));
}

export function deriveResourceStatus(
  occupied: number,
  total: number,
  explicitStatus?: "Operational" | "Near Capacity" | "Full" | "Standby",
): "Operational" | "Near Capacity" | "Full" | "Standby" {
  if (explicitStatus === "Standby") return "Standby";
  const pct = computeOccupancyPct(occupied, total);
  if (pct >= 98) return "Full";
  if (pct >= 80) return "Near Capacity";
  return "Operational";
}

export interface CoastalLandmark {
  name: string;
  block: string;
  lat: number;
  lng: number;
}

export const COASTAL_LANDMARKS: CoastalLandmark[] = [
  { name: "Haldia Station", block: "Haldia", lat: 22.0257, lng: 88.0583 },
  { name: "Durgachak Sector B", block: "Haldia", lat: 22.0665, lng: 88.1185 },
  { name: "Tamluk Hospital More", block: "Tamluk", lat: 22.2974, lng: 87.9218 },
  { name: "Contai Bus Stand", block: "Contai", lat: 21.7785, lng: 87.7524 },
  { name: "Old Digha Sea Embankment", block: "Digha", lat: 21.6266, lng: 87.5074 },
  { name: "Nandigram Block 1", block: "Nandigram", lat: 22.0124, lng: 87.9885 },
  { name: "Kolaghat Thermal Bridge", block: "Kolaghat", lat: 22.4314, lng: 87.8685 },
  { name: "Uluberia Ward 7", block: "Uluberia", lat: 22.4685, lng: 88.1072 },
  { name: "Egra Central Market", block: "Egra", lat: 21.8994, lng: 87.5378 },
  { name: "Khejuri Coastal Embankment", block: "Khejuri", lat: 21.8554, lng: 87.9165 },
];

export function findNearestCoastalLandmark(
  lat: number,
  lng: number,
): { landmark: CoastalLandmark; distanceKm: number } {
  let best = COASTAL_LANDMARKS[0];
  let bestDist = haversineDistanceKm(lat, lng, best.lat, best.lng);
  for (let i = 1; i < COASTAL_LANDMARKS.length; i++) {
    const d = haversineDistanceKm(lat, lng, COASTAL_LANDMARKS[i].lat, COASTAL_LANDMARKS[i].lng);
    if (d < bestDist) {
      bestDist = d;
      best = COASTAL_LANDMARKS[i];
    }
  }
  return { landmark: best, distanceKm: Number(bestDist.toFixed(1)) };
}
