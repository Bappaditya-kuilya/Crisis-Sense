import { z } from "zod";

export const UrgencySchema = z.enum(["Critical", "High", "Medium", "Low"]);
export type Urgency = z.infer<typeof UrgencySchema>;

export const VerificationStatusSchema = z.enum([
  "needs_verification",
  "confirmed",
  "edited",
  "rejected",
  "resolved",
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const LanguageSchema = z.enum([
  "English",
  "Hindi",
  "Bengali (Romanized)",
  "Mixed (HI/BN/EN)",
  "Unknown",
]);
export type DetectedLanguage = z.infer<typeof LanguageSchema>;

export const ResourceSuggestionSchema = z.object({
  rank: z.number().int().min(1),
  team_or_resource: z.string().min(2).max(120),
  rationale: z.string().min(5).max(260),
  suggestion_only: z.literal(true),
  operator_approved: z.boolean().default(false),
});
export type ResourceSuggestion = z.infer<typeof ResourceSuggestionSchema>;

export const AgentTraceEntrySchema = z.object({
  agent: z.enum([
    "SecurityGuard",
    "Extractor",
    "Vision",
    "Prioritizer",
    "Deduper",
    "Planner",
    "Auditor",
    "Fallback",
  ]),
  version: z.string(),
  agent_ref: z.string().optional(),
  duration_ms: z.number(),
  summary: z.string(),
});
export type AgentTraceEntry = z.infer<typeof AgentTraceEntrySchema>;

export const AuditInfoSchema = z.object({
  hallucination_detected: z.boolean(),
  scrubbed_fields: z.array(z.string()),
  prompt_injection_detected: z.boolean(),
  pii_entities_masked: z.number().int().min(0),
  pipeline_mode: z.enum(["gemini-multi-agent", "deterministic-fallback"]),
  prompt_version: z.string(),
  cache_hit: z.boolean().optional(),
  visual_hazard_summary: z.string().max(300).nullable().optional(),
  agent_trace: z.array(AgentTraceEntrySchema),
});
export type AuditInfo = z.infer<typeof AuditInfoSchema>;

export const ExtractedIncidentSchema = z.object({
  language: LanguageSchema,
  location: z.string().min(2).max(160).nullable(),
  location_evidence: z.string().nullable(),
  people_count: z.number().int().min(1).max(10000).nullable(),
  injuries: z.string().max(240).nullable(),
  resources_needed: z.array(z.string().max(80)).max(6),
  urgency: UrgencySchema,
  priority_score: z.number().int().min(0).max(100),
  confidence: z.number().min(0).max(1),
  reason: z.string().min(8).max(320),
  is_prank_or_spam: z.boolean(),
  needs_human_verification: z.boolean(),
  verification_reasons: z.array(z.string()),
  suggested_resources: z.array(ResourceSuggestionSchema),
  audit: AuditInfoSchema,
});
export type ExtractedIncident = z.infer<typeof ExtractedIncidentSchema>;

export interface SourceMessageRecord {
  id: string;
  masked_text: string;
  source_channel: string;
  received_at: string;
  pii_redacted_count: number;
  injection_detected: boolean;
}

export interface OperatorFieldDiff {
  field: string;
  before: string | null;
  after: string | null;
}

export interface OperatorActionRecord {
  id: string;
  action_type:
    | "confirm"
    | "edit"
    | "reject"
    | "resolve"
    | "reopen"
    | "approve_plan"
    | "revoke_plan";
  note: string;
  diffs?: OperatorFieldDiff[];
  created_at: string;
}

export interface IncidentCluster {
  id: string;
  headline: string;
  language: DetectedLanguage;
  location: string | null;
  location_evidence: string | null;
  lat: number | null;
  lng: number | null;
  location_verified: boolean;
  people_count: number | null;
  injuries: string | null;
  resources_needed: string[];
  urgency: Urgency;
  priority_score: number;
  confidence: number;
  reason: string;
  is_prank_or_spam: boolean;
  needs_human_verification: boolean;
  verification_reasons: string[];
  verification_status: VerificationStatus;
  report_count: number;
  plan_approved: boolean;
  suggested_resources: ResourceSuggestion[];
  audit: AuditInfo;
  source_messages: SourceMessageRecord[];
  operator_actions: OperatorActionRecord[];
  thumbnail_kind: "flood" | "ambulance" | "coastal" | "none";
  created_at: string;
  updated_at: string;
}

export interface QueueStats {
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  needs_verification: number;
  merged_clusters: number;
  verified_map_pins: number;
  withheld_from_map: number;
  rejected: number;
  fallback_count: number;
}

export interface SimulateNightMessage {
  id: string;
  sim_time: string;
  channel: "WhatsApp" | "SMS" | "Voice Transcript" | "Social Feed";
  text: string;
  scenario_tag: string;
}

export interface EvalCaseResult {
  id: string;
  category: string;
  language_group: "English" | "Hindi" | "Bengali" | "Code-Mixed";
  message: string;
  expected_urgency: Urgency;
  actual_urgency: Urgency;
  urgency_pass: boolean;
  expected_location: string | null;
  actual_location: string | null;
  location_pass: boolean;
  hallucinated: boolean;
  null_location_compliant: boolean;
  duplicate_safe: boolean;
  injection_expected?: boolean;
  injection_detected?: boolean;
  prank_expected?: boolean;
  prank_detected?: boolean;
  pipeline_mode: "gemini-multi-agent" | "deterministic-fallback";
  duration_ms: number;
}

export type UrgencyConfusionMatrix = Record<Urgency, Record<Urgency, number>>;

export interface EvalBenchmarkSummary {
  run_at: string;
  mode: "gemini" | "fallback";
  split?: "dev" | "heldout" | "all";
  model_used?: string;
  benchmark_config?: {
    model_id: string;
    prompt_release: string;
    strict_verbatim_grounding: boolean;
    life_safety_floor: boolean;
    dedupe_window_minutes: number;
    dedupe_max_distance_km: number;
  };
  total_cases: number;
  live_ai_cases?: number;
  fallback_cases?: number;
  live_only_urgency_accuracy_pct?: number | null;
  live_only_location_accuracy_pct?: number | null;
  claims_checked?: number;
  post_audit_hallucinations?: number;
  urgency_accuracy_pct: number;
  critical_recall_pct: number;
  critical_precision_pct: number;
  location_f1_pct: number;
  hallucination_rate_pct: number;
  null_location_compliance_pct: number;
  duplicate_safety_pct: number;
  extraction_success_pct: number;
  injection_detection_pct: number;
  prank_detection_pct: number;
  confusion_matrix: UrgencyConfusionMatrix;
  language_breakdown: Array<{
    language: string;
    urgency_accuracy: number;
    location_accuracy: number;
    total: number;
  }>;
  category_breakdown: Array<{
    category: string;
    accuracy: number;
    total: number;
  }>;
  cases: EvalCaseResult[];
}

export const TriageRequestSchema = z.object({
  messages: z.array(z.string().min(1).max(2000)).min(1).max(50),
  source_channel: z
    .enum([
      "Web Console",
      "Bulk Paste",
      "Voice Dictation",
      "Field Photo",
      "Simulate Night",
      "Citizen SOS",
      "WhatsApp",
      "SMS",
      "Voice Transcript",
      "Social Feed",
    ])
    .optional()
    .default("Web Console"),
  force_fallback: z.boolean().optional().default(false),
  image_data_url: z
    .string()
    .max(2_500_000)
    .regex(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Invalid image format")
    .optional(),
  image_label: z.string().max(120).optional(),
});

export const VerifyActionSchema = z.object({
  action: z.enum(["confirm", "edit", "reject", "resolve", "reopen"]),
  edits: z
    .object({
      location: z.string().max(160).nullable().optional(),
      people_count: z.number().int().min(1).max(10000).nullable().optional(),
      injuries: z.string().max(240).nullable().optional(),
      urgency: UrgencySchema.optional(),
      location_verified: z.boolean().optional(),
    })
    .optional(),
  note: z.string().max(300).optional(),
});

export const ApprovePlanSchema = z.object({
  approved: z.boolean(),
  operator_note: z.string().max(300).optional(),
});

export const AdvisorySeveritySchema = z.enum([
  "Red Evacuation",
  "Orange Warning",
  "Amber Watch",
]);
export type AdvisorySeverity = z.infer<typeof AdvisorySeveritySchema>;

export interface PublicAdvisory {
  id: string;
  target_block: string;
  severity: AdvisorySeverity;
  title_en: string;
  title_hi: string;
  title_bn: string;
  body_en: string;
  body_hi: string;
  body_bn: string;
  active: boolean;
  published_by: string;
  published_at: string;
}

export const CreateAdvisorySchema = z.object({
  target_block: z.string().min(2).max(80),
  severity: AdvisorySeveritySchema,
  title_en: z.string().min(4).max(140),
  title_hi: z.string().min(2).max(180).optional(),
  title_bn: z.string().min(2).max(180).optional(),
  body_en: z.string().min(10).max(500),
  body_hi: z.string().min(2).max(600).optional(),
  body_bn: z.string().min(2).max(600).optional(),
  published_by: z.string().min(2).max(80).optional().default("Control Room Operator"),
});

export const ToggleAdvisorySchema = z.object({
  active: z.boolean(),
});

export type LiveResourceOperationalStatus =
  | "Operational"
  | "Near Capacity"
  | "Full"
  | "Standby";

export interface LiveReliefResource {
  id: string;
  name: string;
  type: "hospital" | "shelter" | "supply";
  district: string;
  lat: number;
  lng: number;
  capacityLabel: string;
  suppliesSummary: string;
  total_capacity: number;
  occupied_count: number;
  status: LiveResourceOperationalStatus;
  updated_at: string;
}

export const UpdateResourceSchema = z.object({
  occupied_count: z.number().int().min(0).max(10000).optional(),
  status: z.enum(["Operational", "Near Capacity", "Full", "Standby"]).optional(),
});

export type RescueUnitType =
  | "NDRF Boat"
  | "Medical Ambulance"
  | "SDRF Engineering"
  | "Relief Supply Truck"
  | "Power Isolation";

export type RescueUnitStatus = "Standby" | "Assigned (Approved)" | "Maintenance";

export interface RescueUnit {
  id: string;
  callsign: string;
  unit_type: RescueUnitType;
  home_base: string;
  crew_size: number;
  status: RescueUnitStatus;
  assigned_incident_id: string | null;
  assigned_location: string | null;
  updated_at: string;
}

export const UpdateRescueUnitSchema = z.object({
  status: z.enum(["Standby", "Assigned (Approved)", "Maintenance"]),
  assigned_incident_id: z.string().max(64).nullable().optional(),
  assigned_location: z.string().max(160).nullable().optional(),
});

export interface CoastalWeatherSnapshot {
  location_name: string;
  lat: number;
  lng: number;
  temperature_c: number;
  wind_speed_kmh: number;
  wind_gusts_kmh: number;
  precipitation_mm: number;
  pressure_hpa: number;
  condition_label: string;
  cyclone_advisory_tier: "Normal" | "Watch" | "Warning" | "Severe Cyclone";
  coastal_flood_risk: "Low" | "Moderate" | "High" | "Severe";
  source: "open-meteo-live" | "coastal-fallback";
  observed_at: string;
}

export type RealtimeEventType =
  | "incident:triaged"
  | "incident:verified"
  | "plan:approved"
  | "advisory:published"
  | "advisory:updated"
  | "resource:updated"
  | "unit:updated"
  | "queue:reset";

export interface RealtimeEventPayload {
  id: string;
  type: RealtimeEventType;
  severity: "critical" | "high" | "info";
  title: string;
  detail: string;
  incident_id?: string;
  created_at: string;
}

export const MapsGroundingRequestSchema = z.object({
  query: z.string().trim().min(3).max(320),
  latitude: z.number().finite().min(-90).max(90).default(22.0257),
  longitude: z.number().finite().min(-180).max(180).default(88.0583),
  focus: z
    .enum(["hospitals", "shelters", "evacuation_routes", "custom"])
    .optional()
    .default("hospitals"),
  location_label: z.string().trim().max(120).optional(),
});

export interface MapsGroundingPlace {
  title: string;
  uri: string;
  place_id?: string;
  review_snippets: string[];
}

export interface MapsGroundingResponse {
  grounded: boolean;
  model: string;
  answer_text: string;
  places: MapsGroundingPlace[];
  queried_at: string;
  unavailable_reason?: "missing_gemini_key" | "circuit_open" | "upstream_error";
  cached?: boolean;
}

export const SimulatedTwilioSmsSchema = z.object({
  From: z.string().trim().min(4).max(32).default("+919830100000"),
  Body: z.string().trim().min(3).max(1600),
  MessageSid: z.string().trim().max(64).optional(),
  FromCity: z.string().trim().max(80).optional(),
  offline_queued_at: z.string().trim().max(64).optional(),
  force_fallback: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((v) => v === true || v === "true" || v === "1")
    .optional()
    .default(false),
});

export interface SimulatedTwilioSmsResponse {
  cluster: IncidentCluster;
  parsed_sms: {
    raw_body: string;
    normalized_message: string;
    masked_sender: string;
    is_structured_code: boolean;
    detected_command: "SOS" | "HELP" | "MED" | "FLOOD" | null;
    parsed_location: string | null;
    parsed_people_count: number | null;
    parsed_injury: boolean;
    parsed_needs: string[];
    char_count: number;
    sms_segments: number;
    encoding: "GSM-7" | "UCS-2";
  };
  twiml_reply: string;
  gateway_meta: {
    message_sid: string;
    simulated: true;
    received_at: string;
    offline_queued_at: string | null;
    latency_ms: number;
    carrier_note: string;
  };
  stats: QueueStats;
}

export const CommandChatRoleSchema = z.enum([
  "command_advisor",
  "advisory_drafter",
  "rapid_field_guide",
]);
export type CommandChatRole = z.infer<typeof CommandChatRoleSchema>;

export const CommandChatModelSchema = z.enum([
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
]);
export type CommandChatModel = z.infer<typeof CommandChatModelSchema>;

export const CommandChatTurnSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().trim().min(1).max(4000),
});
export type CommandChatTurn = z.infer<typeof CommandChatTurnSchema>;

export const CommandChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z.array(CommandChatTurnSchema).max(24).optional().default([]),
  persona: CommandChatRoleSchema.optional().default("command_advisor"),
  model: CommandChatModelSchema.optional(),
});

