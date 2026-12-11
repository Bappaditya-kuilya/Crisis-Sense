import { useState } from "react";
import { GoogleRealtimeMap } from "./GoogleRealtimeMap";
import { OsmLeafletVerifiedMap, type VerifiedMapProps } from "./verifiedMapLeaflet";

const GOOGLE_MAPS_API_KEY = (
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ""
).trim();

/**
 * Verified-incident map shell: picks the Google Maps engine when a valid API
 * key is configured (with an in-UI switch to the offline OSM/Leaflet engine),
 * otherwise renders the Leaflet implementation directly.
 */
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
