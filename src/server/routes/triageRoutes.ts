import crypto from "crypto";
import express, { type RequestHandler } from "express";
import {
  ApprovePlanSchema,
  SimulatedTwilioSmsSchema,
  TriageRequestSchema,
  VerifyActionSchema,
  type EvalBenchmarkSummary,
  type IncidentCluster,
} from "../../types/incident.ts";
import {
  approveResourcePlan,
  computeQueueStats,
  getIntakeRate24h,
  getLatestEvalSummary,
  listIncidentClusters,
  persistTriagedIncident,
  resetIncidentsToSeed,
  verifyIncidentCluster,
} from "../db.ts";
import { runFiveAgentPipeline } from "../orchestrator.ts";
import { buildCommandSitRep } from "../../utils/sitrep.ts";
import { realtimeBus } from "../realtimeBus.ts";
import { buildTwilioTwimlReceipt, parseOfflineSmsPayload } from "../../utils/smsGateway.ts";

export interface TriageRouteDeps {
  triageRateLimiter: RequestHandler;
  mutationRateLimiter: RequestHandler;
  resetRateLimiter: RequestHandler;
  operatorWriteGuard: RequestHandler;
}

function buildDedupeCandidates() {
  return listIncidentClusters({ include_rejected: false }).map((c) => ({
    id: c.id,
    location: c.location,
    location_evidence: c.location_evidence,
    lat: c.location_verified ? c.lat : null,
    lng: c.location_verified ? c.lng : null,
    resources_needed: c.resources_needed,
    headline: c.headline,
    created_at: c.created_at,
    is_prank_or_spam: c.is_prank_or_spam,
    verification_status: c.verification_status,
  }));
}

