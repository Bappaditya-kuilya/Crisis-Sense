import { Suspense, lazy } from "react";
import {
  Activity,
  ChevronRight,
  Download,
  FileText,
  Megaphone,
  Mic,
  Radio,
  Zap,
} from "lucide-react";
import type {
  CoastalWeatherSnapshot,
  EvalBenchmarkSummary,
  IncidentCluster,
  LiveReliefResource,
  QueueStats,
  Urgency,
} from "../types/incident";
import type { IntakeRateSummary } from "../utils/intakeRate";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import { KpiStrip } from "./KpiStrip";
import { IncidentQueue, type QueueFilterKey } from "./IncidentQueue";
import { CoastalWeatherWidget } from "./CoastalWeatherWidget";
import { TrustPanelWidget } from "./TrustPanelWidget";

const VerifiedMap = lazy(() => import("./VerifiedMap").then((m) => ({ default: m.VerifiedMap })));
const IntakeRateChart = lazy(() =>
  import("./IntakeRateChart").then((m) => ({ default: m.IntakeRateChart })),
);
const UrgencyVolumeChart = lazy(() =>
  import("./UrgencyVolumeChart").then((m) => ({ default: m.UrgencyVolumeChart })),
);

interface DashboardWorkspaceProps {
  clusters: IncidentCluster[];
  stats: QueueStats;
  intakeRate: IntakeRateSummary | null;
  liveResources: LiveReliefResource[];
  weather: CoastalWeatherSnapshot | null;
  weatherLoading: boolean;
  onRefreshWeather: () => void;
  evalSummary: EvalBenchmarkSummary | null;
  activeAdvisoryCount: number;
  queueFilter: QueueFilterKey;
  activeUrgencyFilter: Urgency | "All";
  onQueueFilterChange: (filter: QueueFilterKey) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedClusterId: string | null;
  onSelectCluster: (cluster: IncidentCluster) => void;
  onOpenAdvisories: () => void;
  onOpenAnalytics: () => void;
  onStartSimulateNight: () => void;
  onOpenSitRep: () => void;
  onOpenNewReport: () => void;
  onOpenVoiceIntake: () => void;
  onExportCsv: () => void;
  uiLang: UiLanguage;
  t: UiDictionary;
}

