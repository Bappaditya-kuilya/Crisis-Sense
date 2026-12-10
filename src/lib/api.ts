import { z } from "zod";
import { CommandChatModelSchema, CommandChatRoleSchema } from "../types/incident";
import type {
  AdvisorySeverity,
  CoastalWeatherSnapshot,
  CommandChatModel,
  CommandChatResponse,
  CommandChatRole,
  CommandChatTurn,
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

const JSON_HEADERS: Record<string, string> = { "Content-Type": "application/json" };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Shared status/error handling for every JSON API call. */
async function assertResponseOk(res: Response, fallbackMessage: string): Promise<void> {
  if (res.ok) return;
  const body: unknown = await res.json().catch(() => null);
  const message =
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string" &&
    body.error.trim()
      ? body.error
      : fallbackMessage;
  throw new ApiError(message, res.status);
}

interface RequestOptions {
  init?: RequestInit;
  fallbackMessage?: string;
  /** Optional runtime shape check for untrusted server payloads. */
  schema?: z.ZodType;
}

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { init, fallbackMessage = "Request failed", schema } = options;
  const res = await fetch(url, init);
  await assertResponseOk(res, fallbackMessage);
  const json: unknown = await res.json();
  return (schema ? schema.parse(json) : json) as T;
}

// Lightweight envelope checks: verify the fields the UI depends on, allow extras.
const HealthShape = z.object({ status: z.string(), gemini_connected: z.boolean() }).passthrough();
const IncidentsShape = z
  .object({
    clusters: z.array(z.object({ id: z.string(), urgency: z.string() }).passthrough()),
    counts: z.object({ total: z.number() }).passthrough(),
  })
  .passthrough();
const VerifiedIncidentShape = z
  .object({
    cluster: z.object({ id: z.string() }).passthrough(),
    stats: z.object({ total: z.number() }).passthrough(),
  })
  .passthrough();
const AdvisoryListShape = z.object({
  advisories: z.array(z.object({ id: z.string() }).passthrough()),
});
const AdvisoryWriteShape = z
  .object({
    advisory: z.object({ id: z.string() }).passthrough(),
    advisories: z.array(z.object({ id: z.string() }).passthrough()),
  })
  .passthrough();
const ResourceListShape = z.object({
  resources: z.array(z.object({ id: z.string() }).passthrough()),
});
const ResourceWriteShape = z
  .object({
    resource: z.object({ id: z.string() }).passthrough(),
    resources: z.array(z.object({ id: z.string() }).passthrough()),
  })
  .passthrough();
const UnitListShape = z.object({
  units: z.array(z.object({ id: z.string() }).passthrough()),
});
const UnitWriteShape = z
  .object({
    unit: z.object({ id: z.string() }).passthrough(),
    units: z.array(z.object({ id: z.string() }).passthrough()),
  })
  .passthrough();
const SimMessagesShape = z.object({
  messages: z.array(z.object({ text: z.string() }).passthrough()),
});
const StreamEventShape = z
  .object({
    text: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();
const StreamDoneShape = z.object({
  reply: z.string(),
  model: CommandChatModelSchema,
  persona: CommandChatRoleSchema,
  pii_masked_count: z.number(),
  context_summary: z.object({
    active_incidents: z.number(),
    critical_count: z.number(),
    needs_verification: z.number(),
    open_shelters: z.number(),
  }),
  responded_at: z.string(),
});

export async function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/api/health", {
    fallbackMessage: "Failed to fetch health status",
    schema: HealthShape,
  });
}

export async function fetchIncidents(includeRejected = false): Promise<{
  clusters: IncidentCluster[];
  counts: QueueStats;
}> {
  const qs = includeRejected ? "?include_rejected=true" : "";
  return request(`/api/incidents${qs}`, {
    fallbackMessage: "Failed to load incidents",
    schema: IncidentsShape,
  });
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
  return request("/api/triage", {
    init: {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(params),
    },
    fallbackMessage: "Triage request failed",
  });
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
  return request(`/api/incidents/${encodeURIComponent(params.id)}/verify`, {
    init: {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ action: params.action, edits: params.edits, note: params.note }),
    },
    fallbackMessage: "Verification update failed",
    schema: VerifiedIncidentShape,
  });
}

export async function approvePlanApi(params: {
  id: string;
  approved: boolean;
  operator_note?: string;
}): Promise<{ cluster: IncidentCluster; stats: QueueStats }> {
  return request(`/api/incidents/${encodeURIComponent(params.id)}/approve-plan`, {
    init: {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ approved: params.approved, operator_note: params.operator_note }),
    },
    fallbackMessage: "Plan approval failed",
    schema: VerifiedIncidentShape,
  });
}

export async function resetSeedIncidents(): Promise<{
  clusters: IncidentCluster[];
  stats: QueueStats;
  intake_rate?: IntakeRateSummary;
}> {
  return request("/api/incidents/reset", {
    init: { method: "POST" },
    fallbackMessage: "Failed to reset incidents",
    schema: IncidentsShape,
  });
}

export async function fetchIntakeRate24h(): Promise<IntakeRateSummary> {
  return request("/api/metrics/intake-rate", {
    fallbackMessage: "Failed to fetch 24h intake rate",
  });
}