export function createTriageRouter({
  triageRateLimiter,
  mutationRateLimiter,
  resetRateLimiter,
  operatorWriteGuard,
}: TriageRouteDeps): express.Router {
  const router = express.Router();

  // List ranked incident clusters + queue stats
  router.get("/api/incidents", (req, res) => {
    const urgency = typeof req.query.urgency === "string" ? req.query.urgency : undefined;
    const verification_status =
      typeof req.query.verification_status === "string"
        ? req.query.verification_status
        : undefined;
    const include_rejected = req.query.include_rejected === "true";

    const clusters = listIncidentClusters({
      urgency,
      verification_status,
      include_rejected,
    });
    const counts = computeQueueStats();
    res.json({ clusters, counts });
  });

  // Triage single, bulk, or multimodal (photo + text) citizen messages through the 5-agent pipeline
  router.post("/api/triage", triageRateLimiter, async (req, res) => {
    const parsed = TriageRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid triage request payload.",
        details: parsed.error.flatten(),
      });
      return;
    }

    const { messages, source_channel, force_fallback, image_data_url, image_label } = parsed.data;
    const processed: IncidentCluster[] = [];

    for (let i = 0; i < messages.length; i++) {
      const trimmed = messages[i].trim();
      if (!trimmed) continue;

      const existing = buildDedupeCandidates();

      const result = await runFiveAgentPipeline({
        rawMessage: trimmed,
        existingClusters: existing,
        forceFallback: force_fallback,
        imageDataUrl: i === 0 ? image_data_url : undefined,
        imageLabel: i === 0 ? image_label : undefined,
      });

      const saved = persistTriagedIncident({
        maskedText: result.security.sanitized_text,
        sourceChannel: image_data_url && i === 0 ? "Field Photo" : source_channel,
        piiRedactedCount: result.security.pii_redacted_count,
        injectionDetected: result.security.prompt_injection_detected,
        headline: result.incident.headline,
        extracted: result.incident,
        mergeIntoClusterId: result.dedupe.should_merge ? result.dedupe.target_cluster_id : null,
      });

      processed.push(saved);

      realtimeBus.publish({
        type: "incident:triaged",
        severity:
          saved.urgency === "Critical"
            ? "critical"
            : saved.urgency === "High"
              ? "high"
              : "info",
        title: `${saved.urgency} ${source_channel === "Citizen SOS" ? "Citizen SOS" : "Report"} · ${saved.location ?? "Unlocated"}`,
        detail: saved.headline,
        incident_id: saved.id,
      });
    }

    res.status(201).json({
      processed,
      clusters: listIncidentClusters({ include_rejected: false }),
      stats: computeQueueStats(),
      intake_rate: getIntakeRate24h(),
    });
  });

  // Simulated Twilio/SMS Gateway Webhook — parses compact offline SMS alerts and returns TwiML receipt
  router.post("/api/webhooks/twilio-sms", triageRateLimiter, async (req, res) => {
    const startedAt = Date.now();
    const parsed = SimulatedTwilioSmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid SMS webhook payload. Provide a valid Body (min 3 characters).",
        details: parsed.error.flatten(),
      });
      return;
    }

    const { From, Body, MessageSid, offline_queued_at, force_fallback } = parsed.data;
    const parsedSms = parseOfflineSmsPayload({ body: Body, from: From });
    const messageSid =
      MessageSid && /^SM[a-zA-Z0-9]{6,34}$/.test(MessageSid)
        ? MessageSid
        : `SM${crypto.randomBytes(16).toString("hex")}`;

    const existing = buildDedupeCandidates();

    const result = await runFiveAgentPipeline({
      rawMessage: parsedSms.normalized_message,
      existingClusters: existing,
      forceFallback: force_fallback,
    });

    const saved = persistTriagedIncident({
      maskedText: `[SMS ${parsedSms.masked_sender}] ${result.security.sanitized_text}`,
      sourceChannel: "SMS",
      piiRedactedCount: result.security.pii_redacted_count + 1,
      injectionDetected: result.security.prompt_injection_detected,
      headline: result.incident.headline,
      extracted: result.incident,
      mergeIntoClusterId: result.dedupe.should_merge ? result.dedupe.target_cluster_id : null,
    });

    const twimlReply = buildTwilioTwimlReceipt({
      refId: saved.id,
      urgency: saved.urgency,
      location: saved.location,
      needsVerification: saved.needs_human_verification,
    });

    realtimeBus.publish({
      type: "incident:triaged",
      severity:
        saved.urgency === "Critical"
          ? "critical"
          : saved.urgency === "High"
            ? "high"
            : "info",
      title: `Offline SMS (${saved.urgency}) · ${saved.location ?? "Unlocated"}`,
      detail: `${parsedSms.masked_sender}: ${saved.headline}`,
      incident_id: saved.id,
    });

    res.status(201).json({
      cluster: saved,
      parsed_sms: parsedSms,
      twiml_reply: twimlReply,
      gateway_meta: {
        message_sid: messageSid,
        simulated: true as const,
        received_at: new Date().toISOString(),
        offline_queued_at: offline_queued_at ?? null,
        latency_ms: Math.max(1, Date.now() - startedAt),
        carrier_note: offline_queued_at
          ? "Delivered from offline handset SMS outbox via simulated Twilio webhook"
          : "Ingested via simulated Twilio Programmable Messaging webhook",
      },
      stats: computeQueueStats(),
    });
  });

  // Human Verification Workflow: Confirm / Edit / Reject / Resolve / Reopen
  router.patch("/api/incidents/:id/verify", mutationRateLimiter, operatorWriteGuard, (req, res) => {
    const id = String(req.params.id || "").trim();
    if (!id || id.length > 64) {
      res.status(400).json({ error: "Invalid incident ID." });
      return;
    }

    const parsed = VerifyActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid verification action.",
        details: parsed.error.flatten(),
      });
      return;
    }

    const updated = verifyIncidentCluster({
      id,
      action: parsed.data.action,
      edits: parsed.data.edits,
      note: parsed.data.note,
    });

    if (!updated) {
      res.status(404).json({ error: "Incident not found." });
      return;
    }

    realtimeBus.publish({
      type: "incident:verified",
      severity: "info",
      title: `Incident ${updated.verification_status} · ${updated.location ?? "Unlocated"}`,
      detail: updated.headline,
      incident_id: updated.id,
    });

    res.json({
      cluster: updated,
      stats: computeQueueStats(),
    });
  });

  // Approve or revoke suggested resource plan (audit only; never auto-dispatches)
  router.patch("/api/incidents/:id/approve-plan", mutationRateLimiter, operatorWriteGuard, (req, res) => {
    const id = String(req.params.id || "").trim();
    if (!id || id.length > 64) {
      res.status(400).json({ error: "Invalid incident ID." });
      return;
    }

    const parsed = ApprovePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid plan approval payload." });
      return;
    }

    const updated = approveResourcePlan({
      id,
      approved: parsed.data.approved,
      operator_note: parsed.data.operator_note,
    });

    if (!updated) {
      res.status(404).json({ error: "Incident not found." });
      return;
    }

    realtimeBus.publish({
      type: "plan:approved",
      severity: "info",
      title: updated.plan_approved
        ? `Resource Plan Approved · ${updated.location ?? "Unlocated"}`
        : `Resource Plan Revoked · ${updated.location ?? "Unlocated"}`,
      detail: updated.headline,
      incident_id: updated.id,
    });

    res.json({
      cluster: updated,
      stats: computeQueueStats(),
    });
  });

  // 24-hour incoming distress report rate metrics
  router.get("/api/metrics/intake-rate", (_req, res) => {
    res.json(getIntakeRate24h());
  });

  // NDMA / NDRF-formatted District Emergency Situation Report (SitRep)
  router.get("/api/sitrep", (_req, res) => {
    const clusters = listIncidentClusters({ include_rejected: true });
    const stats = computeQueueStats();
    const evalSummary = getLatestEvalSummary<EvalBenchmarkSummary>();
    const sitrep = buildCommandSitRep({ clusters, stats, evalSummary });
    res.json(sitrep);
  });

  // Reset queue back to clean Purba Medinipur seed scenario
  router.post("/api/incidents/reset", resetRateLimiter, operatorWriteGuard, (_req, res) => {
    const clusters = resetIncidentsToSeed();
    realtimeBus.publish({
      type: "queue:reset",
      severity: "info",
      title: "Incident Queue Reset",
      detail: "Restored Purba Medinipur coastal disaster baseline.",
    });
    res.json({
      clusters,
      stats: computeQueueStats(),
      intake_rate: getIntakeRate24h(),
    });
  });

  return router;
}
