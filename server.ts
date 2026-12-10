import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import {
  ApprovePlanSchema,
  CommandChatRequestSchema,
  CreateAdvisorySchema,
  MapsGroundingRequestSchema,
  SimulatedTwilioSmsSchema,
  ToggleAdvisorySchema,
  TriageRequestSchema,
  UpdateRescueUnitSchema,
  UpdateResourceSchema,
  VerifyActionSchema,
  type EvalBenchmarkSummary,
  type IncidentCluster,
  type SimulateNightMessage,
} from "./src/types/incident.ts";
import {
  approveResourcePlan,
  computeQueueStats,
  createPublicAdvisory,
  getDb,
  getIntakeRate24h,
  getLatestEvalSummary,
  listIncidentClusters,
  listLiveReliefResources,
  listPublicAdvisories,
  listRescueUnits,
  persistTriagedIncident,
  resetIncidentsToSeed,
  saveEvalSummary,
  togglePublicAdvisory,
  updateReliefResourceOccupancy,
  updateRescueUnitStatus,
  verifyIncidentCluster,
} from "./src/server/db.ts";
import {
  getTriageCacheStats,
  runFiveAgentPipeline,
} from "./src/server/orchestrator.ts";
import { geminiCircuitBreaker } from "./src/server/circuitBreaker.ts";
import { createRateLimiter } from "./src/server/rateLimiter.ts";
import {
  getGeminiFastModel,
  getGeminiModel,
  hasGeminiApiKey,
} from "./src/server/geminiClient.ts";
import { runLabelledBenchmark } from "./src/server/evaluator.ts";
import { PROMPT_VERSION } from "./src/server/prompts/v1/extractor.ts";
import { ACTIVE_PROMPT_RELEASE, PROMPT_REGISTRY } from "./src/server/prompts/registry.ts";
import { buildCommandSitRep } from "./src/utils/sitrep.ts";
import { realtimeBus } from "./src/server/realtimeBus.ts";
import { getCoastalWeatherSnapshot } from "./src/server/weatherProxy.ts";
import { runSecurityGuard } from "./src/server/security.ts";
import { runGoogleMapsGrounding } from "./src/server/mapsGrounding.ts";
import { buildTwilioTwimlReceipt, parseOfflineSmsPayload } from "./src/utils/smsGateway.ts";
import {
  CHAT_PERSONAS,
  classifyGeminiChatError,
  runCommandChatTurn,
  streamCommandChatTurn,
} from "./src/server/commandChat.ts";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

