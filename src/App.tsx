/**
 * CrisisSense application shell: mode routing (control room vs citizen SOS),
 * global state wiring via data/auth/simulation hooks, and section composition.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import type { SimulateNightMessage, Urgency } from "./types/incident";
import { downloadSitRepMarkdown, exportIncidentsCsv, fetchCommandSitRep } from "./lib/api";
import type { SitRepSummary } from "./utils/sitrep";
import { useThemeAndLocale } from "./hooks/useThemeAndLocale";
import { useOperatorAuth } from "./hooks/useOperatorAuth";
import { useSimulationReplay } from "./hooks/useSimulationReplay";
import { useControlRoomData } from "./hooks/useControlRoomData";
import { Sidebar, type NavSection } from "./components/Sidebar";
import { TopCommandHeader } from "./components/TopCommandHeader";
import type { QueueFilterKey } from "./components/IncidentQueue";
import { ActiveWorkspace, type TriageSourceChannel } from "./components/ActiveWorkspace";
import { AppOverlays } from "./components/AppOverlays";

const CitizenSosPortal = lazy(() =>
  import("./components/CitizenSosPortal").then((m) => ({ default: m.CitizenSosPortal })),
);

const HEADER_AERIAL_BG = "/src/assets/images/coastal_flood_aerial_bg_1796741598551.jpg";

function formatClock(date: Date): string {
  const day = date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const time = date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return `${day} · ${time}`;
}

export default function App() {
  const [appMode, setAppMode] = useState<"control" | "sos">(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("mode") === "sos"
      ? "sos"
      : "control",
  );

  const { theme, toggleTheme, uiLang, setUiLang, t } = useThemeAndLocale();
  const [activeSection, setActiveSection] = useState<NavSection>("dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [forceFallback, setForceFallback] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [queueFilter, setQueueFilter] = useState<QueueFilterKey>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);
  const [intakeModalTab, setIntakeModalTab] = useState<"single" | "bulk" | "simulate">("single");
  const [autoVoice, setAutoVoice] = useState(false);
  const [sitRepOpen, setSitRepOpen] = useState(false);
  const [sitRepLoading, setSitRepLoading] = useState(false);
  const [sitRepData, setSitRepData] = useState<SitRepSummary | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [nowText, setNowText] = useState(() => formatClock(new Date()));

  const operatorAuth = useOperatorAuth(setErrorBanner);
  const submitTriageRef = useRef<
    (p: { messages: string[]; source_channel: TriageSourceChannel }) => Promise<unknown>
  >(async () => null);

  const simulation = useSimulationReplay({
    onDispatchMessage: useCallback(
      (msg: SimulateNightMessage) =>
        submitTriageRef.current({ messages: [msg.text], source_channel: msg.channel }),
      [],
    ),
  });

  const data = useControlRoomData({
    forceFallback,
    cloudSync: operatorAuth,
    onSimMessagesLoaded: simulation.setSimMessages,
    onAnnounce: setLiveAnnouncement,
    onError: setErrorBanner,
  });
  useEffect(() => {
    submitTriageRef.current = data.submitTriage;
  });

  const switchMode = useCallback((next: "control" | "sos") => {
    setAppMode(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "sos") url.searchParams.set("mode", "sos");
      else url.searchParams.delete("mode");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuota);
    const timer = setInterval(() => setNowText(formatClock(new Date())), 1000);
    return () => {
      window.removeEventListener("gmp-quota-exceeded", onQuota);
      clearInterval(timer);
    };
  }, []);

  const handleOpenSitRep = async () => {
    setSitRepOpen(true);
    setSitRepLoading(true);
    try {
      setSitRepData(await fetchCommandSitRep());
      setLiveAnnouncement("District Command Situation Report generated.");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to generate SitRep.");
      setSitRepOpen(false);
    } finally {
      setSitRepLoading(false);
    }
  };

  const activeAdvisoryCount = useMemo(
    () => data.advisories.filter((a) => a.active).length,
    [data.advisories],
  );
  const selectedCluster = selectedClusterId
    ? (data.clusters.find((c) => c.id === selectedClusterId) ?? null)
    : null;
  const activeUrgencyFilter: Urgency | "All" =
    queueFilter === "Critical" ||
    queueFilter === "High" ||
    queueFilter === "Medium" ||
    queueFilter === "Low"
      ? queueFilter
      : "All";
  const geminiConnected = Boolean(data.health?.gemini_connected);
  const isGeminiActive = geminiConnected && !forceFallback;

  if (appMode === "sos") {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center text-slate-300 text-sm">
            Loading Citizen SOS Portal...
          </div>
        }
      >
        <CitizenSosPortal
          uiLang={uiLang}
          onUiLangChange={setUiLang}
          advisories={data.advisories}
          resources={data.liveResources}
          weather={data.weather}
          onSubmitSos={async ({ message, image_data_url, image_label }) =>
            data.submitTriage({
              messages: [message],
              source_channel: "Citizen SOS",
              image_data_url,
              image_label,
            })
          }
          onSmsDelivered={() => {
            void data.refreshIncidents(true);
            data.refreshIntakeRate();
          }}
          onReturnToControlRoom={() => {
            setActiveSection("dashboard");
            switchMode("control");
          }}
          t={t}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen h-screen flex overflow-hidden bg-[#F4F6F9] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#121720] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        onOpenCitizenSos={() => switchMode("sos")}
        t={t}
        geminiConnected={geminiConnected}
        forceFallback={forceFallback}
        pendingVerifyCount={data.stats.needs_verification}
        activeAdvisoryCount={activeAdvisoryCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="flex-1 overflow-y-auto relative">
          <div className="pointer-events-none absolute top-0 inset-x-0 h-[320px] overflow-hidden select-none">
            <img
              src={HEADER_AERIAL_BG}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-right-top opacity-45 dark:opacity-20"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#F4F6F9] via-[#F4F6F9]/80 to-transparent dark:from-[#0B0F17] dark:via-[#0B0F17]/85 dark:to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#F4F6F9]/45 to-[#F4F6F9] dark:via-[#0B0F17]/55 dark:to-[#0B0F17]" />
          </div>

          {gmpQuotaExceeded && (
            <div
              role="status"
              data-testid="gmp-quota-banner"
              className="sticky top-0 z-50 bg-amber-100 dark:bg-amber-950/95 border-b border-amber-300 dark:border-amber-500/40 px-4 py-2 text-[12px] font-medium text-amber-950 dark:text-amber-100 flex items-center justify-between gap-3"
            >
              <span>
                The Google Maps Platform free demo key reached its temporary usage quota. Switch the
                map to OSM Offline or link your own Google Cloud API key to continue with Google
                Maps.
              </span>
              <button
                type="button"
                onClick={() => setGmpQuotaExceeded(false)}
                className="font-semibold underline underline-offset-2 shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <TopCommandHeader
            nowText={nowText}
            uiLang={uiLang}
            onUiLangChange={setUiLang}
            theme={theme}
            onToggleTheme={toggleTheme}
            isGeminiActive={isGeminiActive}
            bellBadgeCount={data.realtime.unreadCount + data.stats.needs_verification}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            operatorUser={operatorAuth.operatorUser}
            operatorInitials={operatorAuth.operatorInitials}
            onOpenChat={() => setActiveSection("chat")}
            onOpenSettings={() => setActiveSection("settings")}
            t={t}
          />

          {!data.loading && !isGeminiActive && (
            <div
              role="status"
              data-testid="fallback-mode-banner"
              className="relative z-10 mx-4 sm:mx-7 mt-3 max-w-[1460px] xl:mx-auto rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300/90 dark:border-amber-500/40 px-4 py-2.5 text-[12.5px] text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {forceFallback && geminiConnected ? (
                    <>
                      <strong>Gemini AI paused (Operator Fallback Active):</strong> Deterministic
                      offline triage rules are running. Live AI extraction and Command Chat are off.
                    </>
                  ) : (
                    <>
                      <strong>Gemini AI Offline (No API Key Active):</strong> Running deterministic
                      offline triage rules with local gazetteer lookup and zero-hallucination
                      auditing.
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {forceFallback && geminiConnected ? (
                  <button
                    type="button"
                    onClick={() => setForceFallback(false)}
                    className="px-3 py-1 rounded-lg bg-amber-900 dark:bg-amber-200 text-white dark:text-amber-950 text-[12px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Re-enable Gemini AI
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveSection("settings")}
                    className="px-3 py-1 rounded-lg border border-amber-400 dark:border-amber-500/50 text-amber-950 dark:text-amber-100 text-[12px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                  >
                    Pipeline Settings
                  </button>
                )}
              </div>
            </div>
          )}

          <main
            id="main-content"
            tabIndex={-1}
            className="relative z-10 px-4 sm:px-7 pt-3 pb-8 max-w-[1460px] mx-auto focus:outline-none"
          >
            {errorBanner && (
              <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-[13px] text-rose-800 dark:text-rose-200 flex items-center justify-between">
                <span>{errorBanner}</span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-rose-700 dark:text-rose-300 font-semibold"
                >
                  Dismiss
                </button>
              </div>
            )}

            {data.loading ? (
              <div className="space-y-4 py-8">
                <div className="h-12 w-72 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-20 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse"
                    />
                  ))}
                </div>
                <div className="h-80 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />
              </div>
            ) : (
              <ActiveWorkspace
                activeSection={activeSection}
                clusters={data.clusters}
                stats={data.stats}
                intakeRate={data.intakeRate}
                liveResources={data.liveResources}
                rescueUnits={data.rescueUnits}
                advisories={data.advisories}
                weather={data.weather}
                weatherLoading={data.weatherLoading}
                evalSummary={data.evalSummary}
                health={data.health}
                activeAdvisoryCount={activeAdvisoryCount}
                queueFilter={queueFilter}
                activeUrgencyFilter={activeUrgencyFilter}
                searchQuery={searchQuery}
                selectedClusterId={selectedClusterId}
                forceFallback={forceFallback}
                geminiConnected={geminiConnected}
                theme={theme}
                uiLang={uiLang}
                t={t}
                operatorDisplayName={operatorAuth.operatorDisplayName}
                operatorUser={operatorAuth.operatorUser}
                cloudConnected={operatorAuth.cloudConnected}
                cloudAuditLogs={operatorAuth.cloudAuditLogs}
                simMessages={simulation.simMessages}
                simRunning={simulation.simRunning}
                simIndex={simulation.simIndex}
                simSpeed={simulation.simSpeed}
                onRefreshWeather={() => void data.refreshWeather()}
                onQueueFilterChange={setQueueFilter}
                onSearchChange={setSearchQuery}
                onSelectClusterId={setSelectedClusterId}
                onNavigate={setActiveSection}
                onStartSimulateNight={() => {
                  setActiveSection("simulation");
                  simulation.startIfIdle();
                }}
                onOpenSitRep={handleOpenSitRep}
                onOpenIntakeModal={(tab, voice = false) => {
                  setIntakeModalTab(tab);
                  setAutoVoice(voice);
                  setIntakeModalOpen(true);
                }}
                onExportCsv={() => exportIncidentsCsv(data.clusters)}
                onSubmitMessages={data.submitTriage}
                onSimTogglePlay={simulation.togglePlay}
                onSimStep={simulation.stepSimulation}
                onSimReset={simulation.resetSimulation}
                onSimSpeedChange={simulation.setSimSpeed}
                onUpdateResource={data.updateResource}
                onUpdateUnit={data.updateUnit}
                onPublishAdvisory={data.publishAdvisory}
                onToggleAdvisory={data.toggleAdvisory}
                onRunBenchmark={data.runBenchmark}
                onUiLangChange={setUiLang}
                onToggleTheme={toggleTheme}
                onToggleForceFallback={() => setForceFallback((v) => !v)}
                onResetDemo={async () => {
                  simulation.resetSimulation();
                  await data.resetDemo();
                }}
                onSignInOperator={operatorAuth.signInOperator}
                onSignOutOperator={operatorAuth.signOutOperator}
              />
            )}
          </main>
        </div>

        <footer
          role="contentinfo"
          className="shrink-0 bg-white dark:bg-[#111827] border-t border-slate-200/90 dark:border-slate-800 px-4 sm:px-7 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-600 dark:text-slate-400"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Info
              className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <span className="truncate sm:whitespace-normal font-medium text-slate-700 dark:text-slate-300">
              {t.disclaimer}
            </span>
          </div>
          <div className="hidden md:flex items-center gap-2 text-[11.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            <strong className="font-display text-slate-900 dark:text-slate-100">CrisisSense</strong>
            <span aria-hidden="true">·</span>
            <span>{t.builtForTomorrow}</span>
          </div>
        </footer>
      </div>

      <AppOverlays
        liveToast={data.realtime.liveToast}
        onDismissToast={data.realtime.dismissToast}
        notificationsOpen={notificationsOpen}
        onCloseNotifications={() => setNotificationsOpen(false)}
        notifications={data.realtime.notifications}
        soundEnabled={data.realtime.soundEnabled}
        onToggleSound={data.realtime.toggleSound}
        onMarkAllRead={data.realtime.markAllRead}
        onMarkItemRead={data.realtime.markItemRead}
        pendingVerifyCount={data.stats.needs_verification}
        sseConnected={data.realtime.sseConnected}
        intakeModalOpen={intakeModalOpen}
        intakeModalTab={intakeModalTab}
        autoVoice={autoVoice}
        onCloseIntakeModal={() => {
          setIntakeModalOpen(false);
          setAutoVoice(false);
        }}
        onSubmitMessages={data.submitTriage}
        simMessages={simulation.simMessages}
        simRunning={simulation.simRunning}
        simIndex={simulation.simIndex}
        simSpeed={simulation.simSpeed}
        onSimTogglePlay={simulation.togglePlay}
        onSimStep={simulation.stepSimulation}
        onSimReset={simulation.resetSimulation}
        onSimSpeedChange={simulation.setSimSpeed}
        sitRepOpen={sitRepOpen}
        sitRepData={sitRepData}
        sitRepLoading={sitRepLoading}
        onCloseSitRep={() => setSitRepOpen(false)}
        onDownloadSitRep={downloadSitRepMarkdown}
        selectedCluster={selectedCluster}
        onSelectClusterId={setSelectedClusterId}
        onNavigate={setActiveSection}
        onQueueFilterChange={setQueueFilter}
        onVerifyIncident={data.verifyIncident}
        onApprovePlan={data.approvePlan}
        t={t}
      />
    </div>
  );
}
