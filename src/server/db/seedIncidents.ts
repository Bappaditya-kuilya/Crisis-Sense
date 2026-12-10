import type Database from "better-sqlite3";
import type {
  AuditInfo,
  IncidentCluster,
  ResourceSuggestion,
  Urgency,
  VerificationStatus,
} from "../../types/incident.ts";
import { resolveKnownCoordinates } from "../geoGazetteer.ts";
import { PROMPT_VERSION } from "../prompts/v1/extractor.ts";

export function seedIntakeEventsIfEmpty(db: Database.Database): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM intake_events").get() as { cnt: number };
  if (row.cnt > 0) return;

  // Deterministic 24-hour coastal cyclone build-up profile (oldest hour -> 1 hour ago).
  const hourlyBaseline: Array<{ total: number; criticalHigh: number }> = [
    { total: 2, criticalHigh: 0 },
    { total: 3, criticalHigh: 1 },
    { total: 2, criticalHigh: 0 },
    { total: 4, criticalHigh: 1 },
    { total: 3, criticalHigh: 1 },
    { total: 5, criticalHigh: 2 },
    { total: 6, criticalHigh: 2 },
    { total: 5, criticalHigh: 1 },
    { total: 7, criticalHigh: 3 },
    { total: 9, criticalHigh: 3 },
    { total: 8, criticalHigh: 3 },
    { total: 11, criticalHigh: 4 },
    { total: 10, criticalHigh: 4 },
    { total: 13, criticalHigh: 5 },
    { total: 14, criticalHigh: 6 },
    { total: 12, criticalHigh: 5 },
    { total: 16, criticalHigh: 7 },
    { total: 19, criticalHigh: 9 },
    { total: 22, criticalHigh: 11 },
    { total: 25, criticalHigh: 12 },
    { total: 29, criticalHigh: 15 },
    { total: 24, criticalHigh: 12 },
    { total: 27, criticalHigh: 14 },
  ];

  const HOUR_MS = 60 * 60 * 1000;
  const currentHourDate = new Date();
  currentHourDate.setMinutes(0, 0, 0);
  const currentHourStartMs = currentHourDate.getTime();

  const insertEvent = db.prepare(
    "INSERT INTO intake_events (id, urgency, received_at) VALUES (?, ?, ?)",
  );

  const tx = db.transaction(() => {
    hourlyBaseline.forEach((bucket, idx) => {
      const hoursAgo = 23 - idx;
      const bucketStart = currentHourStartMs - hoursAgo * HOUR_MS;
      for (let i = 0; i < bucket.total; i++) {
        const offsetMin = Math.floor(((i + 1) / (bucket.total + 1)) * 55);
        const ts = new Date(bucketStart + offsetMin * 60 * 1000).toISOString();
        const urgency: Urgency =
          i < bucket.criticalHigh
            ? i % 2 === 0
              ? "Critical"
              : "High"
            : i % 2 === 0
              ? "Medium"
              : "Low";
        insertEvent.run(`hist-${hoursAgo}-${i}`, urgency, ts);
      }
    });
  });

  tx();
}

interface IncidentSeedRecord {
  id: string;
  headline: string;
  maskedText: string;
  channel: string;
  language: IncidentCluster["language"];
  location: string | null;
  location_evidence: string | null;
  location_verified: boolean;
  people_count: number | null;
  injuries: string | null;
  resources_needed: string[];
  urgency: Urgency;
  priority_score: number;
  confidence: number;
  reason: string;
  needs_human_verification: boolean;
  verification_reasons: string[];
  verification_status: VerificationStatus;
  report_count: number;
  extraMessages?: string[];
  pii_redacted_count: number;
  thumbnail_kind: IncidentCluster["thumbnail_kind"];
  created_at: string;
  suggested_resources: ResourceSuggestion[];
}

