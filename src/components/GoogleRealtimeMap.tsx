/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  Activity,
  Compass,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  isMapEligibleIncident,
  type IncidentCluster,
  type LiveReliefResource,
  type MapsGroundingResponse,
  type Urgency,
} from "../types/incident";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import {
  computeNearestReliefRoutes,
  computeOccupancyPct,
  toFallbackLiveResources,
  type ReliefResourceType,
  type ReliefRouteLeg,
} from "../utils/reliefResources";
import { queryGoogleMapsGrounding } from "../lib/api";
import { sanitizeExternalMapsUrl } from "../utils/safeUrl";
import { IncidentMapMarkerPin } from "./IncidentMapMarkerPin";

const PURBA_MEDINIPUR_CENTER = { lat: 22.05, lng: 87.92 };
const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];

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

type GoogleMapTypeOption = "roadmap" | "hybrid" | "terrain";

export interface GoogleRealtimeMapProps {
  apiKey: string;
  clusters: IncidentCluster[];
  resources?: LiveReliefResource[];
  withheldCount: number;
  selectedClusterId?: string | null;
  onSelectCluster: (cluster: IncidentCluster) => void;
  onSwitchToOsm?: () => void;
  uiLang?: UiLanguage;
  t: UiDictionary;
  heightClass?: string;
  compact?: boolean;
}

/**
 * Imperative Google Maps TrafficLayer controller (stored in useRef per GMP React guidelines).
 */
function LiveTrafficController({ enabled }: { enabled: boolean }) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new mapsLib.TrafficLayer();
    }
    trafficLayerRef.current.setMap(enabled ? map : null);
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, mapsLib, enabled]);

  return null;
}

/**
 * Imperative geodesic Polyline corridor overlay (stored in useRef; never mutates React state).
 */
