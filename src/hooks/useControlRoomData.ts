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

  const refreshIncidents = useCallback(async (includeRejected = true) => {
    const data = await fetchIncidents(includeRejected);
    setClusters(data.clusters);
    setStats(data.counts);
  }, []);

  const refreshIntakeRate = useCallback(() => {
    void fetchIntakeRate24h().then(setIntakeRate).catch(() => {});
  }, []);

  const refreshWeather = useCallback(async () => {
    setWeatherLoading(true);
    try {
      setWeather(await fetchCoastalWeather());
    } catch {
      // Keep prior snapshot on transient upstream outage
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
        onSimMessagesLoaded(sim);
        setIntakeRate(rate);
        setAdvisories(adv);
        setLiveResources(resList);
        setRescueUnits(unitsList);
        setWeather(wx);
      } catch (err) {
        if (active) {
          onError(err instanceof Error ? err.message : "Failed to initialize CrisisSense.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [onSimMessagesLoaded, onError]);

  const realtime = useRealtimeStream({
    onIncidentsChanged: () => void refreshIncidents(true),
    onIntakeRateChanged: refreshIntakeRate,
    onAdvisoriesChanged: () => void fetchAdvisories(false).then(setAdvisories).catch(() => {}),
    onResourcesChanged: () => void fetchLiveResources().then(setLiveResources).catch(() => {}),
    onUnitsChanged: () => void fetchRescueUnits().then(setRescueUnits).catch(() => {}),
  });

  const submitTriage = useCallback(
    async (input: {
      messages: string[];
      source_channel: TriageSourceChannel;
      image_data_url?: string;
      image_label?: string;
    }) => {
      const res = await submitTriageMessages({
        messages: input.messages,
        source_channel: input.source_channel,
        force_fallback: forceFallback,
        image_data_url: input.image_data_url,
        image_label: input.image_label,
      });
      setStats(res.stats);
      if (res.intake_rate) setIntakeRate(res.intake_rate);
      onAnnounce(
        `Triaged ${res.processed.length} report(s). Queue now has ${res.stats.critical} critical and ${res.stats.needs_verification} awaiting verification.`
      );
      await refreshIncidents(true);
      return res.processed[0] ?? null;
    },
    [forceFallback, onAnnounce, refreshIncidents]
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
      const res = await verifyIncidentApi(input);
      setStats(res.stats);
      onAnnounce(
        `Incident ${res.cluster.location ?? "unlocated"} marked as ${res.cluster.verification_status}.`
      );
      await refreshIncidents(true);
      cloudSync.logActionToCloud({
        actionType: input.action,
        targetId: input.id,
        summary: `${input.action.toUpperCase()} incident ${res.cluster.location ?? "unlocated"} (${res.cluster.urgency})`,
      });
    },
    [cloudSync, onAnnounce, refreshIncidents]
  );

  const approvePlan = useCallback(
    async (id: string, approved: boolean) => {
      const res = await approvePlanApi({ id, approved });
      setStats(res.stats);
      onAnnounce(
        `Resource plan ${approved ? "approved" : "revoked"} for ${res.cluster.location ?? "incident"}.`
      );
      await refreshIncidents(true);
      cloudSync.logActionToCloud({
        actionType: approved ? "approve_plan" : "revoke_plan",
        targetId: id,
        summary: `${approved ? "Approved" : "Revoked"} suggested resource plan for ${res.cluster.location ?? id}`,
      });
    },
    [cloudSync, onAnnounce, refreshIncidents]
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
      const res = await publishAdvisoryApi(input);
      setAdvisories(res.advisories);
      cloudSync.syncAdvisory(res.advisory);
      cloudSync.logActionToCloud({
        actionType: "publish_advisory",
        targetId: res.advisory.id,
        summary: `Published ${res.advisory.severity} for ${res.advisory.target_block}`,
      });
    },
    [cloudSync]
  );

  const toggleAdvisory = useCallback(
    async (id: string, active: boolean) => {
      const res = await toggleAdvisoryApi(id, active);
      setAdvisories(res.advisories);
      cloudSync.syncAdvisoryToggle(id, active);
    },
    [cloudSync]
  );

  const updateResource = useCallback(
    async (input: {
      id: string;
      occupied_count?: number;
      status?: LiveResourceOperationalStatus;
    }) => {
      const res = await updateLiveResourceApi(input);
      setLiveResources(res.resources);
      cloudSync.syncResource(res.resource);
      cloudSync.logActionToCloud({
        actionType: "update_resource",
        targetId: res.resource.id,
        summary: `${res.resource.name}: ${res.resource.occupied_count}/${res.resource.total_capacity} (${res.resource.status})`,
      });
    },
    [cloudSync]
  );

  const updateUnit = useCallback(
    async (input: {
      id: string;
      status: RescueUnitStatus;
      assigned_location?: string | null;
    }) => {
      const res = await updateRescueUnitApi(input);
      setRescueUnits(res.units);
      cloudSync.syncUnit(res.unit);
      cloudSync.logActionToCloud({
        actionType: "update_unit",
        targetId: res.unit.id,
        summary: `${res.unit.callsign} set to ${res.unit.status}`,
      });
    },
    [cloudSync]
  );

  const runBenchmark = useCallback(
    async (mode: "gemini" | "fallback", split: "dev" | "heldout" | "all" = "heldout") => {
      setEvalSummary(await runEvalBenchmark(mode, split));
    },
    []
  );

  const resetDemo = useCallback(async () => {
    const res = await resetSeedIncidents();
    setClusters(res.clusters);
    setStats(res.stats);
    if (res.intake_rate) setIntakeRate(res.intake_rate);
  }, []);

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
