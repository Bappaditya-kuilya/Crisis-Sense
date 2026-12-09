import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import {
  Compass,
  Layers,
  MapPin,
  Minus,
  Navigation,
  Plus,
  ShieldAlert,
  X,
} from "lucide-react";
import type { IncidentCluster, LiveReliefResource, Urgency } from "../types/incident";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import {
  EMERGENCY_RELIEF_RESOURCES,
  computeNearestReliefRoutes,
  computeOccupancyPct,
  type ReliefResourceType,
} from "../utils/reliefResources";
import {
  NEW_MARKER_HIGHLIGHT_MS,
  computeMarkerSelectionFlyTo,
  detectNewMarkerIds,
} from "../utils/markerArrival";
import { IncidentMapMarkerPin } from "./IncidentMapMarkerPin";
import { GoogleRealtimeMap } from "./GoogleRealtimeMap";

const GOOGLE_MAPS_API_KEY = (
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ""
).trim();

interface VerifiedMapProps {
  clusters: IncidentCluster[];
  resources?: LiveReliefResource[];
  withheldCount: number;
  selectedClusterId?: string | null;
  onSelectCluster: (cluster: IncidentCluster) => void;
  uiLang?: UiLanguage;
  t: UiDictionary;
  heightClass?: string;
  compact?: boolean;
}

const URGENCY_COLOR: Record<Urgency, string> = {
  Critical: "#E54D3D",
  High: "#F59E0B",
  Medium: "#3B82F6",
  Low: "#94A3B8",
};

const RELIEF_STYLE: Record<
  ReliefResourceType,
  { color: string; symbol: string; typeBadge: string }
> = {
  hospital: { color: "#10B981", symbol: "+", typeBadge: "Hospital" },
  shelter: { color: "#0EA5E9", symbol: "S", typeBadge: "Flood Shelter" },
  supply: { color: "#8B5CF6", symbol: "R", typeBadge: "Supply Station" },
};

function createEmptyIncidentIcon() {
  return L.divIcon({
    className: "crisissense-pin-wrapper",
    html: "",
    iconSize: [28, 34],
    iconAnchor: [14, 32],
    popupAnchor: [0, -30],
  });
}

