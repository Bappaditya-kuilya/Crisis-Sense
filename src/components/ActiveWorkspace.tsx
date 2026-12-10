import React, { Suspense, lazy } from "react";
import {
  isMapEligibleIncident,
  type AdvisorySeverity,
  type CoastalWeatherSnapshot,
  type EvalBenchmarkSummary,
  type IncidentCluster,
  type LiveReliefResource,
  type LiveResourceOperationalStatus,
  type PublicAdvisory,
  type QueueStats,
  type RescueUnit,
  type RescueUnitStatus,
  type SimulateNightMessage,
  type Urgency,
} from "../types/incident";
import type { HealthResponse } from "../lib/api";
import type { OperatorAuditCloudEntry } from "../lib/firebase";
import type { IntakeRateSummary } from "../utils/intakeRate";
import type { UiDictionary, UiLanguage } from "../i18n/translations";
import type { NavSection } from "./Sidebar";
import type { QueueFilterKey } from "./IncidentQueue";
import type { OperatorUserInfo } from "../hooks/useOperatorAuth";
import { DashboardWorkspace } from "./DashboardWorkspace";
import { IncidentQueue } from "./IncidentQueue";

const VerifiedMap = lazy(() =>
  import("./VerifiedMap").then((m) => ({ default: m.VerifiedMap }))
);
const IntakeWorkbench = lazy(() =>
  import("./IntakeWorkbench").then((m) => ({ default: m.IntakeWorkbench }))
);
const CommandChatView = lazy(() =>
  import("./CommandChatView").then((m) => ({ default: m.CommandChatView }))
);
const ResourcesBoardView = lazy(() =>
  import("./ResourcesBoardView").then((m) => ({ default: m.ResourcesBoardView }))
);
const AdvisoriesView = lazy(() =>
  import("./AdvisoriesView").then((m) => ({ default: m.AdvisoriesView }))
);
const TrustAnalyticsView = lazy(() =>
  import("./TrustAnalyticsView").then((m) => ({ default: m.TrustAnalyticsView }))
);
const SimulationView = lazy(() =>
  import("./SimulationView").then((m) => ({ default: m.SimulationView }))
);
const SettingsView = lazy(() =>
  import("./SettingsView").then((m) => ({ default: m.SettingsView }))
);

function SectionSkeleton({ heightClass = "h-[460px]" }: { heightClass?: string }) {
  return (
    <div
      className={`${heightClass} rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse border border-slate-200/80 dark:border-slate-800`}
    />
  );
}

export type TriageSourceChannel =
  | "Web Console"
  | "Bulk Paste"
  | "Voice Dictation"
  | "Field Photo"
  | "Simulate Night"
  | "Citizen SOS"
  | "WhatsApp"
  | "SMS"
  | "Voice Transcript"
  | "Social Feed";

export interface ActiveWorkspaceProps {
  activeSection: NavSection;
  clusters: IncidentCluster[];
  stats: QueueStats;
  intakeRate: IntakeRateSummary | null;
  liveResources: LiveReliefResource[];
  rescueUnits: RescueUnit[];
  advisories: PublicAdvisory[];
  weather: CoastalWeatherSnapshot | null;
  weatherLoading: boolean;
  evalSummary: EvalBenchmarkSummary | null;
  health: HealthResponse | null;
  activeAdvisoryCount: number;
  queueFilter: QueueFilterKey;
  activeUrgencyFilter: Urgency | "All";
  searchQuery: string;
  selectedClusterId: string | null;
  forceFallback: boolean;
  geminiConnected: boolean;
  theme: "light" | "dark";
  uiLang: UiLanguage;
  t: UiDictionary;
  operatorDisplayName: string;
  operatorUser: OperatorUserInfo | null;
  cloudConnected: boolean;
  cloudAuditLogs: OperatorAuditCloudEntry[];
  simMessages: SimulateNightMessage[];
  simRunning: boolean;
  simIndex: number;
  simSpeed: 1 | 2;
  onRefreshWeather: () => void;
  onQueueFilterChange: (filter: QueueFilterKey) => void;
  onSearchChange: (query: string) => void;
  onSelectClusterId: (id: string) => void;
  onNavigate: (section: NavSection) => void;
  onStartSimulateNight: () => void;
  onOpenSitRep: () => void;
  onOpenIntakeModal: (tab: "single" | "bulk" | "simulate", autoVoice?: boolean) => void;
  onExportCsv: () => void;
  onSubmitMessages: (params: {
    messages: string[];
    source_channel: TriageSourceChannel;
    image_data_url?: string;
    image_label?: string;
  }) => Promise<unknown>;
  onSimTogglePlay: () => void;
  onSimStep: () => Promise<void>;
  onSimReset: () => void;
  onSimSpeedChange: (speed: 1 | 2) => void;
  onUpdateResource: (params: {
    id: string;
    occupied_count?: number;
    status?: LiveResourceOperationalStatus;
  }) => Promise<void>;
  onUpdateUnit: (params: {
    id: string;
    status: RescueUnitStatus;
    assigned_location?: string | null;
  }) => Promise<void>;
  onPublishAdvisory: (params: {
    target_block: string;
    severity: AdvisorySeverity;
    title_en: string;
    title_hi: string;
    title_bn: string;
    body_en: string;
    body_hi: string;
    body_bn: string;
    published_by: string;
  }) => Promise<void>;
  onToggleAdvisory: (id: string, active: boolean) => Promise<void>;
  onRunBenchmark: (mode: "gemini" | "fallback", split?: "dev" | "heldout" | "all") => Promise<void>;
  onUiLangChange: (lang: UiLanguage) => void;
  onToggleTheme: () => void;
  onToggleForceFallback: () => void;
  onResetDemo: () => Promise<void>;
  onSignInOperator: () => Promise<void>;
  onSignOutOperator: () => Promise<void>;
}

