/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
} from "@vis.gl/react-google-maps";
import {
  isMapEligibleIncident,
  type IncidentCluster,
  type LiveReliefResource,
  type MapsGroundingResponse,
} from "../types/incident";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import {
  computeNearestReliefRoutes,
  computeOccupancyPct,
  toFallbackLiveResources,
} from "../utils/reliefResources";
import { queryGoogleMapsGrounding } from "../lib/api";
import { IncidentMapMarkerPin } from "./IncidentMapMarkerPin";
import {
  CameraSyncController,
  LiveTrafficController,
  ReliefCorridorPolylines,
} from "./googleMapControllers";
import { GMP_ATTRIBUTION_IDS, PURBA_MEDINIPUR_CENTER, RELIEF_STYLE } from "./mapStyles";
import type { GoogleMapTypeOption } from "./googleMapPanels";
import {
  GoogleMapQuotaNotice,
  GoogleMapSideControls,
  GoogleMapTopControls,
  GoogleMapUrgencyLegend,
  MapsGroundingPanel,
  ProximityRouteStrip,
  VerifiedMapGateStrip,
} from "./googleMapPanels";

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

  // Sync external selection into focus state during render (React-recommended
  // alternative to an effect).
  const [prevSelectedClusterId, setPrevSelectedClusterId] = useState(selectedClusterId);
  if (selectedClusterId !== prevSelectedClusterId) {
    setPrevSelectedClusterId(selectedClusterId);
    if (selectedClusterId) {
      setFocusedClusterId(selectedClusterId);
    }
  }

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

        <GoogleMapTopControls
          verifiedCount={verifiedClusters.length}
          hasVerifiedClusters={verifiedClusters.length > 0}
          compact={compact}
          t={t}
          showTraffic={showTraffic}
          onToggleTraffic={() => setShowTraffic((prev) => !prev)}
          showReliefResources={showReliefResources}
          onToggleReliefResources={() => setShowReliefResources((prev) => !prev)}
          routedActive={Boolean(routedCluster)}
          onQuickRoute={handleQuickRouteTopIncident}
          groundingOpen={groundingOpen}
          onToggleGrounding={() => setGroundingOpen((v) => !v)}
          onSwitchToOsm={onSwitchToOsm}
        />

        <GoogleMapSideControls
          compact={compact}
          mapTypeId={mapTypeId}
          onMapTypeChange={setMapTypeId}
          onZoomIn={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: 1 }))}
          onZoomOut={() => setZoomDeltaSignal((s) => ({ seq: s.seq + 1, delta: -1 }))}
          onRecenter={() => {
            setRoutedClusterId(null);
            setFocusedClusterId(null);
            setActiveReliefInfoId(null);
            setRecenterSignal((n) => n + 1);
          }}
        />

        <GoogleMapUrgencyLegend t={t} />

        {quotaFallbackNotice && <GoogleMapQuotaNotice onSwitchToOsm={onSwitchToOsm} />}
      </div>

      {/* Live Google Maps Grounding Panel (Gemini gemini-4-hydrogen + googleMaps tool) */}
      {groundingOpen && (
        <MapsGroundingPanel
          anchorLabel={groundingAnchor.label}
          query={groundingQuery}
          onQueryChange={setGroundingQuery}
          loading={groundingLoading}
          error={groundingError}
          result={groundingResult}
          onRunQuery={runMapsGroundingQuery}
          onClose={() => setGroundingOpen(false)}
        />
      )}

      {/* Non-Overlapping Nearest Relief Proximity Corridor Readout */}
      {routedCluster && routeLegs.length > 0 && (
        <ProximityRouteStrip
          clusterLocation={routedCluster.location}
          legs={routeLegs}
          compact={compact}
          onClear={() => setRoutedClusterId(null)}
        />
      )}

      <VerifiedMapGateStrip
        verifiedCount={verifiedClusters.length}
        withheldCount={withheldCount}
        t={t}
      />
    </div>
  );
}
