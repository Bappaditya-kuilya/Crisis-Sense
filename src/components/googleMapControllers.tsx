/// <reference types="google.maps" />
import { useEffect, useRef } from "react";
import { useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import type { IncidentCluster, LiveReliefResource } from "../types/incident";
import type { ReliefResourceType, ReliefRouteLeg } from "../utils/reliefResources";
import { useLatestRef } from "../hooks/useLatestRef";

/**
 * Imperative Google Maps controllers (traffic layer, relief corridors, camera sync)
 * plus the shared map constants. Split out of GoogleRealtimeMap so the main
 * component stays focused on layout and state.
 */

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

/**
 * Imperative Google Maps TrafficLayer controller (stored in useRef per GMP React guidelines).
 */
export function LiveTrafficController({ enabled }: { enabled: boolean }) {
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
export function ReliefCorridorPolylines({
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
  const latestRouteRef = useLatestRef({ routedCluster, routeLegs });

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
  }, [map, mapsLib, routeKey, latestRouteRef]); // primitive routeKey prevents re-creating overlays unnecessarily

  return null;
}

/**
 * Synchronizes smooth camera pan/zoom when an incident is selected and exposes imperative zoom controls.
 */
export function CameraSyncController({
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
