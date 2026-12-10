import type {
  AdvisorySeverity,
  CoastalWeatherSnapshot,
  EvalBenchmarkSummary,
  IncidentCluster,
  LiveReliefResource,
  LiveResourceOperationalStatus,
  MapsGroundingResponse,
  PublicAdvisory,
  QueueStats,
  RescueUnit,
  RescueUnitStatus,
  SimulateNightMessage,
  SimulatedTwilioSmsResponse,
  Urgency,
} from "../types/incident";
import type { IntakeRateSummary } from "../utils/intakeRate";
import type { SitRepSummary } from "../utils/sitrep";
import { buildSafeCsv } from "../utils/csvExport";

export interface HealthResponse {
  status: string;
  brand: string;
  version: string;
  prompt_version: string;
  prompt_registry?: {
    active_release: string;
    schema_contract: string;
    modules: Array<{
      agent: string;
      active_version: string;
      deprecated_versions?: Array<{
        version: string;
        deprecated_at: string;
        reason: string;
      }>;
      module_path: string;
      purpose: string;
      guardrails?: string[];
      changelog?: Array<{ version: string; summary: string }>;
    }>;
  };
  active_model?: string;
  fast_model?: string;
  gemini_connected: boolean;
  pipeline_mode: "gemini-multi-agent" | "deterministic-fallback";
  circuit_breaker?: {
    state: "closed" | "open" | "half_open";
    consecutive_failures: number;
    cooldown_remaining_ms: number;
    total_trips: number;
  };
  triage_cache?: {
    size: number;
    hits: number;
    misses: number;
    hit_rate_pct: number;
  };
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Failed to fetch health status");
  return res.json();
}

export async function fetchIncidents(includeRejected = false): Promise<{
  clusters: IncidentCluster[];
  counts: QueueStats;
}> {
  const qs = includeRejected ? "?include_rejected=true" : "";
  const res = await fetch(`/api/incidents${qs}`);
  if (!res.ok) throw new Error("Failed to load incidents");
  return res.json();
}

export async function submitTriageMessages(params: {
  messages: string[];
  source_channel?:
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
  force_fallback?: boolean;
  image_data_url?: string;
  image_label?: string;
}): Promise<{
  processed: IncidentCluster[];
  clusters: IncidentCluster[];
  stats: QueueStats;
  intake_rate?: IntakeRateSummary;
}> {
  const res = await fetch("/api/triage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Triage request failed" }));
    throw new Error(err.error || "Triage request failed");
  }
  return res.json();
}

export async function verifyIncidentApi(params: {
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
}): Promise<{ cluster: IncidentCluster; stats: QueueStats }> {
  const res = await fetch(`/api/incidents/${encodeURIComponent(params.id)}/verify`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: params.action,
      edits: params.edits,
      note: params.note,
    }),
  });
  if (!res.ok) throw new Error("Verification update failed");
  return res.json();
}

export async function approvePlanApi(params: {
  id: string;
  approved: boolean;
  operator_note?: string;
}): Promise<{ cluster: IncidentCluster; stats: QueueStats }> {
  const res = await fetch(`/api/incidents/${encodeURIComponent(params.id)}/approve-plan`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      approved: params.approved,
      operator_note: params.operator_note,
    }),
  });
  if (!res.ok) throw new Error("Plan approval failed");
  return res.json();
}

export async function resetSeedIncidents(): Promise<{
  clusters: IncidentCluster[];
  stats: QueueStats;
  intake_rate?: IntakeRateSummary;
}> {
  const res = await fetch("/api/incidents/reset", { method: "POST" });
  if (!res.ok) throw new Error("Failed to reset incidents");
  return res.json();
}

export async function fetchIntakeRate24h(): Promise<IntakeRateSummary> {
  const res = await fetch("/api/metrics/intake-rate");
  if (!res.ok) throw new Error("Failed to fetch 24h intake rate");
  return res.json();
}

export async function fetchCommandSitRep(): Promise<SitRepSummary> {
  const res = await fetch("/api/sitrep");
  if (!res.ok) throw new Error("Failed to generate Situation Report");
  return res.json();
}

export function downloadSitRepMarkdown(sitrep: SitRepSummary): void {
  const blob = new Blob([sitrep.markdown], { type: "text/markdown;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `crisissense-sitrep-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchSimulateNightMessages(): Promise<SimulateNightMessage[]> {
  const res = await fetch("/api/simulate/night");
  if (!res.ok) throw new Error("Failed to fetch simulation messages");
  const data = await res.json();
  return data.messages;
}

export async function fetchLatestEval(): Promise<EvalBenchmarkSummary> {
  const res = await fetch("/api/eval/latest");
  if (!res.ok) throw new Error("Failed to fetch latest benchmark");
  return res.json();
}

export async function runEvalBenchmark(
  mode: "gemini" | "fallback",
  split: "dev" | "heldout" | "all" = "heldout"
): Promise<EvalBenchmarkSummary> {
  const res = await fetch("/api/eval/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, split }),
  });
  if (!res.ok) throw new Error("Failed to run benchmark");
  return res.json();
}

export async function fetchCoastalWeather(): Promise<CoastalWeatherSnapshot> {
  const res = await fetch("/api/weather/coastal");
  if (!res.ok) throw new Error("Failed to fetch coastal weather");
  return res.json();
}

export async function fetchAdvisories(activeOnly = false): Promise<PublicAdvisory[]> {
  const res = await fetch(`/api/advisories${activeOnly ? "?active=true" : ""}`);
  if (!res.ok) throw new Error("Failed to load advisories");
  const data = await res.json();
  return data.advisories;
}

export async function publishAdvisoryApi(params: {
  target_block: string;
  severity: AdvisorySeverity;
  title_en: string;
  title_hi?: string;
  title_bn?: string;
  body_en: string;
  body_hi?: string;
  body_bn?: string;
  published_by?: string;
}): Promise<{ advisory: PublicAdvisory; advisories: PublicAdvisory[] }> {
  const res = await fetch("/api/advisories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Failed to publish advisory" }));
    throw new Error(err.error || "Failed to publish advisory");
  }
  return res.json();
}