function ReliefCorridorPolylines({
  routedCluster,
  routeLegs,
}: {
  routedCluster: IncidentCluster | null;
  routeLegs: ReliefRouteLeg<LiveReliefResource>[];
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const routeKey = routedCluster
    ? `${routedCluster.id}:${routedCluster.lat},${routedCluster.lng}:${routeLegs
        .map((l) => `${l.resource.id}@${l.resource.lat},${l.resource.lng}`)
        .join(";")}`
    : "";

  // Read the latest route inside the effect while keeping the primitive key as the
  // sole trigger — re-creating overlays on every parent render is expensive.
  const latestRouteRef = useRef({ routedCluster, routeLegs });
  latestRouteRef.current = { routedCluster, routeLegs };

  useEffect(() => {
    polylinesRef.current.forEach((line) => line.setMap(null));
    polylinesRef.current = [];

    const { routedCluster, routeLegs } = latestRouteRef.current;
    if (
      !map ||
      !mapsLib ||
      !routedCluster ||
      routedCluster.lat === null ||
      routedCluster.lng === null
    ) {
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: routedCluster.lat, lng: routedCluster.lng });

    routeLegs.forEach((leg) => {
      const color = RELIEF_STYLE[leg.type].color;
      const line = new mapsLib.Polyline({
        path: [
          { lat: routedCluster.lat!, lng: routedCluster.lng! },
          { lat: leg.resource.lat, lng: leg.resource.lng },
        ],
        geodesic: true,
        strokeColor: color,
        strokeOpacity: 0,
        strokeWeight: 3,
        icons: [
          {
            icon: {
              path: "M 0,-1 0,1",
              strokeOpacity: 0.92,
              strokeColor: color,
              scale: 3,
            },
            offset: "0",
            repeat: "12px",
          },
        ],
        map,
      });
      polylinesRef.current.push(line);
      bounds.extend({ lat: leg.resource.lat, lng: leg.resource.lng });
    });

    if (routeLegs.length > 0) {
      map.fitBounds(bounds, 48);
    }

    return () => {
      polylinesRef.current.forEach((line) => line.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, mapsLib, routeKey]); // primitive routeKey prevents re-creating overlays unnecessarily

  return null;
}

/**
 * Synchronizes smooth camera pan/zoom when an incident is selected and exposes imperative zoom controls.
 */
function CameraSyncController({
  focusedCluster,
  recenterSignal,
  zoomDeltaSignal,
  compact,
}: {
  focusedCluster: IncidentCluster | null;
  recenterSignal: number;
  zoomDeltaSignal: { seq: number; delta: number };
  compact: boolean;
}) {
  const map = useMap();
  const lastFocusedIdRef = useRef<string | null>(null);
  const lastRecenterRef = useRef(recenterSignal);
  const lastZoomSeqRef = useRef(zoomDeltaSignal.seq);

  const focusedId = focusedCluster?.id ?? null;
  const focusedLat = focusedCluster?.lat ?? null;
  const focusedLng = focusedCluster?.lng ?? null;

  useEffect(() => {
    if (!map || focusedId === null || focusedLat === null || focusedLng === null) {
      if (focusedId === null) lastFocusedIdRef.current = null;
      return;
    }
    if (lastFocusedIdRef.current === focusedId) return;
    lastFocusedIdRef.current = focusedId;

    map.panTo({ lat: focusedLat, lng: focusedLng });
    const currentZoom = map.getZoom() ?? 9;
    const targetZoom = compact ? Math.max(currentZoom, 11) : Math.max(currentZoom, 12);
    if (targetZoom !== currentZoom) {
      map.setZoom(targetZoom);
    }
  }, [map, focusedId, focusedLat, focusedLng, compact]);

  useEffect(() => {
    if (!map || recenterSignal === lastRecenterRef.current) return;
    lastRecenterRef.current = recenterSignal;
    map.panTo(PURBA_MEDINIPUR_CENTER);
    map.setZoom(9);
  }, [map, recenterSignal]);

  useEffect(() => {
    if (!map || zoomDeltaSignal.seq === lastZoomSeqRef.current) return;
    lastZoomSeqRef.current = zoomDeltaSignal.seq;
    const currentZoom = map.getZoom() ?? 9;
    const nextZoom = Math.min(18, Math.max(6, currentZoom + zoomDeltaSignal.delta));
    map.setZoom(nextZoom);
  }, [map, zoomDeltaSignal.seq, zoomDeltaSignal.delta]);

  return null;
}

export function GoogleRealtimeMap({
  apiKey,
  clusters,
  resources,
  withheldCount,
  selectedClusterId = null,
  onSelectCluster,
  onSwitchToOsm,
  uiLang = "en",
  t,
  heightClass = "h-[268px]",
  compact = false,
}: GoogleRealtimeMapProps) {
  const [showTraffic, setShowTraffic] = useState(true);
  const [mapTypeId, setMapTypeId] = useState<GoogleMapTypeOption>("roadmap");
  const [showReliefResources, setShowReliefResources] = useState(false);
  const [routedClusterId, setRoutedClusterId] = useState<string | null>(null);
  const [focusedClusterId, setFocusedClusterId] = useState<string | null>(selectedClusterId);
  const [activeReliefInfoId, setActiveReliefInfoId] = useState<string | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomDeltaSignal, setZoomDeltaSignal] = useState({ seq: 0, delta: 0 });
  const [quotaFallbackNotice, setQuotaFallbackNotice] = useState(false);

  // Live Google Maps Grounding (Gemini gemini-4-hydrogen + tools: [{ googleMaps: {} }])
  const [groundingOpen, setGroundingOpen] = useState(!compact);
  const [groundingQuery, setGroundingQuery] = useState("");
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [groundingResult, setGroundingResult] = useState<MapsGroundingResponse | null>(null);

  useEffect(() => {
    const onQuota = () => setQuotaFallbackNotice(true);
    window.addEventListener("gmp-quota-exceeded", onQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuota);
  }, []);

  useEffect(() => {
    if (selectedClusterId) {
      setFocusedClusterId(selectedClusterId);
    }
  }, [selectedClusterId]);

  const liveResources = useMemo(
    () => (resources && resources.length > 0 ? resources : toFallbackLiveResources()),
    [resources],
  );

  // Strictly human-verified locations ONLY (Non-Negotiable PRD zero-hallucination map gate)
  const verifiedClusters = useMemo(
    () => clusters.filter((c) => isMapEligibleIncident(c)),
    [clusters],
  );

  const focusedCluster = useMemo(
    () => verifiedClusters.find((c) => c.id === focusedClusterId) ?? null,
    [verifiedClusters, focusedClusterId],
  );

  const routedCluster = useMemo(
    () => verifiedClusters.find((c) => c.id === routedClusterId) ?? null,
    [verifiedClusters, routedClusterId],
  );

  const activeReliefInfo = useMemo(
    () => liveResources.find((r) => r.id === activeReliefInfoId) ?? null,
    [liveResources, activeReliefInfoId],
  );

  const routeLegs = useMemo(() => {
    if (!routedCluster || routedCluster.lat === null || routedCluster.lng === null) return [];
    return computeNearestReliefRoutes(routedCluster.lat, routedCluster.lng, liveResources);
  }, [routedCluster, liveResources]);

  const highlightedResourceIds = useMemo(
    () => new Set(routeLegs.map((leg) => leg.resource.id)),
    [routeLegs],
  );

  const groundingAnchor = useMemo(() => {
    if (focusedCluster && focusedCluster.lat !== null && focusedCluster.lng !== null) {
      return {
        lat: focusedCluster.lat,
        lng: focusedCluster.lng,
        label: focusedCluster.location ?? "Selected Verified Incident",
      };
    }
    const topCritical =
      verifiedClusters.find((c) => c.urgency === "Critical") ?? verifiedClusters[0];
    if (topCritical && topCritical.lat !== null && topCritical.lng !== null) {
      return {
        lat: topCritical.lat,
        lng: topCritical.lng,
        label: topCritical.location ?? "Purba Medinipur",
      };
    }
    return {
      lat: PURBA_MEDINIPUR_CENTER.lat,
      lng: PURBA_MEDINIPUR_CENTER.lng,
      label: "Purba Medinipur Coast",
    };
  }, [focusedCluster, verifiedClusters]);

  const runMapsGroundingQuery = useCallback(
    async (query: string, focus: "hospitals" | "shelters" | "evacuation_routes" | "custom") => {
      const trimmed = query.trim();
      if (trimmed.length < 3) return;
      setGroundingOpen(true);
      setGroundingLoading(true);
      setGroundingError(null);
      try {
        const res = await queryGoogleMapsGrounding({
          query: trimmed,
          latitude: groundingAnchor.lat,
          longitude: groundingAnchor.lng,
          focus,
          location_label: groundingAnchor.label,
        });
        setGroundingResult(res);
      } catch (err) {
        setGroundingError(
          err instanceof Error ? err.message : "Could not reach Google Maps Grounding.",
        );
      } finally {
        setGroundingLoading(false);
      }
    },
    [groundingAnchor.lat, groundingAnchor.lng, groundingAnchor.label],
  );

  const handleQuickRouteTopIncident = () => {
    if (routedCluster) {
      setRoutedClusterId(null);
      return;
    }
    const target =
      focusedCluster ??
      verifiedClusters.find((c) => c.urgency === "Critical") ??
      verifiedClusters[0];
    if (!target) return;
    setShowReliefResources(true);
    setRoutedClusterId(target.id);
    setFocusedClusterId(target.id);
  };

  return (
    <div
      className="crisissense-map relative rounded-2xl overflow-hidden bg-[#172730] border border-slate-200/80 dark:border-slate-800 shadow-xs"
      data-testid="verified-map-card"
      data-map-engine="google-realtime"
      data-focused-marker-id={focusedClusterId ?? ""}
      data-traffic-enabled={showTraffic ? "true" : "false"}
    >
      {/* Explicit sized container prevents CF2 0x0 Google Map collapse */}
      <div className="relative">
        <div className={`w-full ${heightClass} relative z-0`}>
          <APIProvider apiKey={apiKey} language={uiLang} region="IN">
            <GoogleMap
              defaultCenter={PURBA_MEDINIPUR_CENTER}
              defaultZoom={9}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapTypeId}
              internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
              gestureHandling="greedy"
              disableDefaultUI
              clickableIcons={false}
              onClick={() => {
                setFocusedClusterId(null);
                setActiveReliefInfoId(null);
              }}
              style={{ width: "100%", height: "100%" }}
            >
              <LiveTrafficController enabled={showTraffic} />
              <ReliefCorridorPolylines routedCluster={routedCluster} routeLegs={routeLegs} />
              <CameraSyncController
                focusedCluster={focusedCluster}
                recenterSignal={recenterSignal}
                zoomDeltaSignal={zoomDeltaSignal}
                compact={compact}
              />

              {/* Strictly Verified Incident AdvancedMarkers */}
              {verifiedClusters.map((cluster, index) => {
                const isSelected = focusedClusterId === cluster.id;
                const zIndex = isSelected ? 900 : cluster.urgency === "Critical" ? 400 : 300;
                return (
                  <AdvancedMarker
                    key={cluster.id}
                    position={{ lat: cluster.lat!, lng: cluster.lng! }}
                    zIndex={zIndex}
                    title={
                      cluster.report_count > 1
                        ? `${cluster.urgency}: ${cluster.location} - ${cluster.report_count} reports`
                        : `${cluster.urgency}: ${cluster.location}`
                    }
                    onClick={() => {
                      setActiveReliefInfoId(null);
                      setFocusedClusterId(cluster.id);
                    }}
                  >
                    <div aria-hidden="true">
                      <IncidentMapMarkerPin
                        clusterId={cluster.id}
                        urgency={cluster.urgency}
                        reportCount={cluster.report_count}
                        isRouted={cluster.id === routedClusterId}
                        isSelected={isSelected}
                        isNewArrival={false}
                        staggerIndex={index}
                      />
                    </div>
                  </AdvancedMarker>
                );
              })}

              {/* Incident InfoWindow */}
              {focusedCluster && focusedCluster.lat !== null && focusedCluster.lng !== null && (
                <InfoWindow
                  position={{ lat: focusedCluster.lat, lng: focusedCluster.lng }}
                  pixelOffset={[0, -34]}
                  onCloseClick={() => setFocusedClusterId(null)}
                >
                  <div className="min-w-[220px] max-w-[270px] font-sans text-slate-900 p-0.5">
                    <div className="font-bold text-[12.5px] text-slate-950">
                      {focusedCluster.location}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {focusedCluster.urgency} · Score {focusedCluster.priority_score} ·{" "}
                      {Math.round(focusedCluster.confidence * 100)}%
                    </div>
                    <p className="text-[11.5px] text-slate-700 my-1.5 leading-snug">
                      {focusedCluster.reason}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectCluster(focusedCluster)}
                        className="rounded-md bg-slate-900 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        Inspect →
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowReliefResources(true);
                          setRoutedClusterId(focusedCluster.id);
                        }}
                        className="rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-500 cursor-pointer"
                      >
                        Nearest Relief
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void runMapsGroundingQuery(
                            `Nearest operational emergency hospitals and flood shelters near ${focusedCluster.location}`,
                            "hospitals",
                          )
                        }
                        className="rounded-md bg-sky-600 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-sky-500 cursor-pointer"
                      >
                        Verify on Maps
                      </button>
                    </div>
                  </div>
                </InfoWindow>
              )}

              {/* Live Relief Resources AdvancedMarkers */}
              {(showReliefResources || routeLegs.length > 0) &&
                liveResources.map((resource) => {
                  const cfg = RELIEF_STYLE[resource.type];
                  const isHighlighted = highlightedResourceIds.has(resource.id);
                  return (
                    <AdvancedMarker
                      key={resource.id}
                      position={{ lat: resource.lat, lng: resource.lng }}
                      zIndex={isHighlighted ? 260 : 120}
                      title={`${cfg.typeBadge}: ${resource.name}`}
                      onClick={() => {
                        setFocusedClusterId(null);
                        setActiveReliefInfoId(resource.id);
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="flex items-center justify-center rounded-[7px] text-white shadow-md cursor-pointer"
                        style={{
                          width: isHighlighted ? 28 : 24,
                          height: isHighlighted ? 28 : 24,
                          backgroundColor: cfg.color,
                          border: isHighlighted ? "2.5px solid #FEF08A" : "2px solid #FFFFFF",
                        }}
                      >
                        {resource.type === "hospital" ? (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M7 2.5v9M2.5 7h9"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                            />
                          </svg>
                        ) : resource.type === "shelter" ? (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M2 6.8L7 2.5l5 4.3V11.8H8.6V8.6H5.4v3.2H2V6.8z"
                              fill="currentColor"
                            />
                          </svg>
                        ) : (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M7 2C7 2 3.2 6.4 3.2 8.9a3.8 3.8 0 007.6 0C10.8 6.4 7 2 7 2z"
                              fill="currentColor"
                            />
                          </svg>
                        )}
                      </div>
                    </AdvancedMarker>
                  );
                })}

              {/* Relief Resource InfoWindow */}
              {activeReliefInfo && (
                <InfoWindow
                  position={{ lat: activeReliefInfo.lat, lng: activeReliefInfo.lng }}
                  pixelOffset={[0, -18]}
                  onCloseClick={() => setActiveReliefInfoId(null)}
                >
                  <div className="min-w-[210px] font-sans text-slate-900 p-0.5">
                    <div
                      className="text-[10.5px] font-bold uppercase tracking-wide"
                      style={{ color: RELIEF_STYLE[activeReliefInfo.type].color }}
                    >
                      {RELIEF_STYLE[activeReliefInfo.type].typeBadge} · {activeReliefInfo.status}
                    </div>
                    <div className="font-bold text-[12.5px] text-slate-950 mt-0.5">
                      {activeReliefInfo.name}
                    </div>
                    <div className="text-[11px] font-semibold text-teal-700 mt-1 tabular-nums">
                      {Math.max(
                        0,
                        activeReliefInfo.total_capacity - activeReliefInfo.occupied_count,
                      )}{" "}
                      open / {activeReliefInfo.total_capacity} total (
                      {computeOccupancyPct(
                        activeReliefInfo.occupied_count,
                        activeReliefInfo.total_capacity,
                      )}
                      % occupied)
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">
                      {activeReliefInfo.suppliesSummary}
                    </p>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        </div>

        {/* Top-left Real-Time Google Map status + Traffic + Relief + Engine Switch */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-12 z-10 flex flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 max-w-full">
            <div className="flex items-center gap-1.5 rounded-xl bg-[#111827]/90 backdrop-blur-md px-2.5 py-1 text-[11.5px] font-medium text-white border border-white/10">
              <MapPin className="w-3.5 h-3.5 text-[#E54D3D] shrink-0" aria-hidden="true" />
              <span className="truncate">{t.liveMap}</span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[10.5px] text-emerald-300 tabular-nums whitespace-nowrap">
                {verifiedClusters.length} verified
              </span>
            </div>

            {onSwitchToOsm && (
              <button
                type="button"
                data-testid="switch-osm-map-btn"
                onClick={onSwitchToOsm}
                className="rounded-xl bg-[#111827]/88 hover:bg-[#1E293B] text-slate-200 border border-white/15 px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {compact ? "OSM" : "OSM Offline"}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 max-w-full">
            <button
              type="button"
              data-testid="toggle-live-traffic-btn"
              aria-pressed={showTraffic}
              onClick={() => setShowTraffic((prev) => !prev)}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                showTraffic
                  ? "bg-amber-500/95 text-slate-950 border-amber-300 hover:bg-amber-400"
                  : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
              }`}
            >
              <Activity className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{compact ? "Traffic" : showTraffic ? "Live Traffic ON" : "Live Traffic"}</span>
            </button>

            <button
              type="button"
              data-testid="toggle-relief-resources"
              aria-pressed={showReliefResources}
              onClick={() => setShowReliefResources((prev) => !prev)}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                showReliefResources
                  ? "bg-emerald-600/95 text-white border-emerald-400/70 hover:bg-emerald-500"
                  : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
              }`}
            >
              <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{compact ? "Relief" : t.reliefResourcesToggle}</span>
            </button>

            {verifiedClusters.length > 0 && !compact && (
              <button
                type="button"
                data-testid="route-nearest-relief-btn"
                aria-pressed={Boolean(routedCluster)}
                onClick={handleQuickRouteTopIncident}
                className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                  routedCluster
                    ? "bg-sky-600/95 text-white border-sky-400/70 hover:bg-sky-500"
                    : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
                }`}
              >
                <Navigation className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{routedCluster ? t.clearRoute : t.routeNearest}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="toggle-maps-grounding-btn"
              aria-pressed={groundingOpen}
              onClick={() => setGroundingOpen((v) => !v)}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
                groundingOpen
                  ? "bg-indigo-600/95 text-white border-indigo-400/70 hover:bg-indigo-500"
                  : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{compact ? "Grounding" : "Maps Grounding"}</span>
            </button>
          </div>
        </div>

        {/* Right Zoom, Map Type & Recenter Controls */}
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 items-end">
          <div className="flex flex-col rounded-xl bg-[#111827]/88 backdrop-blur-md border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: 1 }))}
              aria-label="Zoom in map"
              className="p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: -1 }))}
              aria-label="Zoom out map"
              className="p-2 text-slate-200 hover:bg-white/10 transition-colors border-t border-white/10 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setRoutedClusterId(null);
                setFocusedClusterId(null);
                setActiveReliefInfoId(null);
                setRecenterSignal((n) => n + 1);
              }}
              aria-label="Recenter map to Purba Medinipur"
              className="p-2 text-slate-200 hover:bg-white/10 transition-colors border-t border-white/10 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
          </div>

          {!compact && (
            <div
              role="group"
              aria-label="Google Maps layer type"
              className="flex flex-col rounded-xl bg-[#111827]/88 backdrop-blur-md border border-white/10 overflow-hidden text-[10px] font-semibold"
            >
              {(
                [
                  { id: "roadmap", label: "Road" },
                  { id: "hybrid", label: "Sat" },
                  { id: "terrain", label: "Elev" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMapTypeId(m.id)}
                  className={`px-2 py-1.5 transition-colors cursor-pointer ${
                    mapTypeId === m.id
                      ? "bg-white text-slate-950"
                      : "text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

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

        {quotaFallbackNotice && onSwitchToOsm && (
          <div className="absolute bottom-3 left-3 z-20 max-w-xs rounded-xl bg-amber-950/95 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-100 shadow-lg flex items-center gap-2">
            <span>Demo Maps quota reached.</span>
            <button
              type="button"
              onClick={onSwitchToOsm}
              className="underline font-bold text-amber-300 hover:text-white cursor-pointer"
            >
              Use OSM Offline
            </button>
          </div>
        )}
      </div>

      {/* Live Google Maps Grounding Panel (Gemini gemini-4-hydrogen + googleMaps tool) */}
      {groundingOpen && (
        <div
          data-testid="maps-grounding-panel"
          className="bg-[#0D131D] px-3.5 py-3 border-t border-indigo-500/30 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-indigo-300 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Google Maps Grounding · Anchored to {groundingAnchor.label}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGroundingOpen(false)}
              aria-label="Close Google Maps Grounding panel"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: "hospitals",
                  label: "Verify Nearby Hospitals",
                  q: `Find nearest operational hospitals and emergency clinics near ${groundingAnchor.label}`,
                },
                {
                  id: "shelters",
                  label: "Flood Shelters",
                  q: `Find cyclone shelters, high schools, or relief refuges near ${groundingAnchor.label}`,
                },
                {
                  id: "evacuation_routes",
                  label: "Evacuation Roads",
                  q: `Identify major state highways, railway stations, and higher-ground corridors near ${groundingAnchor.label}`,
                },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={groundingLoading}
                data-testid={`grounding-preset-${preset.id}`}
                onClick={() => void runMapsGroundingQuery(preset.q, preset.id)}
                className="rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runMapsGroundingQuery(groundingQuery, "custom");
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={groundingQuery}
              onChange={(e) => setGroundingQuery(e.target.value)}
              placeholder={`Ask Google Maps near ${groundingAnchor.label}...`}
              aria-label="Google Maps Grounding search query"
              className="flex-1 min-w-0 rounded-lg bg-[#161F2E] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
            />
            <button
              type="submit"
              disabled={groundingLoading || groundingQuery.trim().length < 3}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-3 py-1.5 text-[11px] font-semibold cursor-pointer shrink-0"
            >
              {groundingLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Verify</span>
            </button>
          </form>

          {groundingError && (
            <div className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
              {groundingError}
            </div>
          )}

          {groundingResult && (
            <div
              data-testid="maps-grounding-result"
              className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-2"
            >
              <p className="text-[11.5px] text-slate-200 leading-relaxed whitespace-pre-line">
                {groundingResult.answer_text}
              </p>

              {/* Mandatory Google Maps Grounding clickable source links */}
              {groundingResult.places.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Verified Google Maps Sources ({groundingResult.places.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {groundingResult.places.map((place) => {
                      const safeHref = sanitizeExternalMapsUrl(place.uri);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={safeHref}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group rounded-lg bg-[#141D2B] hover:bg-[#1B273A] border border-white/10 px-2.5 py-1.5 flex items-start justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-semibold text-sky-300 group-hover:text-sky-200 truncate">
                              {place.title}
                            </div>
                            {place.review_snippets[0] && (
                              <p className="text-[10.5px] text-slate-400 line-clamp-1 mt-0.5">
                                “{place.review_snippets[0]}”
                              </p>
                            )}
                          </div>
                          <ExternalLink
                            className="w-3 h-3 text-slate-400 group-hover:text-white shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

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
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className={compact ? "space-y-1.5" : "grid grid-cols-1 md:grid-cols-3 gap-2"}>
            {routeLegs.map((leg) => {
              const cfg = RELIEF_STYLE[leg.type];
              return (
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
              );
            })}
          </div>
        </div>
      )}

      {/* Explicit Verified-Only Map Gate Strip */}
      <div className="relative z-10 bg-[#121720] px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-slate-300 border-t border-white/10">
        <span className="truncate">
          <strong className="text-white font-semibold tabular-nums">
            {verifiedClusters.length}
          </strong>{" "}
          {t.verifiedLocationsNotice}
        </span>
        <span className="flex items-center gap-1 text-amber-300 whitespace-nowrap shrink-0 font-mono text-[11px] tabular-nums">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {withheldCount} {t.withheldLabel}
        </span>
      </div>
    </div>
  );
}