export async function fetchCommandSitRep(): Promise<SitRepSummary> {
  return request("/api/sitrep", {
    fallbackMessage: "Failed to generate Situation Report",
  });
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
  const data = await request<{ messages: SimulateNightMessage[] }>("/api/simulate/night", {
    fallbackMessage: "Failed to fetch simulation messages",
    schema: SimMessagesShape,
  });
  return data.messages;
}

export async function fetchLatestEval(): Promise<EvalBenchmarkSummary> {
  return request("/api/eval/latest", {
    fallbackMessage: "Failed to fetch latest benchmark",
  });
}

export async function runEvalBenchmark(
  mode: "gemini" | "fallback",
  split: "dev" | "heldout" | "all" = "heldout",
): Promise<EvalBenchmarkSummary> {
  return request("/api/eval/run", {
    init: { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ mode, split }) },
    fallbackMessage: "Failed to run benchmark",
  });
}

export async function fetchCoastalWeather(): Promise<CoastalWeatherSnapshot> {
  return request("/api/weather/coastal", {
    fallbackMessage: "Failed to fetch coastal weather",
  });
}

export async function fetchAdvisories(activeOnly = false): Promise<PublicAdvisory[]> {
  const data = await request<{ advisories: PublicAdvisory[] }>(
    `/api/advisories${activeOnly ? "?active=true" : ""}`,
    { fallbackMessage: "Failed to load advisories", schema: AdvisoryListShape },
  );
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
  return request("/api/advisories", {
    init: { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(params) },
    fallbackMessage: "Failed to publish advisory",
    schema: AdvisoryWriteShape,
  });
}

export async function toggleAdvisoryApi(
  id: string,
  active: boolean,
): Promise<{ advisory: PublicAdvisory; advisories: PublicAdvisory[] }> {
  return request(`/api/advisories/${encodeURIComponent(id)}`, {
    init: { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ active }) },
    fallbackMessage: "Failed to update advisory",
    schema: AdvisoryWriteShape,
  });
}

export async function fetchLiveResources(): Promise<LiveReliefResource[]> {
  const data = await request<{ resources: LiveReliefResource[] }>("/api/resources", {
    fallbackMessage: "Failed to load relief resources",
    schema: ResourceListShape,
  });
  return data.resources;
}

export async function updateLiveResourceApi(params: {
  id: string;
  occupied_count?: number;
  status?: LiveResourceOperationalStatus;
}): Promise<{ resource: LiveReliefResource; resources: LiveReliefResource[] }> {
  return request(`/api/resources/${encodeURIComponent(params.id)}`, {
    init: {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ occupied_count: params.occupied_count, status: params.status }),
    },
    fallbackMessage: "Failed to update relief resource",
    schema: ResourceWriteShape,
  });
}

export async function fetchRescueUnits(): Promise<RescueUnit[]> {
  const data = await request<{ units: RescueUnit[] }>("/api/units", {
    fallbackMessage: "Failed to load rescue units",
    schema: UnitListShape,
  });
  return data.units;
}

export async function updateRescueUnitApi(params: {
  id: string;
  status: RescueUnitStatus;
  assigned_incident_id?: string | null;
  assigned_location?: string | null;
}): Promise<{ unit: RescueUnit; units: RescueUnit[] }> {
  return request(`/api/units/${encodeURIComponent(params.id)}`, {
    init: {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        status: params.status,
        assigned_incident_id: params.assigned_incident_id,
        assigned_location: params.assigned_location,
      }),
    },
    fallbackMessage: "Failed to update rescue unit",
    schema: UnitWriteShape,
  });
}

export async function queryGoogleMapsGrounding(params: {
  query: string;
  latitude: number;
  longitude: number;
  focus?: "hospitals" | "shelters" | "evacuation_routes" | "custom";
  location_label?: string;
}): Promise<MapsGroundingResponse> {
  return request("/api/maps/grounding", {
    init: { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(params) },
    fallbackMessage: "Maps grounding request failed",
  });
}

export async function submitSimulatedTwilioSms(params: {
  From: string;
  Body: string;
  MessageSid?: string;
  offline_queued_at?: string;
  force_fallback?: boolean;
}): Promise<SimulatedTwilioSmsResponse> {
  return request("/api/webhooks/twilio-sms", {
    init: { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(params) },
    fallbackMessage: "Simulated SMS gateway delivery failed",
  });
}

export async function streamCommandChatApi(params: {
  message: string;
  history: CommandChatTurn[];
  persona: CommandChatRole;
  model?: CommandChatModel;
  onDelta: (chunkText: string) => void;
  signal?: AbortSignal;
}): Promise<CommandChatResponse> {
  const res = await fetch("/api/chat/stream", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      persona: params.persona,
      model: params.model,
    }),
    signal: params.signal,
  });

  await assertResponseOk(res, "Chat request failed");

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: CommandChatResponse | null = null;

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
          const rawPayload: unknown = JSON.parse(dataLine);
          const payload = StreamEventShape.parse(rawPayload);
          if (eventName === "delta" && typeof payload.text === "string") {
            params.onDelta(payload.text);
          } else if (eventName === "done") {
            finalResult = StreamDoneShape.parse(rawPayload);
          } else if (eventName === "error") {
            throw new ApiError(payload.error || "Gemini chat stream failed.", res.status);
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
