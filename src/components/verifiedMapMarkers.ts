import L from "leaflet";
import type { IncidentCluster, LiveReliefResource, Urgency } from "../types/incident";
import { computeOccupancyPct, type ReliefResourceType } from "../utils/reliefResources";

/**
 * Leaflet marker/popup builders for the verified-incident map.
 * Kept separate from the component so VerifiedMap stays focused on map lifecycle.
 */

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

export function createEmptyIncidentIcon() {
  return L.divIcon({
    className: "crisissense-pin-wrapper",
    html: "",
    iconSize: [28, 34],
    iconAnchor: [14, 32],
    popupAnchor: [0, -30],
  });
}

export function buildIncidentPopup(
  cluster: IncidentCluster,
  onInspect: (c: IncidentCluster) => void,
  onRouteNearest: (c: IncidentCluster) => void,
): HTMLDivElement {
  const popupEl = document.createElement("div");
  popupEl.style.minWidth = "210px";
  popupEl.style.fontFamily = "var(--font-body)";

  const titleEl = document.createElement("div");
  titleEl.style.fontWeight = "700";
  titleEl.style.fontSize = "12.5px";
  titleEl.style.color = "#0F172A";
  titleEl.textContent = cluster.location ?? "";

  const metaEl = document.createElement("div");
  metaEl.style.fontSize = "11px";
  metaEl.style.color = "#475569";
  metaEl.style.marginTop = "2px";
  metaEl.textContent = `${cluster.urgency} · Score ${cluster.priority_score} · ${Math.round(cluster.confidence * 100)}%`;

  const reasonEl = document.createElement("p");
  reasonEl.style.fontSize = "11.5px";
  reasonEl.style.color = "#334155";
  reasonEl.style.margin = "6px 0 8px";
  reasonEl.textContent = cluster.reason;

  const actionsRow = document.createElement("div");
  actionsRow.style.display = "flex";
  actionsRow.style.gap = "6px";
  actionsRow.style.flexWrap = "wrap";

  const inspectBtn = document.createElement("button");
  inspectBtn.type = "button";
  inspectBtn.textContent = "Inspect →";
  inspectBtn.style.background = "#0F172A";
  inspectBtn.style.color = "#FFFFFF";
  inspectBtn.style.border = "none";
  inspectBtn.style.borderRadius = "6px";
  inspectBtn.style.padding = "5px 9px";
  inspectBtn.style.fontSize = "11px";
  inspectBtn.style.fontWeight = "600";
  inspectBtn.style.cursor = "pointer";
  inspectBtn.addEventListener("click", () => onInspect(cluster));

  const routeBtn = document.createElement("button");
  routeBtn.type = "button";
  routeBtn.textContent = "Nearest Relief";
  routeBtn.style.background = "#059669";
  routeBtn.style.color = "#FFFFFF";
  routeBtn.style.border = "none";
  routeBtn.style.borderRadius = "6px";
  routeBtn.style.padding = "5px 9px";
  routeBtn.style.fontSize = "11px";
  routeBtn.style.fontWeight = "600";
  routeBtn.style.cursor = "pointer";
  routeBtn.addEventListener("click", () => onRouteNearest(cluster));

  actionsRow.appendChild(inspectBtn);
  actionsRow.appendChild(routeBtn);

  popupEl.appendChild(titleEl);
  popupEl.appendChild(metaEl);
  popupEl.appendChild(reasonEl);
  popupEl.appendChild(actionsRow);

  return popupEl;
}

export function createReliefIcon(type: ReliefResourceType, isHighlighted: boolean) {
  const cfg = RELIEF_STYLE[type];
  const size = isHighlighted ? 28 : 24;

  const box = document.createElement("div");
  box.style.width = `${size}px`;
  box.style.height = `${size}px`;
  box.style.borderRadius = "7px";
  box.style.background = cfg.color;
  box.style.border = isHighlighted ? "2.5px solid #FEF08A" : "2px solid #ffffff";
  box.style.boxShadow = "0 3px 10px rgba(0,0,0,0.45)";
  box.style.display = "flex";
  box.style.alignItems = "center";
  box.style.justifyContent = "center";

  const label = document.createElement("span");
  label.style.color = "#ffffff";
  label.style.fontWeight = "800";
  label.style.fontSize = type === "hospital" ? "15px" : "11px";
  label.style.lineHeight = "1";
  label.style.fontFamily = "ui-monospace, monospace";
  label.textContent = cfg.symbol;

  box.appendChild(label);

  return L.divIcon({
    className: "crisissense-relief-pin",
    html: box,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -14],
  });
}

export function buildReliefPopup(resource: LiveReliefResource): HTMLDivElement {
  const cfg = RELIEF_STYLE[resource.type];
  const pct = computeOccupancyPct(resource.occupied_count, resource.total_capacity);
  const available = Math.max(0, resource.total_capacity - resource.occupied_count);

  const popupEl = document.createElement("div");
  popupEl.style.minWidth = "210px";
  popupEl.style.fontFamily = "var(--font-body)";

  const badgeEl = document.createElement("div");
  badgeEl.style.fontSize = "10.5px";
  badgeEl.style.fontWeight = "700";
  badgeEl.style.textTransform = "uppercase";
  badgeEl.style.letterSpacing = "0.04em";
  badgeEl.style.color = cfg.color;
  badgeEl.textContent = `${cfg.typeBadge} · ${resource.status}`;

  const titleEl = document.createElement("div");
  titleEl.style.fontWeight = "700";
  titleEl.style.fontSize = "12.5px";
  titleEl.style.color = "#0F172A";
  titleEl.style.marginTop = "2px";
  titleEl.textContent = resource.name;

  const capEl = document.createElement("div");
  capEl.style.fontSize = "11px";
  capEl.style.fontWeight = "600";
  capEl.style.color = pct >= 90 ? "#B91C1C" : "#0F766E";
  capEl.style.marginTop = "4px";
  capEl.textContent = `${available} open / ${resource.total_capacity} total (${pct}% occupied)`;

  const supEl = document.createElement("p");
  supEl.style.fontSize = "11.5px";
  supEl.style.color = "#475569";
  supEl.style.margin = "4px 0 0";
  supEl.textContent = resource.suppliesSummary;

  const distEl = document.createElement("div");
  distEl.style.fontSize = "10.5px";
  distEl.style.color = "#64748B";
  distEl.style.marginTop = "6px";
  distEl.textContent = `${resource.district} · ${resource.capacityLabel}`;

  popupEl.appendChild(badgeEl);
  popupEl.appendChild(titleEl);
  popupEl.appendChild(capEl);
  popupEl.appendChild(supEl);
  popupEl.appendChild(distEl);

  return popupEl;
}