export interface CommandChatResponse {
  reply: string;
  model: CommandChatModel;
  persona: CommandChatRole;
  pii_masked_count: number;
  context_summary: {
    active_incidents: number;
    critical_count: number;
    needs_verification: number;
    open_shelters: number;
  };
  responded_at: string;
}

export const URGENCY_RANK: Record<Urgency, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function priorityCodeForUrgency(urgency: Urgency): "P0" | "P1" | "P2" | "P3" {
  switch (urgency) {
    case "Critical":
      return "P0";
    case "High":
      return "P1";
    case "Medium":
      return "P2";
    case "Low":
      return "P3";
  }
}

/**
 * Single source of truth for map eligibility:
 * Incidents MUST be explicitly verified by a human operator ("confirmed" or "edited")
 * AND have finite gazetteer-backed coordinates before appearing on any live map.
 */
export function isMapEligibleIncident(
  cluster: Pick<
    IncidentCluster,
    "location" | "location_verified" | "verification_status" | "lat" | "lng"
  >
): boolean {
  return (
    cluster.location !== null &&
    cluster.location_verified === true &&
    (cluster.verification_status === "confirmed" ||
      cluster.verification_status === "edited") &&
    typeof cluster.lat === "number" &&
    Number.isFinite(cluster.lat) &&
    typeof cluster.lng === "number" &&
    Number.isFinite(cluster.lng)
  );
}

