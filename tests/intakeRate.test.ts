import test from "node:test";
import assert from "node:assert/strict";
import { buildIntakeRate24h, computeUrgencySharePct } from "../src/utils/intakeRate";

// Buckets are computed in local time, so fixtures must be local-time based too.
// Hardcoded Z timestamps made this test pass in UTC and fail in IST.
const localIso = (day: number, hour: number, minute: number, second = 0): string =>
  new Date(2026, 11, day, hour, minute, second).toISOString();

test("produces exactly 24 hourly buckets and counts total + per-urgency events accurately", () => {
  const nowMs = new Date(2026, 11, 8, 15, 35).getTime();
  const summary = buildIntakeRate24h(
    [
      // Current hour (15:00) -> 1 Critical, 1 Low
      { received_at: localIso(8, 15, 10), urgency: "Critical" },
      { received_at: localIso(8, 15, 25), urgency: "Low" },
      // 2 hours ago (13:00) -> Peak (3 reports: 1 Critical, 1 High, 1 Medium)
      { received_at: localIso(8, 13, 5), urgency: "High" },
      { received_at: localIso(8, 13, 18), urgency: "Medium" },
      { received_at: localIso(8, 13, 49), urgency: "Critical" },
      // 23 hours ago (oldest included bucket: 16:00 previous day) -> 1 Medium
      { received_at: localIso(7, 16, 12), urgency: "Medium" },
      // 25 hours ago (excluded)
      { received_at: localIso(7, 14, 59, 59), urgency: "Critical" },
      // Invalid timestamp (excluded safely)
      { received_at: "not-a-date", urgency: "High" },
    ],
    nowMs,
  );

  assert.equal(summary.points.length, 24);
  assert.equal(summary.last24hTotal, 6);
  assert.equal(summary.criticalHighTotal, 3);
  assert.deepEqual(summary.totalsByUrgency, {
    Critical: 2,
    High: 1,
    Medium: 2,
    Low: 1,
  });
  assert.equal(summary.currentHourCount, 2);
  assert.equal(summary.peakHourCount, 3);
  assert.equal(summary.peakCriticalHourCount, 1);

  // Oldest bucket (index 0)
  assert.equal(summary.points[0].total, 1);
  assert.equal(summary.points[0].medium, 1);
  assert.equal(summary.points[0].critical, 0);

  // 2 hours ago bucket (index 21)
  assert.equal(summary.points[21].total, 3);
  assert.equal(summary.points[21].criticalHigh, 2);
  assert.equal(summary.points[21].critical, 1);
  assert.equal(summary.points[21].high, 1);
  assert.equal(summary.points[21].medium, 1);
  assert.equal(summary.points[21].low, 0);

  // Current hour bucket (index 23)
  assert.equal(summary.points[23].total, 2);
  assert.equal(summary.points[23].criticalHigh, 1);
  assert.equal(summary.points[23].critical, 1);
  assert.equal(summary.points[23].low, 1);
});

test("handles empty event list cleanly with 24 zero buckets and zero urgency totals", () => {
  const nowMs = new Date(2026, 11, 8, 15).getTime();
  const summary = buildIntakeRate24h([], nowMs);
  assert.equal(summary.points.length, 24);
  assert.equal(summary.last24hTotal, 0);
  assert.equal(summary.criticalHighTotal, 0);
  assert.equal(summary.peakHourCount, 0);
  assert.equal(summary.peakCriticalHourCount, 0);
  assert.equal(summary.avgPerHour, 0);
  assert.deepEqual(summary.totalsByUrgency, {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  });
});

test("computeUrgencySharePct computes bounded rounded percentages safely", () => {
  assert.equal(computeUrgencySharePct(0, 0), 0);
  assert.equal(computeUrgencySharePct(5, 0), 0);
  assert.equal(computeUrgencySharePct(3, 12), 25);
  assert.equal(computeUrgencySharePct(2, 3), 67);
  assert.equal(computeUrgencySharePct(10, 10), 100);
});
