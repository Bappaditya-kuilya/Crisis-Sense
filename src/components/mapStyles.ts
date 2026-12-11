import type { Urgency } from "../types/incident";
import type { ReliefResourceType } from "../utils/reliefResources";

/** Shared map constants for both the Google and OSM verified-incident maps. */
export const URGENCY_COLOR: Record<Urgency, string> = {
  Critical: "#E54D3D",
  High: "#F59E0B",
  Medium: "#3B82F6",
  Low: "#94A3B8",
};

export const RELIEF_STYLE: Record<
  ReliefResourceType,
  { color: string; symbol: string; typeBadge: string }
> = {
  hospital: { color: "#10B981", symbol: "+", typeBadge: "Hospital" },
  shelter: { color: "#0EA5E9", symbol: "S", typeBadge: "Flood Shelter" },
  supply: { color: "#8B5CF6", symbol: "R", typeBadge: "Supply Station" },
};

export const PURBA_MEDINIPUR_CENTER = { lat: 22.05, lng: 87.92 };

export const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];
