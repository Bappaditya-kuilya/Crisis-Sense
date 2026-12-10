import type Database from "better-sqlite3";
import crypto from "crypto";
import {
  URGENCY_RANK,
  isMapEligibleIncident,
  type AuditInfo,
  type IncidentCluster,
  type OperatorActionRecord,
  type OperatorFieldDiff,
  type QueueStats,
  type ResourceSuggestion,
  type SourceMessageRecord,
  type Urgency,
  type VerificationStatus,
} from "../../types/incident.ts";
import { resolveKnownCoordinates } from "../geoGazetteer.ts";
import {
  buildIntakeRate24h,
  type IntakeEventRecord,
  type IntakeRateSummary,
} from "../../utils/intakeRate.ts";
import { getDb } from "./connection.ts";
import { seedInitialIncidentsIfEmpty, seedIntakeEventsIfEmpty } from "./seedIncidents.ts";

/** Thrown inside a transaction when the target cluster was deleted concurrently (e.g. demo reset). */
class ClusterVanishedError extends Error {}

function runClusterTransaction(db: Database.Database, work: () => void): boolean {
  try {
    db.transaction(work)();
    return true;
  } catch (err) {
    if (err instanceof ClusterVanishedError) return false;
    throw err;
  }
}

function inferThumbnailKind(text: string, resources: string[]): IncidentCluster["thumbnail_kind"] {
  const combined = `${text} ${resources.join(" ")}`.toLowerCase();
  if (
    /(ambulance|station|bleeding|medical|hospital|injured|oxygen)/i.test(combined) &&
    !/(house|flood|boat|jol|paani)/i.test(combined)
  ) {
    return "ambulance";
  }
  if (/(digha|mandarmani|sea|beach|coastal|surge|embankment)/i.test(combined)) {
    return "coastal";
  }
  if (/(flood|water|jol|paani|boat|house|trapped|stranded|contai|uluberia)/i.test(combined)) {
    return "flood";
  }
  return "ambulance";
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const FALLBACK_AUDIT: AuditInfo = {
  hallucination_detected: false,
  scrubbed_fields: [],
  prompt_injection_detected: false,
  pii_entities_masked: 0,
  pipeline_mode: "deterministic-fallback",
  prompt_version: "v2.0.0",
  agent_trace: [],
};

function hydrateCluster(db: Database.Database, row: Record<string, unknown>): IncidentCluster {
  const id = String(row.id);
  const messages = db
    .prepare("SELECT * FROM raw_messages WHERE cluster_id = ? ORDER BY received_at DESC")
    .all(id) as Array<Record<string, unknown>>;
  const actions = db
    .prepare("SELECT * FROM operator_actions WHERE cluster_id = ? ORDER BY created_at DESC")
    .all(id) as Array<Record<string, unknown>>;

  return {
    id,
    headline: String(row.headline),
    language: row.language as IncidentCluster["language"],
    location: row.location === null ? null : String(row.location),
    location_evidence: row.location_evidence === null ? null : String(row.location_evidence),
    lat: row.lat === null ? null : Number(row.lat),
    lng: row.lng === null ? null : Number(row.lng),
    location_verified: Boolean(row.location_verified),
    people_count: row.people_count === null ? null : Number(row.people_count),
    injuries: row.injuries === null ? null : String(row.injuries),
    resources_needed: safeJsonParse<string[]>(row.resources_needed_json, []),
    urgency: row.urgency as Urgency,
    priority_score: Number(row.priority_score),
    confidence: Number(row.confidence),
    reason: String(row.reason),
    is_prank_or_spam: Boolean(row.is_prank_or_spam),
    needs_human_verification: Boolean(row.needs_human_verification),
    verification_reasons: safeJsonParse<string[]>(row.verification_reasons_json, []),
    verification_status: row.verification_status as VerificationStatus,
    report_count: Number(row.report_count),
    plan_approved: Boolean(row.plan_approved),
    suggested_resources: safeJsonParse<ResourceSuggestion[]>(row.suggested_resources_json, []),
    audit: safeJsonParse<AuditInfo>(row.audit_json, FALLBACK_AUDIT),
    thumbnail_kind: (row.thumbnail_kind as IncidentCluster["thumbnail_kind"]) || "flood",
    source_messages: messages.map((m): SourceMessageRecord => ({
      id: String(m.id),
      masked_text: String(m.masked_text),
      source_channel: String(m.source_channel),
      received_at: String(m.received_at),
      pii_redacted_count: Number(m.pii_redacted_count),
      injection_detected: Boolean(m.injection_detected),
    })),
    operator_actions: actions.map((a): OperatorActionRecord => ({
      id: String(a.id),
      action_type: a.action_type as OperatorActionRecord["action_type"],
      note: String(a.note),
      diffs: a.diff_json ? safeJsonParse<OperatorFieldDiff[]>(a.diff_json, []) : undefined,
      created_at: String(a.created_at),
    })),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listIncidentClusters(options?: {
  urgency?: string;
  verification_status?: string;
  include_rejected?: boolean;
}): IncidentCluster[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM incident_clusters").all() as Array<
    Record<string, unknown>
  >;
  let clusters = rows.map((r) => hydrateCluster(db, r));

  if (!options?.include_rejected) {
    clusters = clusters.filter((c) => c.verification_status !== "rejected");
  }
  if (options?.urgency && options.urgency !== "All") {
    clusters = clusters.filter((c) => c.urgency === options.urgency);
  }
  if (options?.verification_status && options.verification_status !== "All") {
    clusters = clusters.filter((c) => c.verification_status === options.verification_status);
  }

  clusters.sort((a, b) => {
    const rankDiff = URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency];
    if (rankDiff !== 0) return rankDiff;
    if (b.priority_score !== a.priority_score) return b.priority_score - a.priority_score;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  return clusters;
}

export function computeQueueStats(): QueueStats {
  const db = getDb();
  const all = (
    db.prepare("SELECT * FROM incident_clusters").all() as Array<Record<string, unknown>>
  ).map((r) => hydrateCluster(db, r));
  const active = all.filter((c) => c.verification_status !== "rejected");
  const rejected = all.filter((c) => c.verification_status === "rejected").length;
  const verifiedPins = active.filter((c) => isMapEligibleIncident(c)).length;

  return {
    total: active.length,
    critical: active.filter((c) => c.urgency === "Critical").length,
    high: active.filter((c) => c.urgency === "High").length,
    medium: active.filter((c) => c.urgency === "Medium").length,
    low: active.filter((c) => c.urgency === "Low").length,
    needs_verification: active.filter(
      (c) => c.needs_human_verification && c.verification_status === "needs_verification",
    ).length,
    merged_clusters: active.filter((c) => c.report_count > 1).length,
    verified_map_pins: verifiedPins,
    withheld_from_map: active.length - verifiedPins,
    rejected,
    fallback_count: active.filter((c) => c.audit.pipeline_mode === "deterministic-fallback").length,
  };
}

export function getClusterById(id: string): IncidentCluster | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM incident_clusters WHERE id = ?").get(id) as
    Record<string, unknown> | undefined;
  return row ? hydrateCluster(db, row) : null;
}

export function persistTriagedIncident(params: {
  maskedText: string;
  sourceChannel: string;
  piiRedactedCount: number;
  injectionDetected: boolean;
  headline: string;
  extracted: {
    language: IncidentCluster["language"];
    location: string | null;
    location_evidence: string | null;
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
    suggested_resources: ResourceSuggestion[];
    audit: AuditInfo;
  };
  mergeIntoClusterId: string | null;
}): IncidentCluster {
  const db = getDb();
  const now = new Date().toISOString();
  const msgId = `msg-${crypto.randomUUID().slice(0, 8)}`;

  if (params.mergeIntoClusterId) {
    const existing = getClusterById(params.mergeIntoClusterId);
    if (existing) {
      const mergedUrgency =
        URGENCY_RANK[params.extracted.urgency] > URGENCY_RANK[existing.urgency]
          ? params.extracted.urgency
          : existing.urgency;
      const mergedScore = Math.max(existing.priority_score, params.extracted.priority_score);
      const mergedPeople =
        existing.people_count && params.extracted.people_count
          ? Math.max(existing.people_count, params.extracted.people_count)
          : (existing.people_count ?? params.extracted.people_count);
      const mergedInjuries = existing.injuries || params.extracted.injuries;
      const mergedResources = Array.from(
        new Set([...existing.resources_needed, ...params.extracted.resources_needed]),
      ).slice(0, 6);
      const mergedAudit: AuditInfo = {
        ...existing.audit,
        pii_entities_masked: existing.audit.pii_entities_masked + params.piiRedactedCount,
        agent_trace: [
          ...existing.audit.agent_trace,
          ...params.extracted.audit.agent_trace.filter((t) => t.agent === "Deduper"),
        ],
      };

      const tx = db.transaction(() => {
        db.prepare(
          `
          UPDATE incident_clusters
          SET urgency = ?, priority_score = ?, people_count = ?, injuries = ?,
              resources_needed_json = ?, report_count = report_count + 1,
              audit_json = ?, updated_at = ?
          WHERE id = ?
        `,
        ).run(
          mergedUrgency,
          mergedScore,
          mergedPeople,
          mergedInjuries,
          JSON.stringify(mergedResources),
          JSON.stringify(mergedAudit),
          now,
          existing.id,
        );

        db.prepare(
          `
          INSERT INTO raw_messages (id, cluster_id, masked_text, source_channel, received_at, pii_redacted_count, injection_detected)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          msgId,
          existing.id,
          params.maskedText,
          params.sourceChannel,
          now,
          params.piiRedactedCount,
          params.injectionDetected ? 1 : 0,
        );
      });
      tx();
      return getClusterById(existing.id)!;
    }
  }

  const id = `inc-${crypto.randomUUID().slice(0, 8)}`;
  // Non-Negotiable Human-in-the-Loop Gate:
  // Newly ingested AI reports NEVER auto-pin onto the map. Coordinates and
  // location_verified remain null/false until a human operator confirms or edits
  // the incident against the verified local gazetteer.
  const locationVerified = false;
  const verificationStatus: VerificationStatus = "needs_verification";
  const needsHumanVerification = true;
  const verificationReasons =
    params.extracted.verification_reasons.length > 0
      ? params.extracted.verification_reasons
      : ["Awaiting human operator confirmation before plotting on live map."];

  const thumbnailKind = inferThumbnailKind(
    `${params.headline} ${params.maskedText}`,
    params.extracted.resources_needed,
  );

  const tx = db.transaction(() => {
    db.prepare(
      `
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
    `,
    ).run(
      id,
      params.headline,
      params.extracted.language,
      params.extracted.location,
      params.extracted.location_evidence,
      null,
      null,
      locationVerified ? 1 : 0,
      params.extracted.people_count,
      params.extracted.injuries,
      JSON.stringify(params.extracted.resources_needed),
      params.extracted.urgency,
      params.extracted.priority_score,
      params.extracted.confidence,
      params.extracted.reason,
      params.extracted.is_prank_or_spam ? 1 : 0,
      needsHumanVerification ? 1 : 0,
      JSON.stringify(verificationReasons),
      verificationStatus,
      1,
      0,
      JSON.stringify(params.extracted.suggested_resources),
      JSON.stringify(params.extracted.audit),
      thumbnailKind,
      now,
      now,
    );

    db.prepare(
      `
      INSERT INTO raw_messages (id, cluster_id, masked_text, source_channel, received_at, pii_redacted_count, injection_detected)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      msgId,
      id,
      params.maskedText,
      params.sourceChannel,
      now,
      params.piiRedactedCount,
      params.injectionDetected ? 1 : 0,
    );
  });
  tx();

  return getClusterById(id)!;
}

export function verifyIncidentCluster(params: {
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
}): IncidentCluster | null {
  const db = getDb();
  const existing = getClusterById(params.id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const actionId = `act-${crypto.randomUUID().slice(0, 8)}`;

  const nextLocation =
    params.edits && params.edits.location !== undefined
      ? params.edits.location && params.edits.location.trim().length > 0
        ? params.edits.location.trim()
        : null
      : existing.location;

  const nextLocationEvidence =
    nextLocation !== existing.location ? nextLocation : existing.location_evidence;

  const coords = nextLocation ? resolveKnownCoordinates(nextLocation) : null;
  let nextLocationVerified: boolean;
  if (params.action === "reject" || params.action === "reopen") {
    nextLocationVerified = false;
  } else if (params.action === "resolve") {
    nextLocationVerified = existing.location_verified;
  } else {
    nextLocationVerified =
      params.edits?.location_verified !== undefined
        ? Boolean(params.edits.location_verified && nextLocation && coords)
        : Boolean(nextLocation && coords);
  }
  const nextLat =
    nextLocationVerified && coords ? coords.lat : params.action === "resolve" ? existing.lat : null;
  const nextLng =
    nextLocationVerified && coords ? coords.lng : params.action === "resolve" ? existing.lng : null;

  const nextPeople =
    params.edits && params.edits.people_count !== undefined
      ? params.edits.people_count
      : existing.people_count;
  const nextInjuries =
    params.edits && params.edits.injuries !== undefined
      ? params.edits.injuries && params.edits.injuries.trim().length > 0
        ? params.edits.injuries.trim()
        : null
      : existing.injuries;
  const nextUrgency = params.edits?.urgency ?? existing.urgency;

  const scoreBump: Record<Urgency, number> = {
    Critical: Math.max(existing.priority_score, 90),
    High: existing.urgency === "High" ? existing.priority_score : 76,
    Medium: existing.urgency === "Medium" ? existing.priority_score : 50,
    Low: existing.urgency === "Low" ? existing.priority_score : 22,
  };
  const nextScore = params.edits?.urgency ? scoreBump[nextUrgency] : existing.priority_score;

  const statusMap: Record<
    "confirm" | "edit" | "reject" | "resolve" | "reopen",
    VerificationStatus
  > = {
    confirm: "confirmed",
    edit: "edited",
    reject: "rejected",
    resolve: "resolved",
    reopen: "needs_verification",
  };
  const nextStatus = statusMap[params.action];
  const nextNeedsVerification = params.action === "reopen" ? 1 : 0;

  // Compute structured field-level audit diffs
  const diffs: OperatorFieldDiff[] = [];
  if (existing.verification_status !== nextStatus) {
    diffs.push({
      field: "status",
      before: existing.verification_status,
      after: nextStatus,
    });
  }
  if (existing.location !== nextLocation) {
    diffs.push({
      field: "location",
      before: existing.location,
      after: nextLocation,
    });
  }
  if (existing.urgency !== nextUrgency) {
    diffs.push({
      field: "urgency",
      before: existing.urgency,
      after: nextUrgency,
    });
  }
  if (existing.people_count !== nextPeople) {
    diffs.push({
      field: "people_count",
      before: existing.people_count === null ? null : String(existing.people_count),
      after: nextPeople === null ? null : String(nextPeople),
    });
  }
  if (existing.injuries !== nextInjuries) {
    diffs.push({
      field: "injuries",
      before: existing.injuries,
      after: nextInjuries,
    });
  }

  const defaultNoteMap: Record<"confirm" | "edit" | "reject" | "resolve" | "reopen", string> = {
    confirm: "Operator confirmed AI triage extraction.",
    edit: "Operator edited and verified incident details.",
    reject: "Operator rejected report as prank/invalid.",
    resolve: "Operator marked incident as resolved after field confirmation.",
    reopen: "Operator reopened incident for renewed verification.",
  };

  const applied = runClusterTransaction(db, () => {
    const updated = db
      .prepare(
        `
      UPDATE incident_clusters
      SET location = ?, location_evidence = ?, lat = ?, lng = ?, location_verified = ?,
          people_count = ?, injuries = ?, urgency = ?, priority_score = ?,
          needs_human_verification = ?, verification_status = ?, updated_at = ?
      WHERE id = ?
    `,
      )
      .run(
        nextLocation,
        nextLocationEvidence,
        nextLat,
        nextLng,
        nextLocationVerified ? 1 : 0,
        nextPeople,
        nextInjuries,
        nextUrgency,
        nextScore,
        nextNeedsVerification,
        nextStatus,
        now,
        existing.id,
      );
    if (updated.changes === 0) throw new ClusterVanishedError();

    db.prepare(
      `
      INSERT INTO operator_actions (id, cluster_id, action_type, note, diff_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    ).run(
      actionId,
      existing.id,
      params.action,
      params.note?.trim() || defaultNoteMap[params.action],
      diffs.length > 0 ? JSON.stringify(diffs) : null,
      now,
    );
  });
  if (!applied) return null;
  return getClusterById(existing.id);
}

export function approveResourcePlan(params: {
  id: string;
  approved: boolean;
  operator_note?: string;
}): IncidentCluster | null {
  const db = getDb();
  const existing = getClusterById(params.id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const updatedSuggestions = existing.suggested_resources.map((s) => ({
    ...s,
    suggestion_only: true as const,
    operator_approved: params.approved,
  }));

  const applied = runClusterTransaction(db, () => {
    const updated = db
      .prepare(
        `
      UPDATE incident_clusters
      SET plan_approved = ?, suggested_resources_json = ?, updated_at = ?
      WHERE id = ?
    `,
      )
      .run(params.approved ? 1 : 0, JSON.stringify(updatedSuggestions), now, existing.id);
    if (updated.changes === 0) throw new ClusterVanishedError();

    db.prepare(
      `
      INSERT INTO operator_actions (id, cluster_id, action_type, note, created_at)
      VALUES (?, ?, ?, ?, ?)
    `,
    ).run(
      `act-${crypto.randomUUID().slice(0, 8)}`,
      existing.id,
      params.approved ? "approve_plan" : "revoke_plan",
      params.operator_note?.trim() ||
        (params.approved
          ? "Operator approved suggested resource plan (audit log only; no auto-dispatch)."
          : "Operator revoked resource plan approval."),
      now,
    );
  });
  if (!applied) return null;
  return getClusterById(existing.id);
}

export function resetIncidentsToSeed(): IncidentCluster[] {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM operator_actions").run();
    db.prepare("DELETE FROM raw_messages").run();
    db.prepare("DELETE FROM incident_clusters").run();
    db.prepare("DELETE FROM intake_events").run();
    seedInitialIncidentsIfEmpty(db);
    seedIntakeEventsIfEmpty(db);
  });
  tx();
  return listIncidentClusters();
}

export function getIntakeRate24h(nowMs: number = Date.now()): IntakeRateSummary {
  const db = getDb();
  const cutoffIso = new Date(nowMs - 25 * 60 * 60 * 1000).toISOString();

  const historicalRows = db
    .prepare("SELECT received_at, urgency FROM intake_events WHERE received_at >= ?")
    .all(cutoffIso) as IntakeEventRecord[];

  const liveMessageRows = db
    .prepare(
      `
      SELECT rm.received_at AS received_at, ic.urgency AS urgency
      FROM raw_messages rm
      JOIN incident_clusters ic ON ic.id = rm.cluster_id
      WHERE rm.received_at >= ?
    `,
    )
    .all(cutoffIso) as IntakeEventRecord[];

  return buildIntakeRate24h([...historicalRows, ...liveMessageRows], nowMs);
}

export function saveEvalSummary(summaryJson: string): void {
  const db = getDb();
  db.prepare("INSERT INTO eval_runs (id, summary_json, created_at) VALUES (?, ?, ?)").run(
    `eval-${crypto.randomUUID().slice(0, 8)}`,
    summaryJson,
    new Date().toISOString(),
  );
}

export function getLatestEvalSummary<T>(): T | null {
  const db = getDb();
  const row = db
    .prepare("SELECT summary_json FROM eval_runs ORDER BY created_at DESC LIMIT 1")
    .get() as { summary_json: string } | undefined;
  return row ? safeJsonParse<T | null>(row.summary_json, null) : null;
}
