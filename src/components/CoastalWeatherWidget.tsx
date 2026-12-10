import { CloudRain, Gauge, RefreshCw, Thermometer, Wind } from "lucide-react";
import type { CoastalWeatherSnapshot } from "../types/incident";
import type { UiDictionary } from "../i18n/translations";

interface CoastalWeatherWidgetProps {
  weather: CoastalWeatherSnapshot | null;
  loading?: boolean;
  onRefresh?: () => void;
  t: UiDictionary;
}

export function CoastalWeatherWidget({
  weather,
  loading = false,
  onRefresh,
  t,
}: CoastalWeatherWidgetProps) {
  const riskStyle =
    weather?.coastal_flood_risk === "Severe"
      ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-500/30"
      : weather?.coastal_flood_risk === "High"
        ? "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-500/30"
        : weather?.coastal_flood_risk === "Moderate"
          ? "text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-500/30"
          : "text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-500/30";

  return (
    <section
      aria-label={t.coastalWeatherTitle}
      data-testid="coastal-weather-widget"
      className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CloudRain
            className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="font-display text-[14px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
              {t.coastalWeatherTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {weather?.location_name ?? "Purba Medinipur Coast, WB"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {weather && (
            <span
              className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold whitespace-nowrap ${riskStyle}`}
            >
              {weather.coastal_flood_risk} Risk
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh coastal weather"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {!weather ? (
        <div className="grid grid-cols-2 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                <Thermometer className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Temp</span>
              </div>
              <div className="mt-0.5 font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {weather.temperature_c.toFixed(1)}°C
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                <Wind className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Wind / Gust</span>
              </div>
              <div className="mt-0.5 font-mono text-[13.5px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {Math.round(weather.wind_speed_kmh)}/{Math.round(weather.wind_gusts_kmh)}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400 ml-0.5">
                  km/h
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                <CloudRain className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Rain</span>
              </div>
              <div className="mt-0.5 font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {weather.precipitation_mm.toFixed(1)}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400 ml-0.5">
                  mm
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                <Gauge className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Pressure</span>
              </div>
              <div className="mt-0.5 font-mono text-[13.5px] font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {Math.round(weather.pressure_hpa)}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400 ml-0.5">
                  hPa
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-slate-400 pt-0.5">
            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
              {weather.condition_label} · {weather.cyclone_advisory_tier}
            </span>
            <span className="font-mono text-[10.5px] shrink-0">
              {weather.source === "open-meteo-live" ? "Open-Meteo Live" : "Coastal Fallback"}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