export async function toggleAdvisoryApi(
  id: string,
  active: boolean
): Promise<{ advisory: PublicAdvisory; advisories: PublicAdvisory[] }> {
  const res = await fetch(`/api/advisories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
  });
  if (!res.ok) throw new Error("Failed to update advisory");
  return res.json();
}

export async function fetchLiveResources(): Promise<LiveReliefResource[]> {
  const res = await fetch("/api/resources");
  if (!res.ok) throw new Error("Failed to load relief resources");
  const data = await res.json();
  return data.resources;
}

export async function updateLiveResourceApi(params: {
  id: string;
  occupied_count?: number;
  status?: LiveResourceOperationalStatus;
}): Promise<{ resource: LiveReliefResource; resources: LiveReliefResource[] }> {
  const res = await fetch(`/api/resources/${encodeURIComponent(params.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      occupied_count: params.occupied_count,
      status: params.status,
    }),
  });
  if (!res.ok) throw new Error("Failed to update relief resource");
  return res.json();
}

export async function fetchRescueUnits(): Promise<RescueUnit[]> {
  const res = await fetch("/api/units");
  if (!res.ok) throw new Error("Failed to load rescue units");
  const data = await res.json();
  return data.units;
}

export async function updateRescueUnitApi(params: {
  id: string;
  status: RescueUnitStatus;
  assigned_incident_id?: string | null;
  assigned_location?: string | null;
}): Promise<{ unit: RescueUnit; units: RescueUnit[] }> {
  const res = await fetch(`/api/units/${encodeURIComponent(params.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: params.status,
      assigned_incident_id: params.assigned_incident_id,
      assigned_location: params.assigned_location,
    }),
  });
  if (!res.ok) throw new Error("Failed to update rescue unit");
  return res.json();
}

export async function queryGoogleMapsGrounding(params: {
  query: string;
  latitude: number;
  longitude: number;
  focus?: "hospitals" | "shelters" | "evacuation_routes" | "custom";
  location_label?: string;
}): Promise<MapsGroundingResponse> {
  const res = await fetch("/api/maps/grounding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Maps grounding request failed" }));
    throw new Error(err.error || "Maps grounding request failed");
  }
  return res.json();
}

export async function submitSimulatedTwilioSms(params: {
  From: string;
  Body: string;
  MessageSid?: string;
  offline_queued_at?: string;
  force_fallback?: boolean;
}): Promise<SimulatedTwilioSmsResponse> {
  const res = await fetch("/api/webhooks/twilio-sms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Simulated SMS gateway delivery failed" }));
    throw new Error(err.error || "Simulated SMS gateway delivery failed");
  }
  return res.json();
}

export async function streamCommandChatApi(params: {
  message: string;
  history: import("../types/incident").CommandChatTurn[];
  persona: import("../types/incident").CommandChatRole;
  model?: import("../types/incident").CommandChatModel;
  onDelta: (chunkText: string) => void;
  signal?: AbortSignal;
}): Promise<import("../types/incident").CommandChatResponse> {
  const res = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      persona: params.persona,
      model: params.model,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Chat request failed" }));
    throw new Error(err.error || `Chat request failed (${res.status})`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: import("../types/incident").CommandChatResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex = buffer.indexOf("\n\n");
    while (sepIndex !== -1) {
      const rawBlock = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);

      if (rawBlock) {
        let eventName = "message";
        let dataLine = "";
        for (const line of rawBlock.split("\n")) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLine += line.slice(5).trim();
          }
        }
        if (dataLine) {
          const payload = JSON.parse(dataLine);
          if (eventName === "delta" && typeof payload.text === "string") {
            params.onDelta(payload.text);
          } else if (eventName === "done") {
            finalResult = payload as import("../types/incident").CommandChatResponse;
          } else if (eventName === "error") {
            throw new Error(payload.error || "Gemini chat stream failed.");
          }
        }
      }

      sepIndex = buffer.indexOf("\n\n");
    }
  }

  if (!finalResult) {
    throw new Error("Chat stream closed before completing.");
  }
  return finalResult;
}

export function exportIncidentsCsv(clusters: IncidentCluster[]): void {
  const headers = [
    "ID",
    "Urgency",
    "Score",
    "Status",
    "Location",
    "LocationVerified",
    "PeopleCount",
    "Injuries",
    "ReportCount",
    "Confidence",
    "PipelineMode",
    "Reason",
    "MaskedMessage",
  ];

  const rows = clusters.map((c) => [
    c.id,
    c.urgency,
    c.priority_score,
    c.verification_status,
    c.location ?? "UNKNOWN",
    c.location_verified ? "YES" : "NO",
    c.people_count ?? "",
    c.injuries ?? "",
    c.report_count,
    c.confidence,
    c.audit.pipeline_mode,
    c.reason,
    c.source_messages[0]?.masked_text ?? c.headline,
  ]);

  const csv = buildSafeCsv(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `crisissense-triage-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