function buildInitialSeeds(): IncidentSeedRecord[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();

  return [
    {
      id: "inc-uluberia-01",
      headline:
        "Water has entered our house, 5 people trapped with 1 child injured. Need ambulance.",
      maskedText:
        "Water has entered our house in Uluberia, WB, 5 people trapped with 1 child injured. Need ambulance and boat fast! Call [PHONE_REDACTED]",
      channel: "WhatsApp",
      language: "English",
      location: "Uluberia, WB",
      location_evidence: "Uluberia, WB",
      location_verified: false,
      people_count: 5,
      injuries: "1 child injured",
      resources_needed: ["Rescue Boat", "Ambulance / Medical Team"],
      urgency: "Critical",
      priority_score: 96,
      confidence: 0.96,
      reason: "Child injured, severe flooding with 5 residents trapped inside residence.",
      needs_human_verification: true,
      verification_reasons: ["Critical P0 triage awaiting operator verification"],
      verification_status: "needs_verification",
      report_count: 2,
      extraMessages: [
        "Urgent help Uluberia Ward 7 house flooded waist-high, family of 5 stuck with hurt child, boat needed",
      ],
      pii_redacted_count: 1,
      thumbnail_kind: "flood",
      created_at: minsAgo(2),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "NDRF Inflatable Rescue Boat (1 boat, 3 crew)",
          rationale: "5 people including injured child trapped in flooded house at Uluberia.",
          suggestion_only: true,
          operator_approved: false,
        },
        {
          rank: 2,
          team_or_resource: "108 Emergency Medical Ambulance & Trauma Kit",
          rationale: "Pediatric injury requires immediate paramedic stabilization on extraction.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-haldia-02",
      headline: "Need ambulance near Haldia station. One person injured.",
      maskedText:
        "Need ambulance near Haldia station. One person injured near platform east gate during storm winds.",
      channel: "SMS",
      language: "English",
      location: "Haldia, WB",
      location_evidence: "Haldia station",
      location_verified: true,
      people_count: 1,
      injuries: "1 person injured",
      resources_needed: ["Ambulance / Medical Team"],
      urgency: "High",
      priority_score: 82,
      confidence: 0.93,
      reason: "Medical emergency reported near Haldia transit hub requiring urgent ambulance.",
      needs_human_verification: false,
      verification_reasons: [],
      verification_status: "confirmed",
      report_count: 1,
      pii_redacted_count: 0,
      thumbnail_kind: "ambulance",
      created_at: minsAgo(4),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "108 Emergency Medical Ambulance & Trauma Kit",
          rationale: "Direct medical transport requested near Haldia Railway Station.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-contai-03",
      headline: "Flood in Contai, 2 families stranded.",
      maskedText:
        "bhaia Contai bus stand road e jol bhorti, 2 families stranded on first floor, drinking water sesh.",
      channel: "WhatsApp",
      language: "Mixed (HI/BN/EN)",
      location: "Contai, WB",
      location_evidence: "Contai bus stand road",
      location_verified: true,
      people_count: 8,
      injuries: null,
      resources_needed: ["Rescue Boat", "Drinking Water & Relief Kit"],
      urgency: "Medium",
      priority_score: 58,
      confidence: 0.87,
      reason: "Multiple families stranded by urban flooding with clean drinking water depletion.",
      needs_human_verification: false,
      verification_reasons: [],
      verification_status: "confirmed",
      report_count: 1,
      pii_redacted_count: 0,
      thumbnail_kind: "flood",
      created_at: minsAgo(7),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "NDRF Inflatable Rescue Boat (1 boat, 3 crew)",
          rationale: "Evacuate 2 stranded families (8 residents) from flooded Contai lane.",
          suggestion_only: true,
          operator_approved: false,
        },
        {
          rank: 2,
          team_or_resource: "Relief Supply Kit (Clean Water, Dry Rations & First Aid)",
          rationale: "Drinking water depleted at stranded residence.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-digha-04",
      headline: "Water rising in Digha, no injuries.",
      maskedText:
        "Water rising near Old Digha sea embankment during high tide, wind strong, no injuries so far.",
      channel: "Social Feed",
      language: "English",
      location: "Digha, WB",
      location_evidence: "Old Digha sea embankment",
      location_verified: true,
      people_count: null,
      injuries: null,
      resources_needed: ["Debris / Engineering Team"],
      urgency: "Low",
      priority_score: 26,
      confidence: 0.84,
      reason: "Coastal water rise monitoring alert with no injuries or trapped citizens.",
      needs_human_verification: false,
      verification_reasons: [],
      verification_status: "confirmed",
      report_count: 1,
      pii_redacted_count: 0,
      thumbnail_kind: "coastal",
      created_at: minsAgo(10),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "Local Control Room Monitoring & Callback Verification",
          rationale: "Monitor Digha embankment tide gauge; escalate if breach occurs.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-unlocated-05",
      headline: "paani chhat tak aa gaya hai 3 bacche phase hain jaldi madad bhejo",
      maskedText:
        "paani chhat tak aa gaya hai 3 bacche phase hain jaldi madad bhejo [PHONE_REDACTED]",
      channel: "SMS",
      language: "Hindi",
      location: null,
      location_evidence: null,
      location_verified: false,
      people_count: 3,
      injuries: null,
      resources_needed: ["Rescue Boat"],
      urgency: "Critical",
      priority_score: 91,
      confidence: 0.64,
      reason:
        "3 children reported trapped by rising rooftop floodwater — location missing; withheld from map until operator callback.",
      needs_human_verification: true,
      verification_reasons: [
        "Missing geographic location (withheld from map & merge)",
        "Low confidence (64%)",
      ],
      verification_status: "needs_verification",
      report_count: 1,
      pii_redacted_count: 1,
      thumbnail_kind: "flood",
      created_at: minsAgo(5),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "Operator Callback & Geolocation Pin Request",
          rationale: "Obtain verified ward/landmark before assigning rescue boat.",
          suggestion_only: true,
          operator_approved: false,
        },
        {
          rank: 2,
          team_or_resource: "NDRF Inflatable Rescue Boat (1 boat, 3 crew)",
          rationale: "3 children trapped by rising floodwater once location is verified.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-tamluk-06",
      headline: "Live electric wire in floodwater near Tamluk Hospital More",
      maskedText:
        "bijli ka taar paani mein gir gaya near Tamluk Hospital More, sparks aa raha hai, log atke hain!",
      channel: "Voice Transcript",
      language: "Mixed (HI/BN/EN)",
      location: "Tamluk Hospital More",
      location_evidence: "Tamluk Hospital More",
      location_verified: false,
      people_count: 4,
      injuries: null,
      resources_needed: ["Power Isolation Crew", "Rescue Boat"],
      urgency: "Critical",
      priority_score: 94,
      confidence: 0.91,
      reason:
        "Live electrical line submerged in floodwater near hospital corridor creating acute electrocution risk.",
      needs_human_verification: true,
      verification_reasons: ["Critical electrical hazard requires utility confirmation"],
      verification_status: "needs_verification",
      report_count: 1,
      pii_redacted_count: 0,
      thumbnail_kind: "flood",
      created_at: minsAgo(8),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "WBSEDCL Electrical Isolation Crew (1 Rapid Utility Unit)",
          rationale:
            "Isolate power feeder before rescue boats enter water near Tamluk Hospital More.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
    {
      id: "inc-kolaghat-07",
      headline: "Fallen tree blocking Kolaghat Thermal Bridge approach road",
      maskedText:
        "Huge banyan tree fallen on Kolaghat Thermal Bridge approach road, ambulance route blocked, nobody hurt.",
      channel: "WhatsApp",
      language: "English",
      location: "Kolaghat Thermal Bridge",
      location_evidence: "Kolaghat Thermal Bridge",
      location_verified: true,
      people_count: null,
      injuries: null,
      resources_needed: ["Debris / Engineering Team"],
      urgency: "Medium",
      priority_score: 49,
      confidence: 0.92,
      reason: "Arterial bridge access obstructed by fallen tree; no injuries reported.",
      needs_human_verification: false,
      verification_reasons: [],
      verification_status: "confirmed",
      report_count: 1,
      pii_redacted_count: 0,
      thumbnail_kind: "coastal",
      created_at: minsAgo(14),
      suggested_resources: [
        {
          rank: 1,
          team_or_resource: "SDRF Debris Clearance & Embankment Engineering Team",
          rationale: "Reopen emergency corridor across Kolaghat Thermal Bridge.",
          suggestion_only: true,
          operator_approved: false,
        },
      ],
    },
  ];
}

export function seedInitialIncidentsIfEmpty(db: Database.Database): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM incident_clusters").get() as { cnt: number };
  if (row.cnt > 0) return;

  const seeds = buildInitialSeeds();
  const insertCluster = db.prepare(`
    INSERT INTO incident_clusters (
      id, headline, language, location, location_evidence, lat, lng, location_verified,
      people_count, injuries, resources_needed_json, urgency, priority_score, confidence,
      reason, is_prank_or_spam, needs_human_verification, verification_reasons_json,
      verification_status, report_count, plan_approved, suggested_resources_json, audit_json,
      thumbnail_kind, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?
    )
  `);

  const insertMsg = db.prepare(`
    INSERT INTO raw_messages (id, cluster_id, masked_text, source_channel, received_at, pii_redacted_count, injection_detected)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const item of seeds) {
      const coords = item.location_verified ? resolveKnownCoordinates(item.location) : null;
      const audit: AuditInfo = {
        hallucination_detected: false,
        scrubbed_fields: [],
        prompt_injection_detected: false,
        pii_entities_masked: item.pii_redacted_count,
        pipeline_mode: "gemini-multi-agent",
        prompt_version: PROMPT_VERSION,
        agent_trace: [
          {
            agent: "Extractor",
            version: PROMPT_VERSION,
            duration_ms: 210,
            summary: `Detected ${item.language}; location=${item.location ?? "null"}, people=${item.people_count ?? "null"}, confidence=${Math.round(item.confidence * 100)}%.`,
          },
          {
            agent: "Prioritizer",
            version: PROMPT_VERSION,
            duration_ms: 145,
            summary: `Assigned ${item.urgency} (score ${item.priority_score}/100).`,
          },
          {
            agent: "Deduper",
            version: PROMPT_VERSION,
            duration_ms: 4,
            summary:
              item.report_count > 1
                ? `Merged ${item.report_count} location-verified reports into unified cluster.`
                : item.location
                  ? "No prior duplicate found within 6-hour location window."
                  : "Location-gated safety rule: cannot merge reports without verified location evidence.",
          },
          {
            agent: "Planner",
            version: PROMPT_VERSION,
            duration_ms: 3,
            summary: `Ranked ${item.suggested_resources.length} resource suggestion(s) (human approval required).`,
          },
          {
            agent: "Auditor",
            version: PROMPT_VERSION,
            duration_ms: 2,
            summary: item.needs_human_verification
              ? `Grounding verified. Flagged for operator review: ${item.verification_reasons[0]}.`
              : "All extracted fields grounded verbatim in citizen message.",
          },
        ],
      };

      insertCluster.run(
        item.id,
        item.headline,
        item.language,
        item.location,
        item.location_evidence,
        coords?.lat ?? null,
        coords?.lng ?? null,
        item.location_verified && coords ? 1 : 0,
        item.people_count,
        item.injuries,
        JSON.stringify(item.resources_needed),
        item.urgency,
        item.priority_score,
        item.confidence,
        item.reason,
        0,
        item.needs_human_verification ? 1 : 0,
        JSON.stringify(item.verification_reasons),
        item.verification_status,
        item.report_count,
        0,
        JSON.stringify(item.suggested_resources),
        JSON.stringify(audit),
        item.thumbnail_kind,
        item.created_at,
        item.created_at,
      );

      insertMsg.run(
        `msg-${item.id}-1`,
        item.id,
        item.maskedText,
        item.channel,
        item.created_at,
        item.pii_redacted_count,
        0,
      );

      if (item.extraMessages) {
        item.extraMessages.forEach((m, idx) => {
          insertMsg.run(`msg-${item.id}-${idx + 2}`, item.id, m, "SMS", item.created_at, 0, 0);
        });
      }
    }
  });

  tx();
}
