import { useCallback, useRef, useState } from "react";
import { findNearestCoastalLandmark } from "../utils/reliefResources";
import { useLatestRef } from "./useLatestRef";

export interface CapturedGpsCoords {
  lat: number;
  lng: number;
  snappedNote: string;
}

interface UseGeolocationCaptureParams {
  /** Invoked with the nearest coastal landmark name once GPS locks. */
  onLandmarkLocked: (landmarkName: string) => void;
}

/**
 * Device-GPS capture for the citizen SOS form: requests the current position,
 * snaps it to the nearest coastal landmark, and reports status text. A
 * monotonically increasing request id prevents a stale callback from an
 * earlier request overwriting a newer one.
 */
export function useGeolocationCapture({ onLandmarkLocked }: UseGeolocationCaptureParams) {
  const [coords, setCoords] = useState<CapturedGpsCoords | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const onLockRef = useLatestRef(onLandmarkLocked);

  const request = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus("Browser GPS unavailable. Select your nearest coastal landmark below.");
      return;
    }
    const requestId = ++requestIdRef.current;
    setStatus("Locating via device GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (requestIdRef.current !== requestId) return;
        const { latitude, longitude } = pos.coords;
        const snapped = findNearestCoastalLandmark(latitude, longitude);
        onLockRef.current(snapped.landmark.name);
        setCoords({
          lat: latitude,
          lng: longitude,
          snappedNote: `Nearest landmark: ${snapped.landmark.name} (${snapped.distanceKm} km)`,
        });
        setStatus(`GPS locked · Nearest coastal hub: ${snapped.landmark.name}`);
      },
      () => {
        if (requestIdRef.current !== requestId) return;
        setStatus(
          "GPS permission denied or unavailable. Please pick your block/landmark manually.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, [onLockRef]);

  const clearCoords = useCallback(() => setCoords(null), []);

  return { coords, status, request, clearCoords };
}
