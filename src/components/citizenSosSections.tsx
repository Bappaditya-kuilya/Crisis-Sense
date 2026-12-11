import { Building2, ExternalLink, Loader2, Megaphone, Navigation, Sparkles } from "lucide-react";
import type { LiveReliefResource, MapsGroundingResponse, PublicAdvisory } from "../types/incident";
import { computeOccupancyPct, type ReliefRouteLeg } from "../utils/reliefResources";
import { sanitizeExternalMapsUrl } from "../utils/safeUrl";
import type { UiLanguage } from "../i18n/translations";

interface SosAdvisoriesSectionProps {
  advisories: PublicAdvisory[];
  uiLang: UiLanguage;
}

/** Active evacuation/flood advisories shown at the top of the citizen SOS portal. */
export function SosAdvisoriesSection({ advisories, uiLang }: SosAdvisoriesSectionProps) {
  if (advisories.length === 0) return null;
  const displayedAdvisories = advisories.slice(0, 3);
  return (
    <section
      aria-label="Active Public Advisories"
      data-testid="citizen-active-advisories"
      className="rounded-2xl bg-rose-50/85 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-500/30 p-4 space-y-2.5"
    >
      <div className="flex items-center gap-2 font-display text-[14.5px] font-bold text-rose-900 dark:text-rose-200">
        <Megaphone className="w-4 h-4 text-[#E54D3D]" aria-hidden="true" />
        <span>Active Evacuation &amp; Flood Advisories ({advisories.length})</span>
      </div>
      <div className="space-y-2">
        {displayedAdvisories.map((adv) => {
          const title =
            uiLang === "hi"
              ? adv.title_hi || adv.title_en
              : uiLang === "bn"
                ? adv.title_bn || adv.title_en
                : adv.title_en;
          const body =
            uiLang === "hi"
              ? adv.body_hi || adv.body_en
              : uiLang === "bn"
                ? adv.body_bn || adv.body_en
                : adv.body_en;
          return (
            <div
              key={adv.id}
              className="rounded-xl bg-white/90 dark:bg-[#111827]/90 border border-rose-200/70 dark:border-rose-500/20 px-3.5 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold text-rose-700 dark:text-rose-300 uppercase">
                  {adv.severity} · {adv.target_block}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {adv.published_by}
                </span>
              </div>
              <div className="mt-1 font-semibold text-[13.5px] text-slate-900 dark:text-slate-100">
                {title}
              </div>
              <p className="mt-0.5 text-[12.5px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {body}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface SosReliefFinderSectionProps {
  selectedLandmark: string;
  nearestLegs: ReliefRouteLeg<LiveReliefResource>[];
  rankedSheltersAndHospitals: Array<{ resource: LiveReliefResource; distanceKm: number }>;
  mapsLoading: boolean;
  mapsError: string | null;
  mapsResult: MapsGroundingResponse | null;
  onVerifyPlaces: (query: string, focus: "hospitals" | "shelters") => void;
}

/** Nearest open relief centers + live Google Maps place verification for the SOS portal. */
export function SosReliefFinderSection(props: SosReliefFinderSectionProps) {
  const {
    selectedLandmark,
    nearestLegs,
    rankedSheltersAndHospitals,
    mapsLoading,
    mapsError,
    mapsResult,
    onVerifyPlaces,
  } = props;
  return (
    <section
      aria-label="Nearest Open Shelters and Hospitals"
      data-testid="citizen-nearest-relief"
      className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation
            className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-slate-100">
            Nearest Open Relief Centers
          </h2>
        </div>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
          Near {selectedLandmark}
        </span>
      </div>

      {/* Top 3 Quick Corridor Cards */}
      <div className="grid grid-cols-1 gap-2">
        {nearestLegs.map((leg) => {
          const available = Math.max(0, leg.resource.total_capacity - leg.resource.occupied_count);
          const pct = computeOccupancyPct(leg.resource.occupied_count, leg.resource.total_capacity);
          return (
            <div
              key={leg.resource.id}
              className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Nearest {leg.type}
                </span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  {leg.distanceKm} km · ~{leg.etaMinutes} min
                </span>
              </div>
              <div className="font-semibold text-[13.5px] text-slate-900 dark:text-slate-100">
                {leg.resource.name}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-slate-400">
                <span>{leg.resource.suppliesSummary}</span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                  {available} open / {leg.resource.total_capacity}
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {pct}% occupied · {leg.resource.status}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Additional Nearby Centers */}
      {rankedSheltersAndHospitals.length > 3 && (
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Building2 className="w-3 h-3" aria-hidden="true" />
            <span>Other Nearby Relief Stations</span>
          </div>
          {rankedSheltersAndHospitals.slice(3, 6).map(({ resource, distanceKm }) => (
            <div
              key={resource.id}
              className="flex items-center justify-between gap-2 text-[12px] py-1"
            >
              <span className="text-slate-800 dark:text-slate-200 truncate">{resource.name}</span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                {distanceKm} km · {resource.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Live Google Maps Grounding Verification (Gemini gemini-4-hydrogen + googleMaps) */}
      <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[12px] font-bold text-indigo-700 dark:text-indigo-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Verify Live Open Places on Google Maps</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                focus: "hospitals",
                label: "Hospitals Nearby",
                q: `Find open hospitals and emergency medical clinics near ${selectedLandmark}`,
              },
              {
                focus: "shelters",
                label: "Safe Shelters",
                q: `Find flood shelters and safe community halls near ${selectedLandmark}`,
              },
            ] as const
          ).map((btn) => (
            <button
              key={btn.focus}
              type="button"
              disabled={mapsLoading}
              onClick={() => void onVerifyPlaces(btn.q, btn.focus)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/80 dark:border-indigo-500/30 px-2.5 py-1.5 text-[11.5px] font-semibold text-indigo-800 dark:text-indigo-200 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {mapsLoading && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
              <span>{btn.label}</span>
            </button>
          ))}
        </div>

        {mapsError && <p className="text-[11.5px] text-rose-700 dark:text-rose-300">{mapsError}</p>}

        {mapsResult && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
            <p className="text-[12px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {mapsResult.answer_text}
            </p>
            {mapsResult.places.length > 0 && (
              <div className="space-y-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                {mapsResult.places.map((place) => {
                  const safeHref = sanitizeExternalMapsUrl(place.uri);
                  if (!safeHref) return null;
                  return (
                    <a
                      key={safeHref}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5 text-[12px] font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-400 transition-colors"
                    >
                      <span className="truncate">{place.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
