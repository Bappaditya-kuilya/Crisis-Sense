import type { EvalBenchmarkSummary, IncidentCluster, QueueStats } from "../types/incident.ts";
import { URGENCY_RANK } from "../types/incident.ts";

export interface SitRepSummary {
  generated_at: string;
  district: string;
  total_active_incidents: number;
  total_estimated_affected: number;
  critical_count: number;
  high_count: number;
  pending_verification_count: number;
  verified_pins_count: number;
  withheld_unlocated_count: number;
  pii_entities_masked_total: number;
  injections_blocked_total: number;
  hallucinations_scrubbed_total: number;
  critical_hotspots: Array<{
    id: string;
    urgency: string;
    headline: string;
    location: string;
    location_verified: boolean;
    people_count: number | null;
    injuries: string | null;
    suggested_resource: string;
    verification_status: string;
  }>;
  unlocated_callbacks: Array<{
    id: string;
    urgency: string;
    headline: string;
    reason: string;
  }>;
  resource_rollup: Array<{
    resource: string;
    incidents_needing: number;
    suggestion_only: true;
  }>;
  markdown: string;
}

/**
 * Pure deterministic NDMA / NDRF-formatted District Emergency Situation Report (SitRep) generator.
 * Strictly honors the suggestion-only safety invariant (never auto-dispatches) and never fabricates locations.
 */
