import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info, Radio, X } from "lucide-react";
import type {
  AdvisorySeverity,
  CoastalWeatherSnapshot,
  EvalBenchmarkSummary,
  IncidentCluster,
  LiveReliefResource,
  LiveResourceOperationalStatus,
  PublicAdvisory,
  QueueStats,
  RescueUnit,
  RescueUnitStatus,
  SimulateNightMessage,
  Urgency,
} from "./types/incident";
import {
  approvePlanApi,
  downloadSitRepMarkdown,
  exportIncidentsCsv,
  fetchAdvisories,
  fetchCoastalWeather,
  fetchCommandSitRep,
  fetchHealth,
  fetchIncidents,
  fetchIntakeRate24h,
  fetchLatestEval,
  fetchLiveResources,
  fetchRescueUnits,
  fetchSimulateNightMessages,
  publishAdvisoryApi,
  resetSeedIncidents,
  runEvalBenchmark,
  submitTriageMessages,
  toggleAdvisoryApi,
  updateLiveResourceApi,
  updateRescueUnitApi,
  verifyIncidentApi,
  type HealthResponse,
} from "./lib/api";
import {
  logOperatorActionToCloud,
  signInOperatorWithGoogle,
  signOutOperator,
  subscribeAuthState,
  subscribeOperatorAuditLogs,
  syncAdvisoryToCloud,
  syncAdvisoryToggleToCloud,
  syncResourceToCloud,
  syncUnitToCloud,
  testFirestoreConnection,
  type OperatorAuditCloudEntry,
} from "./lib/firebase";
import type { IntakeRateSummary } from "./utils/intakeRate";
import type { SitRepSummary } from "./utils/sitrep";
import { useThemeAndLocale } from "./hooks/useThemeAndLocale";
import { useRealtimeStream } from "./hooks/useRealtimeStream";
import { Sidebar, type NavSection } from "./components/Sidebar";
import { TopCommandHeader } from "./components/TopCommandHeader";
import { DashboardWorkspace } from "./components/DashboardWorkspace";
import { SimulationView } from "./components/SimulationView";
import { IntakeModal } from "./components/IntakeModal";
import { IncidentQueue, type QueueFilterKey } from "./components/IncidentQueue";
import { TrustAnalyticsView } from "./components/TrustAnalyticsView";
import { IncidentDetailDrawer } from "./components/IncidentDetailDrawer";
import { IntakeWorkbench } from "./components/IntakeWorkbench";
import { SettingsView } from "./components/SettingsView";
import { SitRepModal } from "./components/SitRepModal";
import { CitizenSosPortal } from "./components/CitizenSosPortal";
import { AdvisoriesView } from "./components/AdvisoriesView";
import { ResourcesBoardView } from "./components/ResourcesBoardView";
import { NotificationCenterDrawer } from "./components/NotificationCenterDrawer";
import { CommandChatView } from "./components/CommandChatView";

const VerifiedMap = lazy(() =>
  import("./components/VerifiedMap").then((m) => ({ default: m.VerifiedMap }))
);

const HEADER_AERIAL_BG = "/src/assets/images/coastal_flood_aerial_bg_1796741598551.jpg";

