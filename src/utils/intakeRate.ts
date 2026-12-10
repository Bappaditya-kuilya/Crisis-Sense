import type { Urgency } from "../types/incident.ts";

export interface IntakeEventRecord {
  received_at: string;
  urgency: Urgency;
}

export interface IntakeRatePoint {
  hourIso: string;
  label: string;
  windowLabel: string;
  total: number;
  criticalHigh: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface UrgencyVolumeTotals {
  Critical: number;
  High: number;
  Medium: number;
  Low: number;
}

export interface IntakeRateSummary {
  generated_at: string;
  last24hTotal: number;
  criticalHighTotal: number;
  totalsByUrgency: UrgencyVolumeTotals;
  peakHourLabel: string;
  peakHourCount: number;
  peakCriticalHourLabel: string;
  peakCriticalHourCount: number;
  currentHourCount: number;
  avgPerHour: number;
  points: IntakeRatePoint[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatHourLabel(tsMs: number): string {
  const d = new Date(tsMs);
  return `${pad2(d.getHours())}:00`;
}

function formatHourWindow(tsMs: number): string {
  const d = new Date(tsMs);
  const h = pad2(d.getHours());
  return `${h}:00 – ${h}:59`;
}

/**
 * Returns rounded integer percentage share (0-100) safely handling zero totals.
 */
export function computeUrgencySharePct(count: number, total: number): number {
  if (total <= 0 || count <= 0) return 0;
  return Math.round((count / total) * 100);
}

/**
 * Aggregates raw incoming distress events into 24 consecutive hourly buckets
 * ending at the current hour of `nowMs`, broken down by individual urgency tier
 * (Critical, High, Medium, Low) as well as total and Critical+High rollups.
 */
export function buildIntakeRate24h(
  events: IntakeEventRecord[],
  nowMs: number = Date.now(),
): IntakeRateSummary {
  const HOUR_MS = 60 * 60 * 1000;
  const currentHourDate = new Date(nowMs);
  currentHourDate.setMinutes(0, 0, 0);
  const currentHourStartMs = currentHourDate.getTime();
  const windowStartMs = currentHourStartMs - 23 * HOUR_MS;
  const windowEndExclusiveMs = currentHourStartMs + HOUR_MS;

  const points: IntakeRatePoint[] = Array.from({ length: 24 }, (_, idx) => {
    const bucketStart = windowStartMs + idx * HOUR_MS;
    return {
      hourIso: new Date(bucketStart).toISOString(),
      label: formatHourLabel(bucketStart),
      windowLabel: formatHourWindow(bucketStart),
      total: 0,
      criticalHigh: 0,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
  });

  let last24hTotal = 0;
  let criticalHighTotal = 0;
  const totalsByUrgency: UrgencyVolumeTotals = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };

  for (const ev of events) {
    const ts = Date.parse(ev.received_at);
    if (Number.isNaN(ts)) continue;
    if (ts < windowStartMs || ts >= windowEndExclusiveMs) continue;

    const bucketIndex = Math.floor((ts - windowStartMs) / HOUR_MS);
    if (bucketIndex < 0 || bucketIndex >= 24) continue;

    const pt = points[bucketIndex];
    pt.total += 1;
    last24hTotal += 1;

    if (ev.urgency === "Critical") {
      pt.critical += 1;
      pt.criticalHigh += 1;
      totalsByUrgency.Critical += 1;
      criticalHighTotal += 1;
    } else if (ev.urgency === "High") {
      pt.high += 1;
      pt.criticalHigh += 1;
      totalsByUrgency.High += 1;
      criticalHighTotal += 1;
    } else if (ev.urgency === "Medium") {
      pt.medium += 1;
      totalsByUrgency.Medium += 1;
    } else if (ev.urgency === "Low") {
      pt.low += 1;
      totalsByUrgency.Low += 1;
    }
  }

  let peakHourCount = 0;
  let peakHourLabel = points[points.length - 1].label;
  let peakCriticalHourCount = 0;
  let peakCriticalHourLabel = points[points.length - 1].label;

  for (const pt of points) {
    if (pt.total >= peakHourCount) {
      peakHourCount = pt.total;
      peakHourLabel = pt.label;
    }
    if (pt.critical >= peakCriticalHourCount) {
      peakCriticalHourCount = pt.critical;
      peakCriticalHourLabel = pt.label;
    }
  }

  const currentHourCount = points[points.length - 1].total;
  const avgPerHour = Number((last24hTotal / 24).toFixed(1));

  return {
    generated_at: new Date(nowMs).toISOString(),
    last24hTotal,
    criticalHighTotal,
    totalsByUrgency,
    peakHourLabel,
    peakHourCount,
    peakCriticalHourLabel,
    peakCriticalHourCount,
    currentHourCount,
    avgPerHour,
    points,
  };
}