export function ActiveWorkspace(props: ActiveWorkspaceProps) {
  const {
    activeSection,
    clusters,
    stats,
    intakeRate,
    liveResources,
    rescueUnits,
    advisories,
    weather,
    weatherLoading,
    evalSummary,
    health,
    activeAdvisoryCount,
    queueFilter,
    activeUrgencyFilter,
    searchQuery,
    selectedClusterId,
    forceFallback,
    geminiConnected,
    theme,
    uiLang,
    t,
  } = props;

  if (activeSection === "dashboard") {
    return (
      <DashboardWorkspace
        clusters={clusters}
        stats={stats}
        intakeRate={intakeRate}
        liveResources={liveResources}
        weather={weather}
        weatherLoading={weatherLoading}
        onRefreshWeather={props.onRefreshWeather}
        evalSummary={evalSummary}
        activeAdvisoryCount={activeAdvisoryCount}
        queueFilter={queueFilter}
        activeUrgencyFilter={activeUrgencyFilter}
        onQueueFilterChange={props.onQueueFilterChange}
        searchQuery={searchQuery}
        onSearchChange={props.onSearchChange}
        selectedClusterId={selectedClusterId}
        onSelectCluster={(c) => props.onSelectClusterId(c.id)}
        onOpenAdvisories={() => props.onNavigate("advisories")}
        onOpenAnalytics={() => props.onNavigate("analytics")}
        onStartSimulateNight={props.onStartSimulateNight}
        onOpenSitRep={props.onOpenSitRep}
        onOpenNewReport={() => props.onOpenIntakeModal("single", false)}
        onOpenVoiceIntake={() => props.onOpenIntakeModal("single", true)}
        onExportCsv={props.onExportCsv}
        uiLang={uiLang}
        t={t}
      />
    );
  }

  if (activeSection === "map") {
    const withheldClusters = clusters.filter(
      (c) => c.verification_status !== "rejected" && !isMapEligibleIncident(c)
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Verified-Only Emergency Incident Map
            </h1>
            <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
              Plots strictly human-confirmed geographic locations ({stats.verified_map_pins} plotted
              · {stats.withheld_from_map} withheld pending human verification or coordinates).
            </p>
          </div>
        </div>

        <Suspense fallback={<SectionSkeleton heightClass="h-[520px]" />}>
          <VerifiedMap
            clusters={clusters}
            resources={liveResources}
            withheldCount={stats.withheld_from_map}
            selectedClusterId={selectedClusterId}
            onSelectCluster={(c) => props.onSelectClusterId(c.id)}
            uiLang={uiLang}
            t={t}
            heightClass="h-[520px]"
          />
        </Suspense>

        {withheldClusters.length > 0 && (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-slate-100 mb-3">
              Withheld from Map — Awaiting Human Verification or Coordinates (
              {withheldClusters.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {withheldClusters.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => props.onSelectClusterId(c.id)}
                  className="text-left rounded-xl bg-amber-50/60 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-500/30 p-3.5 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors"
                >
                  <div className="flex items-center justify-between text-[12px] font-semibold text-amber-900 dark:text-amber-300">
                    <span>
                      {c.urgency} · {c.location ?? t.unknownLocation}
                    </span>
                    <span>Verify &amp; Plot →</span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-800 dark:text-slate-200 line-clamp-2">
                    {c.headline}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (activeSection === "queue") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Ranked Emergency Action Queue
            </h1>
            <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
              Sorted strictly Critical → High → Medium → Low with explainable reasons, PII masking,
              and human verification controls.
            </p>
          </div>
        </div>

        <Suspense fallback={<SectionSkeleton heightClass="h-[260px]" />}>
          <IntakeWorkbench
            onSubmitMessages={async (p) => {
              await props.onSubmitMessages(p);
            }}
            simMessages={props.simMessages}
            simRunning={props.simRunning}
            simIndex={props.simIndex}
            simSpeed={props.simSpeed}
            onSimTogglePlay={props.onSimTogglePlay}
            onSimStep={props.onSimStep}
            onSimReset={props.onSimReset}
            onSimSpeedChange={props.onSimSpeedChange}
            initialTab="single"
            t={t}
          />
        </Suspense>

        <IncidentQueue
          clusters={clusters}
          stats={stats}
          filter={queueFilter}
          onFilterChange={props.onQueueFilterChange}
          searchQuery={searchQuery}
          onSearchChange={props.onSearchChange}
          onSelectCluster={(c) => props.onSelectClusterId(c.id)}
          onOpenNewReport={() => props.onOpenIntakeModal("bulk", false)}
          t={t}
        />
      </div>
    );
  }

  if (activeSection === "chat") {
    return (
      <Suspense fallback={<SectionSkeleton />}>
        <CommandChatView
          stats={stats}
          resources={liveResources}
          geminiConnected={geminiConnected}
        />
      </Suspense>
    );
  }

  if (activeSection === "resources") {
    return (
      <Suspense fallback={<SectionSkeleton />}>
        <ResourcesBoardView
          resources={liveResources}
          units={rescueUnits}
          onUpdateResource={props.onUpdateResource}
          onUpdateUnit={props.onUpdateUnit}
        />
      </Suspense>
    );
  }

  if (activeSection === "advisories") {
    return (
      <Suspense fallback={<SectionSkeleton />}>
        <AdvisoriesView
          advisories={advisories}
          uiLang={uiLang}
          operatorName={props.operatorDisplayName}
          onPublishAdvisory={props.onPublishAdvisory}
          onToggleAdvisory={props.onToggleAdvisory}
        />
      </Suspense>
    );
  }

  if (activeSection === "analytics") {
    return (
      <Suspense fallback={<SectionSkeleton />}>
        <TrustAnalyticsView
          evalSummary={evalSummary}
          geminiConnected={geminiConnected}
          promptRegistry={health?.prompt_registry}
          activeModel={health?.active_model}
          onRunBenchmark={props.onRunBenchmark}
          t={t}
        />
      </Suspense>
    );
  }

  if (activeSection === "simulation") {
    return (
      <Suspense fallback={<SectionSkeleton />}>
        <SimulationView
          clusters={clusters}
          stats={stats}
          queueFilter={queueFilter}
          onQueueFilterChange={props.onQueueFilterChange}
          searchQuery={searchQuery}
          onSearchChange={props.onSearchChange}
          onSelectCluster={(c) => props.onSelectClusterId(c.id)}
          onOpenNewReport={() => props.onOpenIntakeModal("single", false)}
          onSubmitMessages={async (p) => {
            await props.onSubmitMessages(p);
          }}
          simMessages={props.simMessages}
          simRunning={props.simRunning}
          simIndex={props.simIndex}
          simSpeed={props.simSpeed}
          onSimTogglePlay={props.onSimTogglePlay}
          onSimStep={props.onSimStep}
          onSimReset={props.onSimReset}
          onSimSpeedChange={props.onSimSpeedChange}
          t={t}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<SectionSkeleton />}>
      <SettingsView
        uiLang={uiLang}
        onUiLangChange={props.onUiLangChange}
        theme={theme}
        onToggleTheme={props.onToggleTheme}
        forceFallback={forceFallback}
        onToggleForceFallback={props.onToggleForceFallback}
        geminiConnected={geminiConnected}
        activeModel={health?.active_model}
        promptVersion={health?.prompt_version ?? "v2.3.0"}
        onResetDemo={props.onResetDemo}
        onExportCsv={props.onExportCsv}
        operatorUser={props.operatorUser}
        cloudConnected={props.cloudConnected}
        cloudAuditLogs={props.cloudAuditLogs}
        onSignInOperator={props.onSignInOperator}
        onSignOutOperator={props.onSignOutOperator}
      />
    </Suspense>
  );
}
