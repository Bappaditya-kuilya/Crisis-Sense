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
import type { LiveReliefResource, MapsGroundingResponse, Urgency } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";
import type { ReliefRouteLeg } from "../utils/reliefResources";
import { sanitizeExternalMapsUrl } from "../utils/safeUrl";
import { RELIEF_STYLE, URGENCY_COLOR } from "./mapStyles";

export type GoogleMapTypeOption = "roadmap" | "hybrid" | "terrain";

type GroundingFocus = "hospitals" | "shelters" | "evacuation_routes" | "custom";

interface GoogleMapTopControlsProps {
  verifiedCount: number;
  hasVerifiedClusters: boolean;
  compact: boolean;
  t: UiDictionary;
  showTraffic: boolean;
  onToggleTraffic: () => void;
  showReliefResources: boolean;
  onToggleReliefResources: () => void;
  routedActive: boolean;
  onQuickRoute: () => void;
  groundingOpen: boolean;
  onToggleGrounding: () => void;
  onSwitchToOsm?: () => void;
}

/** Top-left overlay: live status chip plus traffic / relief / routing / grounding toggles. */
export function GoogleMapTopControls(props: GoogleMapTopControlsProps) {
  const {
    verifiedCount,
    hasVerifiedClusters,
    compact,
    t,
    showTraffic,
    onToggleTraffic,
    showReliefResources,
    onToggleReliefResources,
    routedActive,
    onQuickRoute,
    groundingOpen,
    onToggleGrounding,
    onSwitchToOsm,
  } = props;
  return (
    <div className="pointer-events-none absolute top-2.5 left-2.5 right-12 z-10 flex flex-col items-start gap-1.5">
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 max-w-full">
        <div className="flex items-center gap-1.5 rounded-xl bg-[#111827]/90 backdrop-blur-md px-2.5 py-1 text-[11.5px] font-medium text-white border border-white/10">
          <MapPin className="w-3.5 h-3.5 text-[#E54D3D] shrink-0" aria-hidden="true" />
          <span className="truncate">{t.liveMap}</span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[10.5px] text-emerald-300 tabular-nums whitespace-nowrap">
            {verifiedCount} verified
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
          onClick={onToggleTraffic}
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
          onClick={onToggleReliefResources}
          className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
            showReliefResources
              ? "bg-emerald-600/95 text-white border-emerald-400/70 hover:bg-emerald-500"
              : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
          }`}
        >
          <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{compact ? "Relief" : t.reliefResourcesToggle}</span>
        </button>

        {hasVerifiedClusters && !compact && (
          <button
            type="button"
            data-testid="route-nearest-relief-btn"
            aria-pressed={routedActive}
            onClick={onQuickRoute}
            className={`pointer-events-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold backdrop-blur-md border transition-colors shadow-xs cursor-pointer whitespace-nowrap ${
              routedActive
                ? "bg-sky-600/95 text-white border-sky-400/70 hover:bg-sky-500"
                : "bg-[#111827]/88 text-slate-100 border-white/15 hover:bg-[#1E293B]"
            }`}
          >
            <Navigation className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{routedActive ? t.clearRoute : t.routeNearest}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="toggle-maps-grounding-btn"
          aria-pressed={groundingOpen}
          onClick={onToggleGrounding}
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
  );
}

interface GoogleMapSideControlsProps {
  compact: boolean;
  mapTypeId: GoogleMapTypeOption;
  onMapTypeChange: (id: GoogleMapTypeOption) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
}

/** Right-edge overlay: zoom +/- , recenter, and base-layer type switcher. */
export function GoogleMapSideControls(props: GoogleMapSideControlsProps) {
  const { compact, mapTypeId, onMapTypeChange, onZoomIn, onZoomOut, onRecenter } = props;
  return (
    <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 items-end">
      <div className="flex flex-col rounded-xl bg-[#111827]/88 backdrop-blur-md border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom in map"
          className="p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom out map"
          className="p-2 text-slate-200 hover:bg-white/10 transition-colors border-t border-white/10 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRecenter}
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
              onClick={() => onMapTypeChange(m.id)}
              className={`px-2 py-1.5 transition-colors cursor-pointer ${
                mapTypeId === m.id ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Bottom-right urgency color legend. */
export function GoogleMapUrgencyLegend({ t }: { t: UiDictionary }) {
  return (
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
  );
}

/** Amber quota-exceeded notice offering the offline OSM fallback. */
export function GoogleMapQuotaNotice({ onSwitchToOsm }: { onSwitchToOsm?: () => void }) {
  if (!onSwitchToOsm) return null;
  return (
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
  );
}

interface MapsGroundingPanelProps {
  anchorLabel: string;
  query: string;
  onQueryChange: (value: string) => void;
  loading: boolean;
  error: string | null;
  result: MapsGroundingResponse | null;
  onRunQuery: (query: string, focus: GroundingFocus) => void;
  onClose: () => void;
}

/** Live Google Maps Grounding panel (Gemini + googleMaps tool) anchored to the focused incident. */
export function MapsGroundingPanel(props: MapsGroundingPanelProps) {
  const { anchorLabel, query, onQueryChange, loading, error, result, onRunQuery, onClose } = props;
  return (
    <div
      data-testid="maps-grounding-panel"
      className="bg-[#0D131D] px-3.5 py-3 border-t border-indigo-500/30 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-indigo-300 min-w-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Google Maps Grounding · Anchored to {anchorLabel}</span>
        </div>
        <button
          type="button"
          onClick={() => onClose()}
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
              q: `Find nearest operational hospitals and emergency clinics near ${anchorLabel}`,
            },
            {
              id: "shelters",
              label: "Flood Shelters",
              q: `Find cyclone shelters, high schools, or relief refuges near ${anchorLabel}`,
            },
            {
              id: "evacuation_routes",
              label: "Evacuation Roads",
              q: `Identify major state highways, railway stations, and higher-ground corridors near ${anchorLabel}`,
            },
          ] as const
        ).map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={loading}
            data-testid={`grounding-preset-${preset.id}`}
            onClick={() => void onRunQuery(preset.q, preset.id)}
            className="rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onRunQuery(query, "custom");
        }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={`Ask Google Maps near ${anchorLabel}...`}
          aria-label="Google Maps Grounding search query"
          className="flex-1 min-w-0 rounded-lg bg-[#161F2E] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
        <button
          type="submit"
          disabled={loading || query.trim().length < 3}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-3 py-1.5 text-[11px] font-semibold cursor-pointer shrink-0"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>Verify</span>
        </button>
      </form>

      {error && (
        <div className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          {error}
        </div>
      )}

      {result && (
        <div
          data-testid="maps-grounding-result"
          className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-2"
        >
          <p className="text-[11.5px] text-slate-200 leading-relaxed whitespace-pre-line">
            {result.answer_text}
          </p>

          {/* Mandatory Google Maps Grounding clickable source links */}
          {result.places.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Verified Google Maps Sources ({result.places.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {result.places.map((place) => {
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
  );
}

interface ProximityRouteStripProps {
  clusterLocation: string | null;
  legs: ReliefRouteLeg<LiveReliefResource>[];
  compact: boolean;
  onClear: () => void;
}

/** Nearest-relief corridor readout for the routed incident (suggestion only). */
export function ProximityRouteStrip({
  clusterLocation,
  legs,
  compact,
  onClear,
}: ProximityRouteStripProps) {
  return (
    <div
      data-testid="proximity-route-strip"
      className="bg-[#0F172A] px-3.5 py-2.5 border-t border-sky-500/30 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <div className="flex items-center gap-1.5 text-sky-300 font-semibold min-w-0">
          <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Nearest Operational Relief from {clusterLocation} (Suggestion Only)
          </span>
        </div>
        <button
          type="button"
          onClick={() => onClear()}
          aria-label="Clear proximity corridor"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className={compact ? "space-y-1.5" : "grid grid-cols-1 md:grid-cols-3 gap-2"}>
        {legs.map((leg) => {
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
  );
}

interface VerifiedMapGateStripProps {
  verifiedCount: number;
  withheldCount: number;
  t: UiDictionary;
}

/** Footer strip restating the verified-only map gate and withheld count. */
export function VerifiedMapGateStrip({
  verifiedCount,
  withheldCount,
  t,
}: VerifiedMapGateStripProps) {
  return (
    <div className="relative z-10 bg-[#121720] px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-slate-300 border-t border-white/10">
      <span className="truncate">
        <strong className="text-white font-semibold tabular-nums">{verifiedCount}</strong>{" "}
        {t.verifiedLocationsNotice}
      </span>
      <span className="flex items-center gap-1 text-amber-300 whitespace-nowrap shrink-0 font-mono text-[11px] tabular-nums">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {withheldCount} {t.withheldLabel}
      </span>
    </div>
  );
}
