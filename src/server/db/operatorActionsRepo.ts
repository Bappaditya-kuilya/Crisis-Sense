import crypto from "crypto";
import type {
  IncidentCluster,
  OperatorFieldDiff,
  Urgency,
  VerificationStatus,
} from "../../types/incident.ts";
import { resolveKnownCoordinates } from "../geoGazetteer.ts";
import { getDb } from "./connection.ts";
import {
  ClusterVanishedError,
  getClusterById,
  listIncidentClusters,
  runClusterTransaction,
} from "./incidentsRepo.ts";
import { seedInitialIncidentsIfEmpty, seedIntakeEventsIfEmpty } from "./seedIncidents.ts";

/**
 * Operator-action writes for incident clusters: verification transitions
 * (confirm/edit/reject/resolve/reopen with field-level audit diffs), resource
 * plan approval, and demo reset. Split out of incidentsRepo.ts so read/persist
 * operations and operator mutations each have a focused module.
 */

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
