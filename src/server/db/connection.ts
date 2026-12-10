import Database from "better-sqlite3";
import fs from "fs";
import os from "os";
import path from "path";
import { seedInitialIncidentsIfEmpty, seedIntakeEventsIfEmpty } from "./seedIncidents.ts";
import {
  seedAdvisoriesIfEmpty,
  seedReliefResourcesIfEmpty,
  seedRescueUnitsIfEmpty,
} from "./seedOperations.ts";

function resolveWritableDbPath(): string {
  const preferredDir = process.env.DATA_DIR?.trim()
    ? path.resolve(process.env.DATA_DIR.trim())
    : path.resolve(process.cwd(), "data");
  try {
    fs.mkdirSync(preferredDir, { recursive: true });
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, "crisissense.sqlite");
  } catch {
    const fallbackDir = path.join(os.tmpdir(), "crisissense-data");
    fs.mkdirSync(fallbackDir, { recursive: true });
    return path.join(fallbackDir, "crisissense.sqlite");
  }
}

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dbPath = resolveWritableDbPath();
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS incident_clusters (
      id TEXT PRIMARY KEY,
      headline TEXT NOT NULL,
      language TEXT NOT NULL,
      location TEXT,
      location_evidence TEXT,
      lat REAL,
      lng REAL,
      location_verified INTEGER NOT NULL DEFAULT 0,
      people_count INTEGER,
      injuries TEXT,
      resources_needed_json TEXT NOT NULL,
      urgency TEXT NOT NULL,
      priority_score INTEGER NOT NULL,
      confidence REAL NOT NULL,
      reason TEXT NOT NULL,
      is_prank_or_spam INTEGER NOT NULL DEFAULT 0,
      needs_human_verification INTEGER NOT NULL DEFAULT 0,
      verification_reasons_json TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'needs_verification',
      report_count INTEGER NOT NULL DEFAULT 1,
      plan_approved INTEGER NOT NULL DEFAULT 0,
      suggested_resources_json TEXT NOT NULL,
      audit_json TEXT NOT NULL,
      thumbnail_kind TEXT NOT NULL DEFAULT 'flood',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS raw_messages (
      id TEXT PRIMARY KEY,
      cluster_id TEXT NOT NULL,
      masked_text TEXT NOT NULL,
      source_channel TEXT NOT NULL,
      received_at TEXT NOT NULL,
      pii_redacted_count INTEGER NOT NULL DEFAULT 0,
      injection_detected INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (cluster_id) REFERENCES incident_clusters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS operator_actions (
      id TEXT PRIMARY KEY,
      cluster_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      note TEXT NOT NULL,
      diff_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (cluster_id) REFERENCES incident_clusters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS eval_runs (
      id TEXT PRIMARY KEY,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS intake_events (
      id TEXT PRIMARY KEY,
      urgency TEXT NOT NULL,
      received_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_advisories (
      id TEXT PRIMARY KEY,
      target_block TEXT NOT NULL,
      severity TEXT NOT NULL,
      title_en TEXT NOT NULL,
      title_hi TEXT NOT NULL,
      title_bn TEXT NOT NULL,
      body_en TEXT NOT NULL,
      body_hi TEXT NOT NULL,
      body_bn TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      published_by TEXT NOT NULL,
      published_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS relief_resources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      district TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      capacity_label TEXT NOT NULL,
      supplies_summary TEXT NOT NULL,
      total_capacity INTEGER NOT NULL,
      occupied_count INTEGER NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rescue_units (
      id TEXT PRIMARY KEY,
      callsign TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      home_base TEXT NOT NULL,
      crew_size INTEGER NOT NULL,
      status TEXT NOT NULL,
      assigned_incident_id TEXT,
      assigned_location TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  // Safe migration for pre-existing databases lacking diff_json on operator_actions
  try {
    db.exec("ALTER TABLE operator_actions ADD COLUMN diff_json TEXT");
  } catch {
    // Column already exists
  }

  dbInstance = db;
  seedInitialIncidentsIfEmpty(db);
  seedIntakeEventsIfEmpty(db);
  seedAdvisoriesIfEmpty(db);
  seedReliefResourcesIfEmpty(db);
  seedRescueUnitsIfEmpty(db);
  return db;
}

export function checkDbHealth(): boolean {
  try {
    const db = getDb();
    const row = db.prepare("SELECT 1 AS ok").get() as { ok?: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}

export function closeDb(): void {
  if (!dbInstance) return;
  try {
    dbInstance.pragma("wal_checkpoint(TRUNCATE)");
    dbInstance.close();
  } catch {
    // Ignore close errors during shutdown
  } finally {
    dbInstance = null;
  }
}