export function buildCommandSitRep(params: {
  clusters: IncidentCluster[];
  stats: QueueStats;
  evalSummary?: EvalBenchmarkSummary | null;
  district?: string;
  now?: Date;
}): SitRepSummary {
  const {
    clusters,
    stats,
    evalSummary = null,
    district = "Purba Medinipur, West Bengal",
    now = new Date(),
  } = params;

  const active = clusters
    .filter((c) => c.verification_status !== "rejected" && !c.is_prank_or_spam)
    .sort((a, b) => {
      const rankDiff = URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency];
      if (rankDiff !== 0) return rankDiff;
      return b.priority_score - a.priority_score;
    });

  const totalAffected = active.reduce((sum, c) => sum + (c.people_count ?? 0), 0);
  const piiMaskedTotal = clusters.reduce((sum, c) => sum + (c.audit.pii_entities_masked ?? 0), 0);
  const injectionsBlockedTotal = clusters.filter((c) => c.audit.prompt_injection_detected).length;
  const hallucinationsScrubbedTotal = clusters.filter((c) => c.audit.hallucination_detected).length;

  const criticalHotspots = active
    .filter((c) => c.urgency === "Critical" || c.urgency === "High")
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      urgency: c.urgency,
      headline: c.headline,
      location: c.location ?? "UNKNOWN (Operator callback required)",
      location_verified: c.location_verified,
      people_count: c.people_count,
      injuries: c.injuries,
      suggested_resource: c.suggested_resources[0]?.team_or_resource ?? "Human Operator Assessment",
      verification_status: c.verification_status,
    }));

  const unlocatedCallbacks = active
    .filter((c) => !c.location || !c.location_verified)
    .slice(0, 6)
    .map((c) => ({
      id: c.id,
      urgency: c.urgency,
      headline: c.headline,
      reason: c.reason,
    }));

  const resourceMap = new Map<string, number>();
  for (const c of active) {
    const primary = c.suggested_resources[0]?.team_or_resource;
    if (primary) {
      resourceMap.set(primary, (resourceMap.get(primary) ?? 0) + 1);
    }
  }
  const resourceRollup = Array.from(resourceMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([resource, count]) => ({
      resource,
      incidents_needing: count,
      suggestion_only: true as const,
    }));

  const generatedAt = now.toISOString();

  const lines: string[] = [
    `# CrisisSense — Emergency Situation Report (SitRep)`,
    `**District Command:** ${district}`,
    `**Generated (UTC):** ${generatedAt}`,
    `**Operational Guardrail:** SUGGESTION-ONLY DECISION SUPPORT — Human commander authorization required prior to any field dispatch.`,
    ``,
    `## 1. Executive Snapshot`,
    `- **Active Incident Clusters:** ${active.length} (${stats.critical} Critical P0 · ${stats.high} High P1 · ${stats.medium} Medium P2 · ${stats.low} Low P3)`,
    `- **Reported Citizens Affected (grounded counts only):** ${totalAffected > 0 ? totalAffected : "Awaiting field verification"}`,
    `- **Awaiting Human Verification:** ${stats.needs_verification}`,
    `- **Verified Map Coordinates Plotted:** ${stats.verified_map_pins} (${stats.withheld_from_map} withheld due to missing/unverified location)`,
    ``,
    `## 2. Priority P0 / P1 Hotspots`,
  ];

  if (criticalHotspots.length === 0) {
    lines.push(`- No Critical or High incidents currently active.`);
  } else {
    for (const h of criticalHotspots) {
      const peopleTag = h.people_count ? ` | People: ${h.people_count}` : "";
      const injuryTag = h.injuries ? ` | Injuries: ${h.injuries}` : "";
      lines.push(
        `- **[${h.urgency.toUpperCase()}] ${h.location}** (${h.location_verified ? "Verified Location" : "Unverified"} · Status: ${h.verification_status})${peopleTag}${injuryTag}`,
      );
      lines.push(`  - *Summary:* ${h.headline}`);
      lines.push(`  - *Suggested Resource (Not Dispatched):* ${h.suggested_resource}`);
    }
  }

  lines.push(``, `## 3. Suggested Resource Allocation Summary (Human Approval Mandatory)`);
  if (resourceRollup.length === 0) {
    lines.push(`- No resource suggestions pending.`);
  } else {
    for (const r of resourceRollup) {
      lines.push(
        `- **${r.resource}:** Suggested for ${r.incidents_needing} active incident(s) *(Suggestion Only — No Auto-Dispatch)*`,
      );
    }
  }

  lines.push(``, `## 4. Unlocated Reports Requiring Operator Callback`);
  if (unlocatedCallbacks.length === 0) {
    lines.push(`- All active reports currently have verified geographic coordinates.`);
  } else {
    for (const u of unlocatedCallbacks) {
      lines.push(
        `- **[${u.urgency}]** ${u.headline} — *Withheld from map & merge until location verified.*`,
      );
    }
  }

  lines.push(
    ``,
    `## 5. AI Safety & Grounding Audit`,
    `- **PII Entities Masked Before AI/Display:** ${piiMaskedTotal}`,
    `- **Prompt-Injection Attempts Isolated:** ${injectionsBlockedTotal}`,
    `- **Ungrounded Hallucinations Scrubbed by Auditor:** ${hallucinationsScrubbedTotal}`,
    ...(evalSummary
      ? [
          `- **Latest Reliability Benchmark (${evalSummary.total_cases} cases · ${evalSummary.mode}):** Urgency Accuracy ${evalSummary.urgency_accuracy_pct}% · Critical Recall ${evalSummary.critical_recall_pct ?? 100}% · Hallucination Rate ${evalSummary.hallucination_rate_pct}%`,
        ]
      : []),
    ``,
    `---`,
    `*CrisisSense Decision-Support Prototype — Not an official emergency dispatch service.*`,
  );

  return {
    generated_at: generatedAt,
    district,
    total_active_incidents: active.length,
    total_estimated_affected: totalAffected,
    critical_count: stats.critical,
    high_count: stats.high,
    pending_verification_count: stats.needs_verification,
    verified_pins_count: stats.verified_map_pins,
    withheld_unlocated_count: stats.withheld_from_map,
    pii_entities_masked_total: piiMaskedTotal,
    injections_blocked_total: injectionsBlockedTotal,
    hallucinations_scrubbed_total: hallucinationsScrubbedTotal,
    critical_hotspots: criticalHotspots,
    unlocated_callbacks: unlocatedCallbacks,
    resource_rollup: resourceRollup,
    markdown: lines.join("\n"),
  };
}