export function DashboardWorkspace({
  clusters,
  stats,
  intakeRate,
  liveResources,
  weather,
  weatherLoading,
  onRefreshWeather,
  evalSummary,
  activeAdvisoryCount,
  queueFilter,
  activeUrgencyFilter,
  onQueueFilterChange,
  searchQuery,
  onSearchChange,
  selectedClusterId,
  onSelectCluster,
  onOpenAdvisories,
  onOpenAnalytics,
  onStartSimulateNight,
  onOpenSitRep,
  onOpenNewReport,
  onOpenVoiceIntake,
  onExportCsv,
  uiLang,
  t,
}: DashboardWorkspaceProps) {
  return (
    <div className="space-y-5">
      {/* Hero Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div>
          <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-600 dark:text-slate-400">
            <Radio className="w-3.5 h-3.5 text-[#E54D3D]" aria-hidden="true" />
            <span>{t.heroKicker}</span>
          </div>
          <h1 className="mt-1.5 font-display text-[32px] sm:text-[42px] font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08] text-balance">
            {t.heroTitleStart}
            <span className="text-[#E54D3D]">{t.heroTitleAccent}</span>
          </h1>
          <p className="mt-1.5 text-[15px] text-slate-600 dark:text-slate-400 max-w-xl">
            {t.heroSubtitle}
          </p>
        </div>

        {/* Flood Alert Live Advisories Card */}
        <button
          type="button"
          onClick={onOpenAdvisories}
          className="self-start md:self-auto inline-flex items-center gap-3.5 rounded-2xl bg-white/90 dark:bg-[#111827]/95 backdrop-blur-sm border border-slate-200/90 dark:border-slate-800 px-4 py-3 shadow-xs hover:bg-white dark:hover:bg-slate-900 transition-colors text-left"
        >
          <Megaphone className="w-4 h-4 text-[#E54D3D] shrink-0" aria-hidden="true" />
          <div>
            <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
              {t.floodAlertTitle}
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {activeAdvisoryCount > 0
                ? `${activeAdvisoryCount} active public advisory · ${t.floodAlertSub}`
                : t.floodAlertSub}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </button>
      </div>

      {/* Main Asymmetric 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: 4 KPI Cards + 24h Intake Chart + Incident Queue */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
          <KpiStrip
            stats={stats}
            activeUrgency={activeUrgencyFilter}
            onSelectUrgency={(u) => onQueueFilterChange(u === "All" ? "All" : u)}
            t={t}
          />

          <Suspense
            fallback={
              <div className="h-[220px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse border border-slate-200/80 dark:border-slate-800" />
            }
          >
            <IntakeRateChart data={intakeRate} t={t} />
          </Suspense>

          <Suspense
            fallback={
              <div className="h-[220px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse border border-slate-200/80 dark:border-slate-800" />
            }
          >
            <UrgencyVolumeChart
              data={intakeRate}
              activeUrgency={activeUrgencyFilter}
              onSelectUrgency={(u) => onQueueFilterChange(u === "All" ? "All" : u)}
              t={t}
            />
          </Suspense>

          <IncidentQueue
            clusters={clusters}
            stats={stats}
            filter={queueFilter}
            onFilterChange={onQueueFilterChange}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            onSelectCluster={onSelectCluster}
            onOpenNewReport={onOpenNewReport}
            t={t}
            compact
          />
        </div>

        {/* Right Column: Verified Live Map + Coastal Weather + Trust Panel + Quick Actions */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-5 min-w-0">
          <Suspense
            fallback={
              <div className="h-[268px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse border border-slate-200/80 dark:border-slate-800" />
            }
          >
            <VerifiedMap
              clusters={clusters}
              resources={liveResources}
              withheldCount={stats.withheld_from_map}
              selectedClusterId={selectedClusterId}
              onSelectCluster={onSelectCluster}
              uiLang={uiLang}
              t={t}
              heightClass="h-[268px]"
              compact
            />
          </Suspense>

          <CoastalWeatherWidget
            weather={weather}
            loading={weatherLoading}
            onRefresh={onRefreshWeather}
            t={t}
          />

          <TrustPanelWidget evalSummary={evalSummary} onViewDetails={onOpenAnalytics} t={t} />

          {/* Quick Actions Card */}
          <section
            aria-label={t.quickActions}
            className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-xs p-5"
          >
            <div className="flex items-center gap-2 mb-3.5">
              <Zap className="w-4 h-4 text-slate-900 dark:text-slate-100" aria-hidden="true" />
              <h2 className="font-display text-[15.5px] font-bold text-slate-900 dark:text-slate-100">
                {t.quickActions}
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onStartSimulateNight}
                className="col-span-2 flex items-center justify-between gap-3 text-left rounded-xl bg-[#18202C] hover:bg-[#0F172A] dark:bg-slate-800 dark:hover:bg-slate-700 text-white px-4 py-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity className="w-4 h-4 text-[#E54D3D] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold leading-tight">{t.simulateNight}</div>
                    <p className="mt-0.5 text-[11.5px] text-slate-300 leading-snug">
                      {t.simulateNightSub}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenSitRep}
                className="col-span-2 flex items-center justify-between gap-3 text-left rounded-xl bg-rose-50/75 dark:bg-rose-950/35 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200/90 dark:border-rose-500/30 px-4 py-2.5 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-[#E54D3D] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
                      {t.sitRepTitle}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {t.sitRepSub}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenVoiceIntake}
                className="text-left rounded-xl bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 px-3.5 py-3 transition-colors"
              >
                <div className="flex items-center gap-2 text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                  <Mic
                    className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t.voiceInput}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {t.voiceInputSub} →
                </p>
              </button>

              <button
                type="button"
                onClick={onExportCsv}
                className="text-left rounded-xl bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 px-3.5 py-3 transition-colors"
              >
                <div className="flex items-center gap-2 text-[12.5px] font-bold text-slate-900 dark:text-slate-100">
                  <Download
                    className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t.exportLabel}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {t.exportSub} →
                </p>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
