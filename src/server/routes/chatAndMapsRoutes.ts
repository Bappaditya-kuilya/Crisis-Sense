import express, { type RequestHandler } from "express";
import { CommandChatRequestSchema, MapsGroundingRequestSchema } from "../../types/incident.ts";
import {
  computeQueueStats,
  listIncidentClusters,
  listLiveReliefResources,
  listPublicAdvisories,
  listRescueUnits,
} from "../db.ts";
import { hasGeminiApiKey } from "../geminiClient.ts";
import { getCoastalWeatherSnapshot } from "../weatherProxy.ts";
import { runGoogleMapsGrounding } from "../mapsGrounding.ts";
import {
  CHAT_PERSONAS,
  classifyGeminiChatError,
  runCommandChatTurn,
  streamCommandChatTurn,
} from "../commandChat.ts";

export interface ChatAndMapsRouteDeps {
  mapsGroundingRateLimiter: RequestHandler;
  chatRateLimiter: RequestHandler;
}

export function createChatAndMapsRouter({
  mapsGroundingRateLimiter,
  chatRateLimiter,
}: ChatAndMapsRouteDeps): express.Router {
  const router = express.Router();

  // Live Google Maps Grounding via Gemini (tools: [{ googleMaps: {} }])
  router.post("/api/maps/grounding", mapsGroundingRateLimiter, async (req, res) => {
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
  router.get("/api/chat/personas", (_req, res) => {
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

  router.post("/api/chat", chatRateLimiter, async (req, res) => {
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
          ? (err as { status: number }).status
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

  router.post("/api/chat/stream", chatRateLimiter, async (req, res) => {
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

  return router;
}
