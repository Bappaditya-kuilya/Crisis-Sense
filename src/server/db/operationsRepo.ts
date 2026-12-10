import crypto from "crypto";
import type {
  AdvisorySeverity,
  LiveReliefResource,
  LiveResourceOperationalStatus,
  PublicAdvisory,
  RescueUnit,
  RescueUnitStatus,
  RescueUnitType,
} from "../../types/incident.ts";
import { deriveResourceStatus } from "../../utils/reliefResources.ts";
import { getDb } from "./connection.ts";

export function listPublicAdvisories(activeOnly = false): PublicAdvisory[] {
  const db = getDb();
  const rows = db
    .prepare(
      activeOnly
        ? "SELECT * FROM public_advisories WHERE active = 1 ORDER BY published_at DESC"
        : "SELECT * FROM public_advisories ORDER BY active DESC, published_at DESC",
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    target_block: String(r.target_block),
    severity: r.severity as AdvisorySeverity,
    title_en: String(r.title_en),
    title_hi: String(r.title_hi),
    title_bn: String(r.title_bn),
    body_en: String(r.body_en),
    body_hi: String(r.body_hi),
    body_bn: String(r.body_bn),
    active: Boolean(r.active),
    published_by: String(r.published_by),
    published_at: String(r.published_at),
  }));
}

export function createPublicAdvisory(params: {
  target_block: string;
  severity: AdvisorySeverity;
  title_en: string;
  title_hi?: string;
  title_bn?: string;
  body_en: string;
  body_hi?: string;
  body_bn?: string;
  published_by?: string;
}): PublicAdvisory {
  const db = getDb();
  const id = `adv-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const titleHi = params.title_hi?.trim() || params.title_en;
  const titleBn = params.title_bn?.trim() || params.title_en;
  const bodyHi = params.body_hi?.trim() || params.body_en;
  const bodyBn = params.body_bn?.trim() || params.body_en;
  const publisher = params.published_by?.trim() || "Control Room Operator";

  db.prepare(
    `
    INSERT INTO public_advisories (
      id, target_block, severity, title_en, title_hi, title_bn,
      body_en, body_hi, body_bn, active, published_by, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `,
  ).run(
    id,
    params.target_block.trim(),
    params.severity,
    params.title_en.trim(),
    titleHi,
    titleBn,
    params.body_en.trim(),
    bodyHi,
    bodyBn,
    publisher,
    now,
  );

  return listPublicAdvisories(false).find((a) => a.id === id)!;
}

export function togglePublicAdvisory(id: string, active: boolean): PublicAdvisory | null {
  const db = getDb();
  const res = db
    .prepare("UPDATE public_advisories SET active = ? WHERE id = ?")
    .run(active ? 1 : 0, id);
  if (res.changes === 0) return null;
  return listPublicAdvisories(false).find((a) => a.id === id) ?? null;
}

export function listLiveReliefResources(): LiveReliefResource[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM relief_resources ORDER BY type ASC, name ASC")
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: r.type as LiveReliefResource["type"],
    district: String(r.district),
    lat: Number(r.lat),
    lng: Number(r.lng),
    capacityLabel: String(r.capacity_label),
    suppliesSummary: String(r.supplies_summary),
    total_capacity: Number(r.total_capacity),
    occupied_count: Number(r.occupied_count),
    status: r.status as LiveResourceOperationalStatus,
    updated_at: String(r.updated_at),
  }));
}

export function updateReliefResourceOccupancy(params: {
  id: string;
  occupied_count?: number;
  status?: LiveResourceOperationalStatus;
}): LiveReliefResource | null {
  const db = getDb();
  const current = listLiveReliefResources().find((r) => r.id === params.id);
  if (!current) return null;

  const nextOccupied =
    params.occupied_count !== undefined
      ? Math.min(current.total_capacity, Math.max(0, params.occupied_count))
      : current.occupied_count;
  const nextStatus = params.status ?? deriveResourceStatus(nextOccupied, current.total_capacity);
  const now = new Date().toISOString();

  db.prepare(
    "UPDATE relief_resources SET occupied_count = ?, status = ?, updated_at = ? WHERE id = ?",
  ).run(nextOccupied, nextStatus, now, params.id);

  return listLiveReliefResources().find((r) => r.id === params.id) ?? null;
}

export function listRescueUnits(): RescueUnit[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM rescue_units ORDER BY status ASC, callsign ASC")
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    callsign: String(r.callsign),
    unit_type: r.unit_type as RescueUnitType,
    home_base: String(r.home_base),
    crew_size: Number(r.crew_size),
    status: r.status as RescueUnitStatus,
    assigned_incident_id: r.assigned_incident_id ? String(r.assigned_incident_id) : null,
    assigned_location: r.assigned_location ? String(r.assigned_location) : null,
    updated_at: String(r.updated_at),
  }));
}

export function updateRescueUnitStatus(params: {
  id: string;
  status: RescueUnitStatus;
  assigned_incident_id?: string | null;
  assigned_location?: string | null;
}): RescueUnit | null {
  const db = getDb();
  const current = listRescueUnits().find((u) => u.id === params.id);
  if (!current) return null;

  const nextIncidentId =
    params.status === "Assigned (Approved)"
      ? (params.assigned_incident_id ?? current.assigned_incident_id)
      : null;
  const nextLocation =
    params.status === "Assigned (Approved)"
      ? (params.assigned_location ?? current.assigned_location)
      : null;
  const now = new Date().toISOString();

  db.prepare(
    "UPDATE rescue_units SET status = ?, assigned_incident_id = ?, assigned_location = ?, updated_at = ? WHERE id = ?",
  ).run(params.status, nextIncidentId, nextLocation, now, params.id);

  return listRescueUnits().find((u) => u.id === params.id) ?? null;
}
