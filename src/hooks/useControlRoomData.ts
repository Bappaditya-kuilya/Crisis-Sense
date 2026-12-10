import { useCallback, useEffect, useState } from "react";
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
} from "../types/incident";
import {
  approvePlanApi,
  fetchAdvisories,
  fetchCoastalWeather,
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
} from "../lib/api";
import type { IntakeRateSummary } from "../utils/intakeRate";
import type { TriageSourceChannel } from "../components/ActiveWorkspace";
import type { OperatorCloudActionType } from "./useOperatorAuth";
import { useRealtimeStream } from "./useRealtimeStream";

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

interface CloudSyncCallbacks {
  logActionToCloud: (entry: {
    actionType: OperatorCloudActionType;
    targetId: string;
    summary: string;
  }) => void;
  syncAdvisory: (advisory: PublicAdvisory) => void;
  syncAdvisoryToggle: (id: string, active: boolean) => void;
  syncResource: (resource: LiveReliefResource) => void;
  syncUnit: (unit: RescueUnit) => void;
}

export function useControlRoomData(params: {
  forceFallback: boolean;
  cloudSync: CloudSyncCallbacks;
  onSimMessagesLoaded: (messages: SimulateNightMessage[]) => void;
  onAnnounce: (text: string) => void;
  onError: (message: string) => void;
}) {
  const { forceFallback, cloudSync, onSimMessagesLoaded, onAnnounce, onError } = params;

  const [health, setHealth] = useState<HealthResponse | null>(null);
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

  // Report failures through the same banner for every read/mutation instead of
  // silently swallowing them or surfacing unhandled rejections in click handlers.
  const runAction = useCallback(
    async <T>(label: string, action: () => Promise<T>): Promise<T | null> => {
      try {
        return await action();
      } catch (err) {
        onError(err instanceof Error ? err.message : `Failed to ${label}.`);
        return null;
      }
    },
    [onError],
  );

  const refreshIncidents = useCallback(
    async (includeRejected = true) => {
      const data = await runAction("refresh incidents", () => fetchIncidents(includeRejected));
      if (!data) return;
      setClusters(data.clusters);
      setStats(data.counts);
    },
    [runAction],
  );

  const refreshIntakeRate = useCallback(() => {
    void runAction("refresh intake rate", () => fetchIntakeRate24h()).then((rate) => {
      if (rate) setIntakeRate(rate);
    });
  }, [runAction]);

  const refreshWeather = useCallback(async () => {
    setWeatherLoading(true);
    // Keep the prior snapshot on a transient upstream outage.
    const snapshot = await runAction("refresh coastal weather", () => fetchCoastalWeather());
    if (snapshot) setWeather(snapshot);
    setWeatherLoading(false);
  }, [runAction]);

  useEffect(() => {
    let active = true;
    (async () => {
      // These feeds are independent: one flaky upstream must not blank the whole
      // command center. Load each slice separately and degrade gracefully.
      const [h, inc, ev, sim, rate, adv, resList, unitsList, wx] = await Promise.allSettled([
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

      if (h.status === "fulfilled") setHealth(h.value);
      if (inc.status === "fulfilled") {
        setClusters(inc.value.clusters);
        setStats(inc.value.counts);
      }
      if (ev.status === "fulfilled") setEvalSummary(ev.value);
      if (sim.status === "fulfilled") onSimMessagesLoaded(sim.value);
      if (rate.status === "fulfilled") setIntakeRate(rate.value);
      if (adv.status === "fulfilled") setAdvisories(adv.value);
      if (resList.status === "fulfilled") setLiveResources(resList.value);
      if (unitsList.status === "fulfilled") setRescueUnits(unitsList.value);
      if (wx.status === "fulfilled") setWeather(wx.value);

      const labels = [
        ["health", h],
        ["incidents", inc],
        ["benchmark", ev],
        ["simulation scripts", sim],
        ["intake rate", rate],
        ["advisories", adv],
        ["relief resources", resList],
        ["rescue units", unitsList],
        ["coastal weather", wx],
      ] as const;
      const failed = labels
        .filter(([, result]) => result.status === "rejected")
        .map(([label]) => label);
      if (failed.length > 0) {
        onError(`Could not load ${failed.join(", ")}. Showing available data only.`);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [onSimMessagesLoaded, onError]);

  const realtime = useRealtimeStream({
    onIncidentsChanged: () => void refreshIncidents(true),
    onIntakeRateChanged: refreshIntakeRate,
    onAdvisoriesChanged: () => {
      void runAction("refresh advisories", () => fetchAdvisories(false)).then((list) => {
        if (list) setAdvisories(list);
      });
    },
    onResourcesChanged: () => {
      void runAction("refresh relief resources", () => fetchLiveResources()).then((list) => {
        if (list) setLiveResources(list);
      });
    },
    onUnitsChanged: () => {
      void runAction("refresh rescue units", () => fetchRescueUnits()).then((list) => {
        if (list) setRescueUnits(list);
      });
    },
  });

  const submitTriage = useCallback(
    async (input: {
      messages: string[];
      source_channel: TriageSourceChannel;
      image_data_url?: string;
      image_label?: string;
    }) => {
      const res = await runAction("submit triage", () =>
        submitTriageMessages({
          messages: input.messages,
          source_channel: input.source_channel,
          force_fallback: forceFallback,
          image_data_url: input.image_data_url,
          image_label: input.image_label,
        }),
      );
      if (!res) return null;
      setStats(res.stats);
      if (res.intake_rate) setIntakeRate(res.intake_rate);
      onAnnounce(
        `Triaged ${res.processed.length} report(s). Queue now has ${res.stats.critical} critical and ${res.stats.needs_verification} awaiting verification.`,
      );
      await refreshIncidents(true);
      return res.processed[0] ?? null;
    },
    [forceFallback, onAnnounce, refreshIncidents, runAction],
  );

  const verifyIncident = useCallback(
    async (input: {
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
      const res = await runAction("verify incident", () => verifyIncidentApi(input));
      if (!res) return;
      setStats(res.stats);
      onAnnounce(
        `Incident ${res.cluster.location ?? "unlocated"} marked as ${res.cluster.verification_status}.`,
      );
      await refreshIncidents(true);
      cloudSync.logActionToCloud({
        actionType: input.action,
        targetId: input.id,
        summary: `${input.action.toUpperCase()} incident ${res.cluster.location ?? "unlocated"} (${res.cluster.urgency})`,
      });
    },
    [cloudSync, onAnnounce, refreshIncidents, runAction],
  );

  const approvePlan = useCallback(
    async (id: string, approved: boolean) => {
      const res = await runAction("update resource plan", () => approvePlanApi({ id, approved }));
      if (!res) return;
      setStats(res.stats);
      onAnnounce(
        `Resource plan ${approved ? "approved" : "revoked"} for ${res.cluster.location ?? "incident"}.`,
      );
      await refreshIncidents(true);
      cloudSync.logActionToCloud({
        actionType: approved ? "approve_plan" : "revoke_plan",
        targetId: id,
        summary: `${approved ? "Approved" : "Revoked"} suggested resource plan for ${res.cluster.location ?? id}`,
      });
    },
    [cloudSync, onAnnounce, refreshIncidents, runAction],
  );

  const publishAdvisory = useCallback(
    async (input: {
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
      const res = await runAction("publish advisory", () => publishAdvisoryApi(input));
      if (!res) return;
      setAdvisories(res.advisories);
      cloudSync.syncAdvisory(res.advisory);
      cloudSync.logActionToCloud({
        actionType: "publish_advisory",
        targetId: res.advisory.id,
        summary: `Published ${res.advisory.severity} for ${res.advisory.target_block}`,
      });
    },
    [cloudSync, runAction],
  );

  const toggleAdvisory = useCallback(
    async (id: string, active: boolean) => {
      const res = await runAction("update advisory", () => toggleAdvisoryApi(id, active));
      if (!res) return;
      setAdvisories(res.advisories);
      cloudSync.syncAdvisoryToggle(id, active);
    },
    [cloudSync, runAction],
  );

  const updateResource = useCallback(
    async (input: {
      id: string;
      occupied_count?: number;
      status?: LiveResourceOperationalStatus;
    }) => {
      const res = await runAction("update relief resource", () => updateLiveResourceApi(input));
      if (!res) return;
      setLiveResources(res.resources);
      cloudSync.syncResource(res.resource);
      cloudSync.logActionToCloud({
        actionType: "update_resource",
        targetId: res.resource.id,
        summary: `${res.resource.name}: ${res.resource.occupied_count}/${res.resource.total_capacity} (${res.resource.status})`,
      });
    },
    [cloudSync, runAction],
  );

  const updateUnit = useCallback(
    async (input: { id: string; status: RescueUnitStatus; assigned_location?: string | null }) => {
      const res = await runAction("update rescue unit", () => updateRescueUnitApi(input));
      if (!res) return;
      setRescueUnits(res.units);
      cloudSync.syncUnit(res.unit);
      cloudSync.logActionToCloud({
        actionType: "update_unit",
        targetId: res.unit.id,
        summary: `${res.unit.callsign} set to ${res.unit.status}`,
      });
    },
    [cloudSync, runAction],
  );

  const runBenchmark = useCallback(
    async (mode: "gemini" | "fallback", split: "dev" | "heldout" | "all" = "heldout") => {
      const summary = await runAction("run benchmark", () => runEvalBenchmark(mode, split));
      if (summary) setEvalSummary(summary);
    },
    [runAction],
  );

  const resetDemo = useCallback(async () => {
    const res = await runAction("reset demo data", () => resetSeedIncidents());
    if (!res) return;
    setClusters(res.clusters);
    setStats(res.stats);
    if (res.intake_rate) setIntakeRate(res.intake_rate);
  }, [runAction]);

  return {
    health,
    clusters,
    stats,
    evalSummary,
    intakeRate,
    advisories,
    liveResources,
    rescueUnits,
    weather,
    weatherLoading,
    loading,
    realtime,
    refreshIncidents,
    refreshIntakeRate,
    refreshWeather,
    submitTriage,
    verifyIncident,
    approvePlan,
    publishAdvisory,
    toggleAdvisory,
    updateResource,
    updateUnit,
    runBenchmark,
    resetDemo,
  };
}