// Bounded in-memory tile cache for OSM proxy
const tileCache = new Map<string, { data: Buffer; contentType: string; cachedAt: number }>();
const MAX_TILE_CACHE = 300;

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  app.use(express.json({ limit: "3mb" }));
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));

  // Hardened security headers (preserving AI Studio preview iframe compatibility — no X-Frame-Options/frame-ancestors block)
  // Production omits 'unsafe-eval'; Google Maps JS API origins explicitly allowlisted for real-time map & live traffic.
  const scriptSrc = IS_PROD
    ? "script-src 'self' 'unsafe-inline' https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com";

  const cspHeader = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://maps.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.openstreetmap.org https://*.googleusercontent.com https://maps.googleapis.com https://maps.gstatic.com https://*.ggpht.com",
    "connect-src 'self' https://*.googleapis.com https://maps.googleapis.com https://maps.gstatic.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.open-meteo.com ws: wss:",
    "worker-src 'self' blob:",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");

  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", cspHeader);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    // strict-origin-when-cross-origin preserves origin for HTTP-referrer-restricted Google Maps API keys while hiding paths/queries
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=(self)");
    next();
  });

  const triageRateLimiter = createRateLimiter({
    name: "triage",
    windowMs: 60_000,
    maxRequests: 120,
  });

  const mapsGroundingRateLimiter = createRateLimiter({
    name: "maps-grounding",
    windowMs: 60_000,
    maxRequests: 30,
  });

  const evalRateLimiter = createRateLimiter({
    name: "eval",
    windowMs: 60_000,
    maxRequests: 20,
  });

  const mutationRateLimiter = createRateLimiter({
    name: "mutation",
    windowMs: 60_000,
    maxRequests: 60,
  });

  const resetRateLimiter = createRateLimiter({
    name: "reset",
    windowMs: 60_000,
    maxRequests: 5,
  });

  const chatRateLimiter = createRateLimiter({
    name: "command-chat",
    windowMs: 60_000,
    maxRequests: 30,
  });

  // Explicit crawler & AI evaluator discovery files (served as text/plain before SPA fallback)
  app.get("/robots.txt", (_req, res) => {
    const robotsPath = path.resolve(process.cwd(), "public", "robots.txt");
    if (fs.existsSync(robotsPath)) {
      res.type("text/plain; charset=utf-8").sendFile(robotsPath);
      return;
    }
    res.type("text/plain; charset=utf-8").send("User-agent: *\nAllow: /\n");
  });

  app.get("/llms.txt", (_req, res) => {
    const llmsPath = path.resolve(process.cwd(), "public", "llms.txt");
    if (fs.existsSync(llmsPath)) {
      res.type("text/plain; charset=utf-8").sendFile(llmsPath);
      return;
    }
    res.status(404).type("text/plain; charset=utf-8").send("Not found");
  });

  // Health, AI pipeline, prompt registry, circuit breaker & cache status
  app.get("/api/health", (_req, res) => {
    const geminiConnected = hasGeminiApiKey();
    res.json({
      status: "ok",
      brand: "CrisisSense",
      version: "2.0.0",
      prompt_version: ACTIVE_PROMPT_RELEASE,
      legacy_prompt_version: PROMPT_VERSION,
      prompt_registry: PROMPT_REGISTRY,
      active_model: getGeminiModel(),
      fast_model: getGeminiFastModel(),
      gemini_connected: geminiConnected,
      pipeline_mode: geminiConnected ? "gemini-multi-agent" : "deterministic-fallback",
      circuit_breaker: geminiCircuitBreaker.snapshot(),
      triage_cache: getTriageCacheStats(),
      realtime_clients: realtimeBus.getClientCount(),
    });
  });

  // Real-time Server-Sent Events stream with concurrent connection cap
  app.get("/api/events/stream", (req, res) => {
    const unsubscribe = realtimeBus.subscribe(res);
    if (!unsubscribe) {
      res.status(503).json({
        error: "Realtime stream capacity reached. Please retry in a few seconds.",
      });
      return;
    }
    req.on("close", () => {
      unsubscribe();
    });
  });

  // Live Google Maps Grounding via Gemini gemini-4-hydrogen (tools: [{ googleMaps: {} }])
  app.post("/api/maps/grounding", mapsGroundingRateLimiter, async (req, res) => {
    const parsed = MapsGroundingRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid Maps Grounding query payload.",
        details: parsed.error.flatten(),
      });
      return;
    }

    const grounding = await runGoogleMapsGrounding({
      query: parsed.data.query,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      focus: parsed.data.focus,
      location_label: parsed.data.location_label,
    });
    res.json(grounding);
  });

  // Multi-Turn Gemini Command Chat — personas metadata, JSON turn, and SSE token streaming
  app.get("/api/chat/personas", (_req, res) => {
    res.json({
      gemini_connected: hasGeminiApiKey(),
      personas: Object.values(CHAT_PERSONAS).map((p) => ({
        id: p.id,
        title: p.title,
        subtitle: p.subtitle,
        defaultModel: p.defaultModel,
        starterPrompts: p.starterPrompts,
      })),
    });
  });

  app.post("/api/chat", chatRateLimiter, async (req, res) => {
    const parsed = CommandChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid chat message payload.",
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const weather = await getCoastalWeatherSnapshot().catch(() => null);
      const result = await runCommandChatTurn({
        message: parsed.data.message,
        history: parsed.data.history,
        persona: parsed.data.persona,
        model: parsed.data.model,
        context: {
          clusters: listIncidentClusters({ include_rejected: false }),
          stats: computeQueueStats(),
          resources: listLiveReliefResources(),
          units: listRescueUnits(),
          advisories: listPublicAdvisories(true),
          weather,
        },
      });
      res.json(result);
    } catch (err) {
      const status =
        typeof (err as { status?: unknown })?.status === "number"
          ? ((err as { status: number }).status)
          : undefined;
      if (status === 503) {
        res.status(503).json({
          error:
            err instanceof Error
              ? err.message
              : "GEMINI_API_KEY is not configured in Settings > Secrets.",
        });
        return;
      }
      const classified = classifyGeminiChatError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post("/api/chat/stream", chatRateLimiter, async (req, res) => {
    const parsed = CommandChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid chat message payload.",
        details: parsed.error.flatten(),
      });
      return;
    }

    if (!hasGeminiApiKey()) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const weather = await getCoastalWeatherSnapshot().catch(() => null);
      const result = await streamCommandChatTurn({
        message: parsed.data.message,
        history: parsed.data.history,
        persona: parsed.data.persona,
        model: parsed.data.model,
        context: {
          clusters: listIncidentClusters({ include_rejected: false }),
          stats: computeQueueStats(),
          resources: listLiveReliefResources(),
          units: listRescueUnits(),
          advisories: listPublicAdvisories(true),
          weather,
        },
        onChunk: (delta) => writeEvent("delta", { text: delta }),
      });
      writeEvent("done", result);
      res.end();
    } catch (err) {
      const classified = classifyGeminiChatError(err);
      writeEvent("error", { error: classified.message, status: classified.status });
      res.end();
    }
  });

  // Cached coastal meteorological proxy (Open-Meteo + coastal fallback)
  app.get("/api/weather/coastal", async (_req, res) => {
    const weather = await getCoastalWeatherSnapshot();
    res.json(weather);
  });

  // Multilingual Public Advisories & Evacuation Alerts
  app.get("/api/advisories", (req, res) => {
    const activeOnly = req.query.active === "true";
    res.json({ advisories: listPublicAdvisories(activeOnly) });
  });

  app.post("/api/advisories", mutationRateLimiter, (req, res) => {
    const parsed = CreateAdvisorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid advisory payload.", details: parsed.error.flatten() });
      return;
    }
    const cleanTitle = runSecurityGuard(parsed.data.title_en).sanitized_text;
    const cleanBody = runSecurityGuard(parsed.data.body_en).sanitized_text;
    const created = createPublicAdvisory({
      ...parsed.data,
      title_en: cleanTitle,
      body_en: cleanBody,
      title_hi: parsed.data.title_hi ? runSecurityGuard(parsed.data.title_hi).sanitized_text : undefined,
      title_bn: parsed.data.title_bn ? runSecurityGuard(parsed.data.title_bn).sanitized_text : undefined,
      body_hi: parsed.data.body_hi ? runSecurityGuard(parsed.data.body_hi).sanitized_text : undefined,
      body_bn: parsed.data.body_bn ? runSecurityGuard(parsed.data.body_bn).sanitized_text : undefined,
    });
    realtimeBus.publish({
      type: "advisory:published",
      severity: created.severity === "Red Evacuation" ? "critical" : "high",
      title: `${created.severity} · ${created.target_block}`,
      detail: created.title_en,
    });
    res.status(201).json({ advisory: created, advisories: listPublicAdvisories(false) });
  });

  app.patch("/api/advisories/:id", mutationRateLimiter, (req, res) => {
    const id = String(req.params.id || "").trim();
    const parsed = ToggleAdvisorySchema.safeParse(req.body);
    if (!id || id.length > 64 || !parsed.success) {
      res.status(400).json({ error: "Invalid advisory update." });
      return;
    }
    const updated = togglePublicAdvisory(id, parsed.data.active);
    if (!updated) {
      res.status(404).json({ error: "Advisory not found." });
      return;
    }
    realtimeBus.publish({
      type: "advisory:updated",
      severity: "info",
      title: updated.active ? `Advisory Re-Activated · ${updated.target_block}` : `Advisory Cleared · ${updated.target_block}`,
      detail: updated.title_en,
    });
    res.json({ advisory: updated, advisories: listPublicAdvisories(false) });
  });

  // Live Emergency Relief Resources (Hospitals, Flood Shelters, Supply Stations)
  app.get("/api/resources", (_req, res) => {
    res.json({ resources: listLiveReliefResources() });
  });

  app.patch("/api/resources/:id", mutationRateLimiter, (req, res) => {
    const id = String(req.params.id || "").trim();
    const parsed = UpdateResourceSchema.safeParse(req.body);
    if (!id || id.length > 64 || !parsed.success) {
      res.status(400).json({ error: "Invalid resource update payload." });
      return;
    }
    const updated = updateReliefResourceOccupancy({
      id,
      occupied_count: parsed.data.occupied_count,
      status: parsed.data.status,
    });
    if (!updated) {
      res.status(404).json({ error: "Resource not found." });
      return;
    }
    realtimeBus.publish({
      type: "resource:updated",
      severity: updated.status === "Full" ? "high" : "info",
      title: `${updated.name} (${updated.status})`,
      detail: `Occupancy updated to ${updated.occupied_count}/${updated.total_capacity}.`,
    });
    res.json({ resource: updated, resources: listLiveReliefResources() });
  });

  // Live Rescue Unit Readiness Tracker (Human-Approved Assignments Only)
  app.get("/api/units", (_req, res) => {
    res.json({ units: listRescueUnits() });
  });

  app.patch("/api/units/:id", mutationRateLimiter, (req, res) => {
    const id = String(req.params.id || "").trim();
    const parsed = UpdateRescueUnitSchema.safeParse(req.body);
    if (!id || id.length > 64 || !parsed.success) {
      res.status(400).json({ error: "Invalid rescue unit update." });
      return;
    }
    const updated = updateRescueUnitStatus({
      id,
      status: parsed.data.status,
      assigned_incident_id: parsed.data.assigned_incident_id,
      assigned_location: parsed.data.assigned_location,
    });
    if (!updated) {
      res.status(404).json({ error: "Rescue unit not found." });
      return;
    }
    realtimeBus.publish({
      type: "unit:updated",
      severity: "info",
      title: `${updated.callsign} → ${updated.status}`,
      detail: updated.assigned_location
        ? `Human-approved staging for ${updated.assigned_location}.`
        : `Home base: ${updated.home_base}.`,
      incident_id: updated.assigned_incident_id ?? undefined,
    });
    res.json({ unit: updated, units: listRescueUnits() });
  });

  // List ranked incident clusters + queue stats
  app.get("/api/incidents", (req, res) => {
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
  app.post("/api/triage", triageRateLimiter, async (req, res) => {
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

      const existing = listIncidentClusters({ include_rejected: false }).map((c) => ({
        id: c.id,
        location: c.location,
        location_evidence: c.location_evidence,
        resources_needed: c.resources_needed,
        headline: c.headline,
        created_at: c.created_at,
        is_prank_or_spam: c.is_prank_or_spam,
      }));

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
  app.post("/api/webhooks/twilio-sms", triageRateLimiter, async (req, res) => {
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

    const existing = listIncidentClusters({ include_rejected: false }).map((c) => ({
      id: c.id,
      location: c.location,
      location_evidence: c.location_evidence,
      resources_needed: c.resources_needed,
      headline: c.headline,
      created_at: c.created_at,
      is_prank_or_spam: c.is_prank_or_spam,
    }));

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

  // Human Verification Workflow: Confirm / Edit / Reject
  app.patch("/api/incidents/:id/verify", mutationRateLimiter, (req, res) => {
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
  app.patch("/api/incidents/:id/approve-plan", mutationRateLimiter, (req, res) => {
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
  app.get("/api/metrics/intake-rate", (_req, res) => {
    res.json(getIntakeRate24h());
  });

  // NDMA / NDRF-formatted District Emergency Situation Report (SitRep)
  app.get("/api/sitrep", (_req, res) => {
    const clusters = listIncidentClusters({ include_rejected: true });
    const stats = computeQueueStats();
    const evalSummary = getLatestEvalSummary<EvalBenchmarkSummary>();
    const sitrep = buildCommandSitRep({ clusters, stats, evalSummary });
    res.json(sitrep);
  });

  // Reset queue back to clean Purba Medinipur seed scenario
  app.post("/api/incidents/reset", resetRateLimiter, (_req, res) => {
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

  // Simulate Night dataset endpoint
  app.get("/api/simulate/night", (_req, res) => {
    const filePath = path.resolve(process.cwd(), "data", "simulate-night.json");
    const messages = JSON.parse(fs.readFileSync(filePath, "utf8")) as SimulateNightMessage[];
    res.json({ messages });
  });

  // Trust & Evaluation benchmark endpoints (auto-upgrades cached runs to 100+ split benchmark)
  app.get("/api/eval/latest", async (_req, res) => {
    let summary = getLatestEvalSummary<EvalBenchmarkSummary>();
    if (!summary || !summary.confusion_matrix || summary.total_cases < 50) {
      summary = await runLabelledBenchmark("fallback", "heldout");
      saveEvalSummary(JSON.stringify(summary));
    }
    res.json(summary);
  });

  app.post("/api/eval/run", evalRateLimiter, async (req, res) => {
    const requestedMode = req.body?.mode === "gemini" && hasGeminiApiKey() ? "gemini" : "fallback";
    const splitRaw = req.body?.split;
    const split =
      splitRaw === "dev" || splitRaw === "heldout" || splitRaw === "all" ? splitRaw : "heldout";
    const summary = await runLabelledBenchmark(requestedMode, split);
    saveEvalSummary(JSON.stringify(summary));
    res.json(summary);
  });

  // OSM Tile Proxy with strict integer bounds validation (no SSRF) & caching
  app.get("/api/tiles/osm/:z/:x/:y", async (req, res) => {
    const z = Number.parseInt(req.params.z, 10);
    const x = Number.parseInt(req.params.x, 10);
    const y = Number.parseInt(req.params.y, 10);

    if (
      !Number.isInteger(z) ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      z < 0 ||
      z > 18 ||
      x < 0 ||
      y < 0 ||
      x >= 2 ** z ||
      y >= 2 ** z
    ) {
      res.status(400).send("Invalid tile coordinates");
      return;
    }

    const cacheKey = `${z}/${x}/${y}`;
    const cached = tileCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 60 * 12) {
      res.setHeader("Content-Type", cached.contentType);
      res.setHeader("Cache-Control", "public, max-age=43200");
      res.send(cached.data);
      return;
    }

    try {
      const upstreamUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
      const upstream = await fetch(upstreamUrl, {
        headers: {
          "User-Agent": "CrisisSense-Emergency-Triage-Prototype/1.0 (contact: ops@crisissense.local)",
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!upstream.ok) {
        res.status(502).send("Upstream tile unavailable");
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const contentType = upstream.headers.get("content-type") || "image/png";

      if (tileCache.size >= MAX_TILE_CACHE) {
        const oldestKey = tileCache.keys().next().value;
        if (oldestKey) tileCache.delete(oldestKey);
      }
      tileCache.set(cacheKey, { data: buffer, contentType, cachedAt: Date.now() });

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=43200");
      res.send(buffer);
    } catch {
      res.status(504).send("Tile fetch timeout");
    }
  });

  // Global Express error handler: clean JSON errors on malformed JSON payloads or unexpected errors (no stack leaks)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (
        err instanceof SyntaxError &&
        "status" in err &&
        (err as { status?: number }).status === 400
      ) {
        res.status(400).json({ error: "Malformed JSON request body." });
        return;
      }
      if (
        typeof err === "object" &&
        err !== null &&
        "type" in err &&
        (err as { type?: string }).type === "entity.too.large"
      ) {
        res.status(413).json({ error: "Request payload exceeds the 3MB safety limit." });
        return;
      }
      res.status(500).json({ error: "Internal server error." });
    }
  );

  return app;
}

async function startServer() {
  // Initialize SQLite database & seed data on boot
  getDb();

  const app = createApp();
  const httpServer = http.createServer(app);

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const disableHmr = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Always bind Vite 8's WS transport to the shared Express httpServer (port 3000/443)
        // so @vite/client never falls back to unreachable port 24678 even when HMR updates are disabled.
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`CrisisSense server running at http://0.0.0.0:${PORT}`);
  });
}

// Only auto-start when run directly (not when imported in tests)
const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  startServer().catch((err) => {
    console.error("Failed to start CrisisSense server:", err);
    process.exit(1);
  });
}