function buildIncidentPopup(
  cluster: IncidentCluster,
  onInspect: (c: IncidentCluster) => void,
  onRouteNearest: (c: IncidentCluster) => void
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

function createReliefIcon(type: ReliefResourceType, isHighlighted: boolean) {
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

function buildReliefPopup(resource: LiveReliefResource): HTMLDivElement {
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

function toFallbackLiveResources(): LiveReliefResource[] {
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

export function VerifiedMap({
  clusters,
  resources,
  withheldCount,
  selectedClusterId = null,
  onSelectCluster,
  uiLang = "en",
  t,
  heightClass = "h-[268px]",
  compact = false,
}: VerifiedMapProps) {
  const hasGoogleKey =
    GOOGLE_MAPS_API_KEY.length > 10 && GOOGLE_MAPS_API_KEY !== "MY_GOOGLE_MAPS_API_KEY";
  const [mapEngine, setMapEngine] = useState<"google" | "osm">(hasGoogleKey ? "google" : "osm");

  if (mapEngine === "google" && hasGoogleKey) {
    return (
      <GoogleRealtimeMap
        apiKey={GOOGLE_MAPS_API_KEY}
        clusters={clusters}
        resources={resources}
        withheldCount={withheldCount}
        selectedClusterId={selectedClusterId}
        onSelectCluster={onSelectCluster}
        onSwitchToOsm={() => setMapEngine("osm")}
        uiLang={uiLang}
        t={t}
        heightClass={heightClass}
        compact={compact}
      />
    );
  }

  return (
    <OsmLeafletVerifiedMap
      clusters={clusters}
      resources={resources}
      withheldCount={withheldCount}
      selectedClusterId={selectedClusterId}
      onSelectCluster={onSelectCluster}
      onSwitchToGoogle={hasGoogleKey ? () => setMapEngine("google") : undefined}
      t={t}
      heightClass={heightClass}
      compact={compact}
    />
  );
}

function OsmLeafletVerifiedMap({
  clusters,
  resources,
  withheldCount,
  selectedClusterId = null,
  onSelectCluster,
  onSwitchToGoogle,
  t,
  heightClass = "h-[268px]",
  compact = false,
}: VerifiedMapProps & { onSwitchToGoogle?: () => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const reliefLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const incidentMarkersRef = useRef<
    Map<string, { marker: L.Marker; el: HTMLElement; cluster: IncidentCluster }>
  >(new Map());
  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const arrivalTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const onSelectRef = useRef(onSelectCluster);
  onSelectRef.current = onSelectCluster;
  const compactRef = useRef(compact);
  compactRef.current = compact;

  const [showReliefResources, setShowReliefResources] = useState(false);
  const [routedClusterId, setRoutedClusterId] = useState<string | null>(null);
  const [focusedClusterId, setFocusedClusterId] = useState<string | null>(selectedClusterId);
  const [currentZoom, setCurrentZoom] = useState<number>(9);
  const [newArrivalIds, setNewArrivalIds] = useState<Set<string>>(() => new Set());
  const [markerPortals, setMarkerPortals] = useState<
    Array<{ cluster: IncidentCluster; el: HTMLElement; index: number }>
  >([]);

  const focusedClusterIdRef = useRef<string | null>(focusedClusterId);
  focusedClusterIdRef.current = focusedClusterId;

  const flyToClusterSmoothly = (cluster: IncidentCluster) => {
    const map = mapRef.current;
    if (!map || typeof cluster.lat !== "number" || typeof cluster.lng !== "number") return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const flyCfg = computeMarkerSelectionFlyTo({
      currentZoom: map.getZoom(),
      compact: compactRef.current,
      reducedMotion: prefersReducedMotion,
    });

    // Offset camera slightly north so the focused pin and popup sit cleanly in view
    const projectedTarget = map.project([cluster.lat, cluster.lng], flyCfg.targetZoom);
    const shiftedCenter = map.unproject(
      projectedTarget.subtract([0, flyCfg.verticalOffsetPx]),
      flyCfg.targetZoom
    );

    map.stop();
    if (flyCfg.animate) {
      map.flyTo(shiftedCenter, flyCfg.targetZoom, {
        animate: true,
        duration: flyCfg.durationSec,
        easeLinearity: flyCfg.easeLinearity,
      });
    } else {
      map.setView(shiftedCenter, flyCfg.targetZoom, { animate: false });
    }
  };
  const flyToClusterRef = useRef(flyToClusterSmoothly);
  flyToClusterRef.current = flyToClusterSmoothly;

  const liveResources = useMemo(
    () => (resources && resources.length > 0 ? resources : toFallbackLiveResources()),
    [resources]
  );

  // Strictly verified locations ONLY (Non-Negotiable PRD rule)
  const verifiedClusters = useMemo(
    () =>
      clusters.filter(
        (c) =>
          c.verification_status !== "rejected" &&
          c.location !== null &&
          c.location_verified &&
          typeof c.lat === "number" &&
          typeof c.lng === "number"
      ),
    [clusters]
  );

  const routedCluster = useMemo(
    () => verifiedClusters.find((c) => c.id === routedClusterId) ?? null,
    [verifiedClusters, routedClusterId]
  );

  const routeLegs = useMemo(() => {
    if (!routedCluster || routedCluster.lat === null || routedCluster.lng === null) return [];
    return computeNearestReliefRoutes(routedCluster.lat, routedCluster.lng, liveResources);
  }, [routedCluster, liveResources]);

  const highlightedResourceIds = useMemo(
    () => new Set(routeLegs.map((leg) => leg.resource.id)),
    [routeLegs]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.05, 87.92],
      zoom: 9,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer("/api/tiles/osm/{z}/{x}/{y}", {
      maxZoom: 17,
      minZoom: 6,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    routeLayerGroupRef.current = L.layerGroup().addTo(map);
    reliefLayerGroupRef.current = L.layerGroup().addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const handleZoomUpdate = () => setCurrentZoom(map.getZoom());
    const handleMapCanvasClick = () => setFocusedClusterId(null);
    map.on("zoomend", handleZoomUpdate);
    map.on("click", handleMapCanvasClick);

    return () => {
      map.off("zoomend", handleZoomUpdate);
      map.off("click", handleMapCanvasClick);
      arrivalTimersRef.current.forEach((timer) => clearTimeout(timer));
      arrivalTimersRef.current.clear();
      incidentMarkersRef.current.clear();
      knownIdsRef.current.clear();
      initializedRef.current = false;
      setMarkerPortals([]);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      reliefLayerGroupRef.current = null;
      routeLayerGroupRef.current = null;
    };
  }, []);

  // Sync external incident selection (e.g. clicking an incident card) with map focus glow & zoom
  const lastSyncedExternalIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedClusterId) {
      lastSyncedExternalIdRef.current = null;
      return;
    }
    if (lastSyncedExternalIdRef.current === selectedClusterId) return;
    const target = verifiedClusters.find((c) => c.id === selectedClusterId);
    if (!target) return;
    lastSyncedExternalIdRef.current = selectedClusterId;
    setFocusedClusterId(target.id);
    flyToClusterRef.current(target);
  }, [selectedClusterId, verifiedClusters]);

  // Verified incident markers layer (stable Leaflet markers with React Framer Motion portals)
  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    const currentIds = verifiedClusters.map((c) => c.id);
    const currentIdSet = new Set(currentIds);

    // Detect newly arrived incident markers after initial map hydration
    const newlyArrived = detectNewMarkerIds({
      previousIds: knownIdsRef.current,
      currentIds,
      initialized: initializedRef.current,
    });

    if (newlyArrived.length > 0) {
      setNewArrivalIds((prev) => {
        const next = new Set(prev);
        newlyArrived.forEach((id) => next.add(id));
        return next;
      });

      newlyArrived.forEach((id) => {
        const existingTimer = arrivalTimersRef.current.get(id);
        if (existingTimer) clearTimeout(existingTimer);
        const timer = setTimeout(() => {
          arrivalTimersRef.current.delete(id);
          setNewArrivalIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, NEW_MARKER_HIGHLIGHT_MS);
        arrivalTimersRef.current.set(id, timer);
      });
    }

    // Update known baseline once at least one render pass has settled (or immediately if seeded)
    knownIdsRef.current = new Set(currentIds);
    if (currentIds.length > 0 || initializedRef.current) {
      initializedRef.current = true;
    }

    // Remove stale Leaflet markers that are no longer plotted
    incidentMarkersRef.current.forEach((entry, id) => {
      if (!currentIdSet.has(id)) {
        group.removeLayer(entry.marker);
        incidentMarkersRef.current.delete(id);
      }
    });

    // Create or update Leaflet markers without destroying existing DOM nodes
    const nextPortals: Array<{ cluster: IncidentCluster; el: HTMLElement; index: number }> = [];

    verifiedClusters.forEach((cluster, index) => {
      const isSelected = focusedClusterIdRef.current === cluster.id;
      const isNew = newArrivalIds.has(cluster.id) || newlyArrived.includes(cluster.id);
      const zIndex = isSelected
        ? 900
        : isNew
          ? 700
          : cluster.urgency === "Critical"
            ? 400
            : 300;

      const handleRouteNearest = (target: IncidentCluster) => {
        setShowReliefResources(true);
        setRoutedClusterId(target.id);
      };

      let entry = incidentMarkersRef.current.get(cluster.id);
      if (!entry) {
        const marker = L.marker([cluster.lat!, cluster.lng!], {
          icon: createEmptyIncidentIcon(),
          title: `${cluster.urgency}: ${cluster.location}`,
          zIndexOffset: zIndex,
        });
        marker.bindPopup(
          buildIncidentPopup(cluster, (c) => onSelectRef.current(c), handleRouteNearest),
          { autoPan: false, offset: L.point(0, -10) }
        );
        marker.on("click", () => {
          const latest = incidentMarkersRef.current.get(cluster.id)?.cluster ?? cluster;
          setFocusedClusterId(latest.id);
          flyToClusterRef.current(latest);
        });
        marker.on("popupclose", () => {
          if (focusedClusterIdRef.current === cluster.id) {
            setFocusedClusterId(null);
          }
        });
        marker.addTo(group);
        const el = marker.getElement();
        if (el) {
          entry = { marker, el, cluster };
          incidentMarkersRef.current.set(cluster.id, entry);
        }
      } else {
        entry.cluster = cluster;
        entry.marker.setLatLng([cluster.lat!, cluster.lng!]);
        entry.marker.setZIndexOffset(zIndex);
        entry.marker.setPopupContent(
          buildIncidentPopup(cluster, (c) => onSelectRef.current(c), handleRouteNearest)
        );
      }

      if (entry) {
        nextPortals.push({ cluster, el: entry.el, index });
      }
    });

    setMarkerPortals(nextPortals);
  }, [verifiedClusters, newArrivalIds]);

  // Keep selected marker elevated above neighbors without rebuilding popup DOM nodes
  useEffect(() => {
    incidentMarkersRef.current.forEach((entry, id) => {
      const isSelected = focusedClusterId === id;
      const isNew = newArrivalIds.has(id);
      const zIndex = isSelected
        ? 900
        : isNew
          ? 700
          : entry.cluster.urgency === "Critical"
            ? 400
            : 300;
      entry.marker.setZIndexOffset(zIndex);
    });
  }, [focusedClusterId, newArrivalIds]);

  // Emergency Relief Resources overlay layer
  useEffect(() => {
    const group = reliefLayerGroupRef.current;
    if (!group) return;

    group.clearLayers();
    if (!showReliefResources && routeLegs.length === 0) return;

    liveResources.forEach((resource) => {
      const marker = L.marker([resource.lat, resource.lng], {
        icon: createReliefIcon(resource.type, highlightedResourceIds.has(resource.id)),
        title: `${RELIEF_STYLE[resource.type].typeBadge}: ${resource.name}`,
        zIndexOffset: highlightedResourceIds.has(resource.id) ? 260 : 120,
      });
      marker.bindPopup(buildReliefPopup(resource));
      marker.addTo(group);
    });
  }, [showReliefResources, liveResources, highlightedResourceIds, routeLegs.length]);

  // Nearest Relief Proximity Corridors layer (dashed geodesic polylines)
  useEffect(() => {
    const group = routeLayerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();
    if (!routedCluster || routedCluster.lat === null || routedCluster.lng === null) return;

    const boundsPoints: L.LatLngExpression[] = [[routedCluster.lat, routedCluster.lng]];

    routeLegs.forEach((leg) => {
      const color = RELIEF_STYLE[leg.type].color;
      L.polyline(
        [
          [routedCluster.lat!, routedCluster.lng!],
          [leg.resource.lat, leg.resource.lng],
        ],
        {
          color,
          weight: 2.8,
          opacity: 0.9,
          dashArray: "6 6",
        }
      ).addTo(group);
      boundsPoints.push([leg.resource.lat, leg.resource.lng]);
    });

    if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 12 });
    }
  }, [routedCluster, routeLegs]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleRecenter = () => {
    setRoutedClusterId(null);
    setFocusedClusterId(null);
    const map = mapRef.current;
    if (!map) return;
    map.closePopup();
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      map.setView([22.05, 87.92], 9, { animate: false });
    } else {
      map.flyTo([22.05, 87.92], 9, {
        animate: true,
        duration: 0.78,
        easeLinearity: 0.24,
      });
    }
  };

  const handleQuickRouteTopIncident = () => {
    if (routedCluster) {
      setRoutedClusterId(null);
      return;
    }
    const target =
      verifiedClusters.find((c) => c.urgency === "Critical") ?? verifiedClusters[0];
    if (!target) return;
    setShowReliefResources(true);
    setRoutedClusterId(target.id);
    setFocusedClusterId(target.id);
  };

  return (
    <div
      className="crisissense-map relative rounded-2xl overflow-hidden bg-[#172730] border border-slate-200/80 dark:border-slate-800 shadow-xs"
      data-testid="verified-map-card"
      data-focused-marker-id={focusedClusterId ?? ""}
      data-map-zoom={currentZoom}
    >
      <div className="relative">
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />

        {/* Top-left Live Map indicator & Emergency Relief Resources Overlay Toggle */}
        <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 max-w-full">
            <div className="flex items-center gap-2 rounded-xl bg-[#111827]/85 backdrop-blur-md px-3 py-1.5 text-[12px] font-medium text-white border border-white/10 max-w-full">
              <MapPin className="w-3.5 h-3.5 text-[#E54D3D] shrink-0" aria-hidden="true" />
              <span className="truncate">{t.liveMap}</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-emerald-300 tabular-nums whitespace-nowrap">
                {verifiedClusters.length} verified
              </span>
            </div>

            {onSwitchToGoogle && (
              <button
                type="button"
                data-testid="switch-google-map-btn"
                onClick={onSwitchToGoogle}
                className="rounded-xl bg-indigo-600/95 hover:bg-indigo-500 text-white border border-indigo-400/70 px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Google Live
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-w-full">
            <button
              type="button"
              data-testid="toggle-relief-resources"
              aria-pressed={showReliefResources}
              onClick={() => setShowReliefResources((prev) => !prev)}
              className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                showReliefResources
                  ? "bg-emerald-600/95 text-white border-emerald-400/70 hover:bg-emerald-500"
                  : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{compact ? "Relief Layer" : t.reliefResourcesToggle}</span>
              {showReliefResources && (
                <span className="font-mono text-[10.5px] text-emerald-100 tabular-nums">
                  · {liveResources.length}
                </span>
              )}
            </button>

            {verifiedClusters.length > 0 && (
              <button
                type="button"
                data-testid="route-nearest-relief-btn"
                aria-pressed={Boolean(routedCluster)}
                onClick={handleQuickRouteTopIncident}
                className={`pointer-events-auto inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                  routedCluster
                    ? "bg-sky-600/95 text-white border-sky-400/70 hover:bg-sky-500"
                    : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
                }`}
              >
                <Navigation className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{routedCluster ? t.clearRoute : t.routeNearest}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right zoom & recenter controls */}
        <div className="absolute top-3 right-3 z-10 flex flex-col rounded-xl bg-[#111827]/85 backdrop-blur-md border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in map"
            className="p-2 text-slate-200 hover:bg-white/10 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out map"
            className="p-2 text-slate-200 hover:bg-white/10 transition-colors border-t border-white/10"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter map to Purba Medinipur"
            className="p-2 text-slate-200 hover:bg-white/10 transition-colors border-t border-white/10"
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Bottom-left Emergency Relief Resources Legend */}
        {showReliefResources && (
          <div
            data-testid="relief-legend"
            className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-xl bg-[#111827]/88 backdrop-blur-md px-2.5 py-2 border border-emerald-400/25 text-[10.5px] text-slate-200 space-y-1"
          >
            {(
              [
                { type: "hospital", label: t.reliefHospital },
                { type: "shelter", label: t.reliefShelter },
                { type: "supply", label: t.reliefSupply },
              ] as const
            ).map((item) => (
              <div key={item.type} className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: RELIEF_STYLE[item.type].color }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Bottom-right Urgency Legend */}
        <div
          data-testid="urgency-legend"
          className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-xl bg-[#111827]/88 backdrop-blur-md px-2.5 py-2 border border-white/10 text-[10.5px] text-slate-200 space-y-1"
        >
          {(["Critical", "High", "Medium", "Low"] as Urgency[]).map((u) => (
            <div key={u} className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: URGENCY_COLOR[u] }}
                aria-hidden="true"
              />
              <span>{t[u.toLowerCase() as "critical" | "high" | "medium" | "low"]}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Non-Overlapping Nearest Relief Proximity Corridor Readout */}
      {routedCluster && routeLegs.length > 0 && (
        <div
          data-testid="proximity-route-strip"
          className="bg-[#0F172A] px-3.5 py-2.5 border-t border-sky-500/30 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-1.5 text-sky-300 font-semibold min-w-0">
              <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Nearest Operational Relief from {routedCluster.location} (Suggestion Only)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRoutedClusterId(null)}
              aria-label="Clear proximity corridor"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className={compact ? "space-y-1.5" : "grid grid-cols-1 md:grid-cols-3 gap-2"}>
            {routeLegs.map((leg) => {
              const cfg = RELIEF_STYLE[leg.type];
              return compact ? (
                <div
                  key={leg.resource.id}
                  className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: cfg.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold shrink-0" style={{ color: cfg.color }}>
                      {cfg.typeBadge}
                    </span>
                    <span className="text-white font-medium truncate">{leg.resource.name}</span>
                  </div>
                  <span className="font-mono text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                    {leg.distanceKm} km · ~{leg.etaMinutes}m
                  </span>
                </div>
              ) : (
                <div
                  key={leg.resource.id}
                  className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold" style={{ color: cfg.color }}>
                      {cfg.typeBadge}
                    </span>
                    <span className="font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {leg.distanceKm} km · ~{leg.etaMinutes}m
                    </span>
                  </div>
                  <div className="text-white font-medium truncate mt-0.5">{leg.resource.name}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Explicit Verified-Only Map Gate Strip */}
      <div className="relative z-10 bg-[#121720] px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-slate-300 border-t border-white/10">
        <span className="truncate">
          <strong className="text-white font-semibold tabular-nums">{verifiedClusters.length}</strong>{" "}
          {t.verifiedLocationsNotice}
        </span>
        <span className="flex items-center gap-1 text-amber-300 whitespace-nowrap shrink-0 font-mono text-[11px] tabular-nums">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {withheldCount} {t.withheldLabel}
        </span>
      </div>

      {/* Framer Motion portals mounted directly inside live Leaflet marker DOM nodes */}
      {markerPortals.map(({ cluster, el, index }) =>
        createPortal(
          <IncidentMapMarkerPin
            clusterId={cluster.id}
            urgency={cluster.urgency}
            reportCount={cluster.report_count}
            isRouted={cluster.id === routedClusterId}
            isSelected={cluster.id === focusedClusterId}
            isNewArrival={newArrivalIds.has(cluster.id)}
            staggerIndex={index}
          />,
          el,
          cluster.id
        )
      )}
    </div>
  );
}