const EMPTY_STATS: QueueStats = {
  total: 0,
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  needs_verification: 0,
  merged_clusters: 0,
  verified_map_pins: 0,
  withheld_from_map: 0,
  rejected: 0,
  fallback_count: 0,
};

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
  const [appMode, setAppMode] = useState<"control" | "sos">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "sos") return "sos";
    }
    return "control";
  });

  const { theme, toggleTheme, uiLang, setUiLang, t } = useThemeAndLocale();

  const [activeSection, setActiveSection] = useState<NavSection>("dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [forceFallback, setForceFallback] = useState(false);
  const [clusters, setClusters] = useState<IncidentCluster[]>([]);
  const [stats, setStats] = useState<QueueStats>(EMPTY_STATS);
  const [evalSummary, setEvalSummary] = useState<EvalBenchmarkSummary | null>(null);
  const [intakeRate, setIntakeRate] = useState<IntakeRateSummary | null>(null);
  const [advisories, setAdvisories] = useState<PublicAdvisory[]>([]);
  const [liveResources, setLiveResources] = useState<LiveReliefResource[]>([]);
  const [rescueUnits, setRescueUnits] = useState<RescueUnit[]>([]);
  const [weather, setWeather] = useState<CoastalWeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuota);
  }, []);

  // Cloud Firestore optional operator auth
  const [operatorUser, setOperatorUser] = useState<{
    uid: string;
    displayName: string | null;
    email: string | null;
  } | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudAuditLogs, setCloudAuditLogs] = useState<OperatorAuditCloudEntry[]>([]);

  // Notifications drawer
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Queue filters & selection
  const [queueFilter, setQueueFilter] = useState<QueueFilterKey>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);

  // Quick intake modal
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);
  const [intakeModalTab, setIntakeModalTab] = useState<"single" | "bulk" | "simulate">("single");
  const [autoVoice, setAutoVoice] = useState(false);

  // Command SitRep modal + aria-live screen-reader status
  const [sitRepOpen, setSitRepOpen] = useState(false);
  const [sitRepLoading, setSitRepLoading] = useState(false);
  const [sitRepData, setSitRepData] = useState<SitRepSummary | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  // Simulate Night state
  const [simMessages, setSimMessages] = useState<SimulateNightMessage[]>([]);
  const [simRunning, setSimRunning] = useState(false);
  const [simIndex, setSimIndex] = useState(0);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const simBusyRef = useRef(false);

  // Live clock
  const [nowText, setNowText] = useState(() => formatClock(new Date()));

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
    const timer = setInterval(() => setNowText(formatClock(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);

  // Optional Firebase Auth + Cloud Firestore startup check
  useEffect(() => {
    let unsubAudit: (() => void) | null = null;
    void testFirestoreConnection().then((ok) => setCloudConnected(ok));

    const unsubAuth = subscribeAuthState((user) => {
      if (unsubAudit) {
        unsubAudit();
        unsubAudit = null;
      }
      if (user) {
        setOperatorUser({
          uid: user.uid,
          displayName: user.displayName,
          email: user.email,
        });
        if (user.emailVerified) {
          unsubAudit = subscribeOperatorAuditLogs(user.uid, (entries) => {
            setCloudAuditLogs(entries);
          });
        }
      } else {
        setOperatorUser(null);
        setCloudAuditLogs([]);
      }
    });

    return () => {
      unsubAuth();
      if (unsubAudit) unsubAudit();
    };
  }, []);

  const refreshIncidents = useCallback(async (includeRejected = true) => {
    const data = await fetchIncidents(includeRejected);
    setClusters(data.clusters);
    setStats(data.counts);
  }, []);

  const refreshWeather = useCallback(async () => {
    setWeatherLoading(true);
    try {
      const snap = await fetchCoastalWeather();
      setWeather(snap);
    } catch {
      // Keep previous snapshot on transient fetch error
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [h, inc, ev, sim, rate, adv, resList, unitsList, wx] = await Promise.all([
          fetchHealth(),
          fetchIncidents(true),
          fetchLatestEval(),
          fetchSimulateNightMessages(),
          fetchIntakeRate24h(),
          fetchAdvisories(false),
          fetchLiveResources(),
          fetchRescueUnits(),
          fetchCoastalWeather(),
        ]);
        if (!active) return;
        setHealth(h);
        setClusters(inc.clusters);
        setStats(inc.counts);
        setEvalSummary(ev);
        setSimMessages(sim);
        setIntakeRate(rate);
        setAdvisories(adv);
        setLiveResources(resList);
        setRescueUnits(unitsList);
        setWeather(wx);
      } catch (err) {
        if (!active) return;
        setErrorBanner(err instanceof Error ? err.message : "Failed to initialize CrisisSense.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Real-time Server-Sent Events stream hook
  const {
    notifications,
    unreadCount,
    soundEnabled,
    sseConnected,
    liveToast,
    toggleSound,
    markAllRead,
    markItemRead,
    dismissToast,
  } = useRealtimeStream({
    onIncidentsChanged: () => void refreshIncidents(true),
    onIntakeRateChanged: () => void fetchIntakeRate24h().then(setIntakeRate).catch(() => {}),
    onAdvisoriesChanged: () => void fetchAdvisories(false).then(setAdvisories).catch(() => {}),
    onResourcesChanged: () => void fetchLiveResources().then(setLiveResources).catch(() => {}),
    onUnitsChanged: () => void fetchRescueUnits().then(setRescueUnits).catch(() => {}),
  });

  const handleTriageSubmit = useCallback(
    async (params: {
      messages: string[];
      source_channel:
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
      image_data_url?: string;
      image_label?: string;
    }) => {
      const res = await submitTriageMessages({
        messages: params.messages,
        source_channel: params.source_channel,
        force_fallback: forceFallback,
        image_data_url: params.image_data_url,
        image_label: params.image_label,
      });
      setStats(res.stats);
      if (res.intake_rate) {
        setIntakeRate(res.intake_rate);
      }
      setLiveAnnouncement(
        `Triaged ${res.processed.length} report(s). Queue now has ${res.stats.critical} critical and ${res.stats.needs_verification} awaiting verification.`
      );
      await refreshIncidents(true);
      return res.processed[0] ?? null;
    },
    [forceFallback, refreshIncidents]
  );

  const handleOpenSitRep = async () => {
    setSitRepOpen(true);
    setSitRepLoading(true);
    try {
      const data = await fetchCommandSitRep();
      setSitRepData(data);
      setLiveAnnouncement("District Command Situation Report generated.");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to generate SitRep.");
      setSitRepOpen(false);
    } finally {
      setSitRepLoading(false);
    }
  };

  // Simulate Night replay timer
  const stepSimulation = useCallback(async () => {
    if (simBusyRef.current) return;
    if (simIndex >= simMessages.length) {
      setSimRunning(false);
      return;
    }
    simBusyRef.current = true;
    try {
      const msg = simMessages[simIndex];
      await handleTriageSubmit({
        messages: [msg.text],
        source_channel: msg.channel,
      });
      setSimIndex((prev) => prev + 1);
    } catch {
      setSimRunning(false);
    } finally {
      simBusyRef.current = false;
    }
  }, [simIndex, simMessages, handleTriageSubmit]);

  useEffect(() => {
    if (!simRunning) return;
    if (simIndex >= simMessages.length) {
      setSimRunning(false);
      return;
    }
    const delayMs = simSpeed === 2 ? 1200 : 2500;
    const timer = setTimeout(() => {
      void stepSimulation();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [simRunning, simIndex, simMessages.length, simSpeed, stepSimulation]);

  const handleVerifyIncident = async (params: {
    id: string;
    action: "confirm" | "edit" | "reject" | "resolve" | "reopen";
    edits?: {
      location?: string | null;
      people_count?: number | null;
      injuries?: string | null;
      urgency?: Urgency;
      location_verified?: boolean;
    };
    note?: string;
  }) => {
    const res = await verifyIncidentApi(params);
    setStats(res.stats);
    setLiveAnnouncement(
      `Incident ${res.cluster.location ?? "unlocated"} marked as ${res.cluster.verification_status}.`
    );
    await refreshIncidents(true);
    void logOperatorActionToCloud({
      actionType: params.action,
      targetId: params.id,
      summary: `${params.action.toUpperCase()} incident ${res.cluster.location ?? "unlocated"} (${res.cluster.urgency})`,
    }).catch(() => {});
  };

  const handleApprovePlan = async (id: string, approved: boolean) => {
    const res = await approvePlanApi({ id, approved });
    setStats(res.stats);
    setLiveAnnouncement(
      `Resource plan ${approved ? "approved" : "revoked"} for ${res.cluster.location ?? "incident"}.`
    );
    await refreshIncidents(true);
    void logOperatorActionToCloud({
      actionType: approved ? "approve_plan" : "revoke_plan",
      targetId: id,
      summary: `${approved ? "Approved" : "Revoked"} suggested resource plan for ${res.cluster.location ?? id}`,
    }).catch(() => {});
  };

  const handlePublishAdvisory = async (params: {
    target_block: string;
    severity: AdvisorySeverity;
    title_en: string;
    title_hi: string;
    title_bn: string;
    body_en: string;
    body_hi: string;
    body_bn: string;
    published_by: string;
  }) => {
    const res = await publishAdvisoryApi(params);
    setAdvisories(res.advisories);
    void syncAdvisoryToCloud(res.advisory).catch(() => {});
    void logOperatorActionToCloud({
      actionType: "publish_advisory",
      targetId: res.advisory.id,
      summary: `Published ${res.advisory.severity} for ${res.advisory.target_block}`,
    }).catch(() => {});
  };

  const handleToggleAdvisory = async (id: string, active: boolean) => {
    const res = await toggleAdvisoryApi(id, active);
    setAdvisories(res.advisories);
    void syncAdvisoryToggleToCloud(id, active).catch(() => {});
  };

  const handleUpdateResource = async (params: {
    id: string;
    occupied_count?: number;
    status?: LiveResourceOperationalStatus;
  }) => {
    const res = await updateLiveResourceApi(params);
    setLiveResources(res.resources);
    void syncResourceToCloud(res.resource).catch(() => {});
    void logOperatorActionToCloud({
      actionType: "update_resource",
      targetId: res.resource.id,
      summary: `${res.resource.name}: ${res.resource.occupied_count}/${res.resource.total_capacity} (${res.resource.status})`,
    }).catch(() => {});
  };

  const handleUpdateUnit = async (params: {
    id: string;
    status: RescueUnitStatus;
    assigned_location?: string | null;
  }) => {
    const res = await updateRescueUnitApi(params);
    setRescueUnits(res.units);
    void syncUnitToCloud(res.unit).catch(() => {});
    void logOperatorActionToCloud({
      actionType: "update_unit",
      targetId: res.unit.id,
      summary: `${res.unit.callsign} set to ${res.unit.status}`,
    }).catch(() => {});
  };

  const handleRunBenchmark = async (
    mode: "gemini" | "fallback",
    split: "dev" | "heldout" | "all" = "heldout"
  ) => {
    const summary = await runEvalBenchmark(mode, split);
    setEvalSummary(summary);
  };

  const handleResetDemo = async () => {
    setSimRunning(false);
    setSimIndex(0);
    const res = await resetSeedIncidents();
    setClusters(res.clusters);
    setStats(res.stats);
    if (res.intake_rate) {
      setIntakeRate(res.intake_rate);
    }
  };

  const handleSignInOperator = async () => {
    try {
      await signInOperatorWithGoogle();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Google Sign-In was cancelled or blocked."
      );
    }
  };

  const handleSignOutOperator = async () => {
    await signOutOperator();
  };

  const activeAdvisoryCount = useMemo(
    () => advisories.filter((a) => a.active).length,
    [advisories]
  );

  const bellBadgeCount = unreadCount + stats.needs_verification;

  const selectedCluster = selectedClusterId
    ? clusters.find((c) => c.id === selectedClusterId) ?? null
    : null;

  const activeUrgencyFilter: Urgency | "All" =
    queueFilter === "Critical" ||
    queueFilter === "High" ||
    queueFilter === "Medium" ||
    queueFilter === "Low"
      ? queueFilter
      : "All";

  const geminiConnected = Boolean(health?.gemini_connected);
  const isGeminiActive = geminiConnected && !forceFallback;
  const operatorDisplayName = operatorUser?.displayName || "Purba Medinipur Control Room";
  const operatorInitials = operatorUser?.displayName
    ? operatorUser.displayName
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "OP";

  if (appMode === "sos") {
    return (
      <CitizenSosPortal
        uiLang={uiLang}
        onUiLangChange={setUiLang}
        advisories={advisories}
        resources={liveResources}
        weather={weather}
        onSubmitSos={async ({ message, image_data_url, image_label }) =>
          handleTriageSubmit({
            messages: [message],
            source_channel: "Citizen SOS",
            image_data_url,
            image_label,
          })
        }
        onSmsDelivered={() => {
          void refreshIncidents(true);
          void fetchIntakeRate24h().then(setIntakeRate).catch(() => {});
        }}
        onReturnToControlRoom={() => {
          setActiveSection("dashboard");
          switchMode("control");
        }}
        t={t}
      />
    );
  }

  return (
    <div className="min-h-screen h-screen flex overflow-hidden bg-[#F4F6F9] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Skip-to-main-content keyboard accessibility link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#121720] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Live region for assistive screen-reader status updates */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Left Dark Charcoal Sidebar */}
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        onOpenCitizenSos={() => switchMode("sos")}
        t={t}
        geminiConnected={geminiConnected}
        forceFallback={forceFallback}
        pendingVerifyCount={stats.needs_verification}
        activeAdvisoryCount={activeAdvisoryCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      {/* Right Main Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="flex-1 overflow-y-auto relative">
          {/* Atmospheric Coastal Delta Aerial Backdrop */}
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
            bellBadgeCount={bellBadgeCount}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            operatorUser={operatorUser}
            operatorInitials={operatorInitials}
            onOpenChat={() => setActiveSection("chat")}
            onOpenSettings={() => setActiveSection("settings")}
            t={t}
          />

          {!loading && !isGeminiActive && (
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

            {loading ? (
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
            ) : activeSection === "dashboard" ? (
              <DashboardWorkspace
                clusters={clusters}
                stats={stats}
                intakeRate={intakeRate}
                liveResources={liveResources}
                weather={weather}
                weatherLoading={weatherLoading}
                onRefreshWeather={() => void refreshWeather()}
                evalSummary={evalSummary}
                activeAdvisoryCount={activeAdvisoryCount}
                queueFilter={queueFilter}
                activeUrgencyFilter={activeUrgencyFilter}
                onQueueFilterChange={setQueueFilter}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                selectedClusterId={selectedClusterId}
                onSelectCluster={(c) => setSelectedClusterId(c.id)}
                onOpenAdvisories={() => setActiveSection("advisories")}
                onOpenAnalytics={() => setActiveSection("analytics")}
                onStartSimulateNight={() => {
                  setActiveSection("simulation");
                  if (!simRunning && simIndex < simMessages.length) {
                    setSimRunning(true);
                  }
                }}
                onOpenSitRep={handleOpenSitRep}
                onOpenNewReport={() => {
                  setAutoVoice(false);
                  setIntakeModalTab("single");
                  setIntakeModalOpen(true);
                }}
                onOpenVoiceIntake={() => {
                  setIntakeModalTab("single");
                  setAutoVoice(true);
                  setIntakeModalOpen(true);
                }}
                onExportCsv={() => exportIncidentsCsv(clusters)}
                uiLang={uiLang}
                t={t}
              />
            ) : activeSection === "map" ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                      Verified-Only Emergency Incident Map
                    </h1>
                    <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
                      Plots strictly verified geographic locations ({stats.verified_map_pins} plotted ·{" "}
                      {stats.withheld_from_map} withheld due to missing or unverified coordinates).
                    </p>
                  </div>
                </div>

                <Suspense
                  fallback={
                    <div className="h-[520px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse border border-slate-200/80 dark:border-slate-800" />
                  }
                >
                  <VerifiedMap
                    clusters={clusters}
                    resources={liveResources}
                    withheldCount={stats.withheld_from_map}
                    selectedClusterId={selectedClusterId}
                    onSelectCluster={(c) => setSelectedClusterId(c.id)}
                    uiLang={uiLang}
                    t={t}
                    heightClass="h-[520px]"
                  />
                </Suspense>

                {stats.withheld_from_map > 0 && (
                  <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5">
                    <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-slate-100 mb-3">
                      Withheld from Map — Missing or Unverified Locations ({stats.withheld_from_map})
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {clusters
                        .filter(
                          (c) =>
                            c.verification_status !== "rejected" &&
                            (!c.location || !c.location_verified || c.lat === null)
                        )
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedClusterId(c.id)}
                            className="text-left rounded-xl bg-amber-50/60 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-500/30 p-3.5 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors"
                          >
                            <div className="flex items-center justify-between text-[12px] font-semibold text-amber-900 dark:text-amber-300">
                              <span>
                                {c.urgency} · {c.location ?? t.unknownLocation}
                              </span>
                              <span>Verify &amp; Locate →</span>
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
            ) : activeSection === "queue" ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                      Ranked Emergency Action Queue
                    </h1>
                    <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
                      Sorted strictly Critical → High → Medium → Low with explainable reasons, PII
                      masking, and human verification controls.
                    </p>
                  </div>
                </div>

                <IntakeWorkbench
                  onSubmitMessages={async (p) => {
                    await handleTriageSubmit(p);
                  }}
                  simMessages={simMessages}
                  simRunning={simRunning}
                  simIndex={simIndex}
                  simSpeed={simSpeed}
                  onSimTogglePlay={() => setSimRunning((r) => !r)}
                  onSimStep={stepSimulation}
                  onSimReset={() => {
                    setSimRunning(false);
                    setSimIndex(0);
                  }}
                  onSimSpeedChange={setSimSpeed}
                  initialTab="single"
                  t={t}
                />

                <IncidentQueue
                  clusters={clusters}
                  stats={stats}
                  filter={queueFilter}
                  onFilterChange={setQueueFilter}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  onSelectCluster={(c) => setSelectedClusterId(c.id)}
                  onOpenNewReport={() => {
                    setAutoVoice(false);
                    setIntakeModalTab("bulk");
                    setIntakeModalOpen(true);
                  }}
                  t={t}
                />
              </div>
            ) : activeSection === "chat" ? (
              <CommandChatView
                stats={stats}
                resources={liveResources}
                geminiConnected={geminiConnected}
              />
            ) : activeSection === "resources" ? (
              <ResourcesBoardView
                resources={liveResources}
                units={rescueUnits}
                onUpdateResource={handleUpdateResource}
                onUpdateUnit={handleUpdateUnit}
              />
            ) : activeSection === "advisories" ? (
              <AdvisoriesView
                advisories={advisories}
                uiLang={uiLang}
                operatorName={operatorDisplayName}
                onPublishAdvisory={handlePublishAdvisory}
                onToggleAdvisory={handleToggleAdvisory}
              />
            ) : activeSection === "analytics" ? (
              <TrustAnalyticsView
                evalSummary={evalSummary}
                geminiConnected={geminiConnected}
                promptRegistry={health?.prompt_registry}
                activeModel={health?.active_model}
                onRunBenchmark={handleRunBenchmark}
                t={t}
              />
            ) : activeSection === "simulation" ? (
              <SimulationView
                clusters={clusters}
                stats={stats}
                queueFilter={queueFilter}
                onQueueFilterChange={setQueueFilter}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectCluster={(c) => setSelectedClusterId(c.id)}
                onOpenNewReport={() => {
                  setAutoVoice(false);
                  setIntakeModalTab("single");
                  setIntakeModalOpen(true);
                }}
                onSubmitMessages={async (p) => {
                  await handleTriageSubmit(p);
                }}
                simMessages={simMessages}
                simRunning={simRunning}
                simIndex={simIndex}
                simSpeed={simSpeed}
                onSimTogglePlay={() => setSimRunning((r) => !r)}
                onSimStep={stepSimulation}
                onSimReset={() => {
                  setSimRunning(false);
                  setSimIndex(0);
                }}
                onSimSpeedChange={setSimSpeed}
                t={t}
              />
            ) : (
              <SettingsView
                uiLang={uiLang}
                onUiLangChange={setUiLang}
                theme={theme}
                onToggleTheme={toggleTheme}
                forceFallback={forceFallback}
                onToggleForceFallback={() => setForceFallback((v) => !v)}
                geminiConnected={geminiConnected}
                activeModel={health?.active_model}
                promptVersion={health?.prompt_version ?? "v2.3.0"}
                onResetDemo={handleResetDemo}
                onExportCsv={() => exportIncidentsCsv(clusters)}
                operatorUser={operatorUser}
                cloudConnected={cloudConnected}
                cloudAuditLogs={cloudAuditLogs}
                onSignInOperator={handleSignInOperator}
                onSignOutOperator={handleSignOutOperator}
              />
            )}
          </main>
        </div>

        {/* Persistent Prototype Safety Disclaimer Footer */}
        <footer
          role="contentinfo"
          className="shrink-0 bg-white dark:bg-[#111827] border-t border-slate-200/90 dark:border-slate-800 px-4 sm:px-7 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-600 dark:text-slate-400"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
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

      {/* Non-Blocking Live Alert Toast (SSE stream) */}
      {liveToast && (
        <div
          data-testid="live-alert-toast"
          role="status"
          className={`fixed bottom-14 right-5 z-40 max-w-sm rounded-2xl border px-4 py-3 shadow-xl backdrop-blur-md flex items-start gap-3 ${
            liveToast.severity === "critical"
              ? "bg-[#181115]/95 border-rose-500/50 text-white"
              : "bg-[#121720]/95 border-slate-700 text-white"
          }`}
        >
          <Radio className="w-4 h-4 text-[#E54D3D] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-bold leading-snug">{liveToast.title}</div>
            <p className="mt-0.5 text-[11.5px] text-slate-300 line-clamp-2">{liveToast.detail}</p>
            {liveToast.targetId && (
              <button
                type="button"
                onClick={() => {
                  setSelectedClusterId(liveToast.targetId!);
                  dismissToast();
                }}
                className="mt-1.5 text-[11.5px] font-semibold text-rose-300 hover:text-white underline underline-offset-2"
              >
                Inspect Incident →
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss live alert"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Notification Center Drawer */}
      <NotificationCenterDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        items={notifications}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        onMarkAllRead={markAllRead}
        onJumpToItem={(item) => {
          markItemRead(item.id);
          if (item.targetId) {
            setSelectedClusterId(item.targetId);
          } else if (item.type === "advisory:published" || item.type === "advisory:updated") {
            setActiveSection("advisories");
          } else if (item.type === "resource:updated" || item.type === "unit:updated") {
            setActiveSection("resources");
          }
        }}
        pendingVerifyCount={stats.needs_verification}
        onJumpToVerificationQueue={() => {
          setActiveSection("queue");
          setQueueFilter("NeedsVerification");
        }}
        sseConnected={sseConnected}
        t={t}
      />

      {/* Quick Intake Modal (with keyboard focus trap) */}
      <IntakeModal
        open={intakeModalOpen}
        initialTab={intakeModalTab}
        autoStartVoice={autoVoice}
        onClose={() => {
          setIntakeModalOpen(false);
          setAutoVoice(false);
        }}
        onSubmitMessages={async (params) => {
          await handleTriageSubmit(params);
        }}
        simMessages={simMessages}
        simRunning={simRunning}
        simIndex={simIndex}
        simSpeed={simSpeed}
        onSimTogglePlay={() => setSimRunning((r) => !r)}
        onSimStep={stepSimulation}
        onSimReset={() => {
          setSimRunning(false);
          setSimIndex(0);
        }}
        onSimSpeedChange={setSimSpeed}
        t={t}
      />

      {/* Command SitRep Brief Modal */}
      {sitRepOpen && (
        <SitRepModal
          sitrep={sitRepData}
          loading={sitRepLoading}
          onClose={() => setSitRepOpen(false)}
          onDownloadMarkdown={downloadSitRepMarkdown}
        />
      )}

      {/* Incident Verification & 5-Agent Trace Drawer */}
      <IncidentDetailDrawer
        cluster={selectedCluster}
        onClose={() => setSelectedClusterId(null)}
        onVerify={handleVerifyIncident}
        onApprovePlan={handleApprovePlan}
        t={t}
      />
    </div>
  );
}
