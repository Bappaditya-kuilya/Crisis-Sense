import express, { type RequestHandler } from "express";
import fs from "fs";
import path from "path";
import type { EvalBenchmarkSummary, SimulateNightMessage } from "../../types/incident.ts";
import { checkDbHealth, getLatestEvalSummary, saveEvalSummary } from "../db.ts";
import { geminiCircuitBreaker } from "../circuitBreaker.ts";
import { getTriageCacheStats } from "../orchestrator.ts";
import { getGeminiFastModel, getGeminiModel, hasGeminiApiKey } from "../geminiClient.ts";
import { runLabelledBenchmark } from "../evaluator.ts";
import { PROMPT_VERSION } from "../prompts/v1/extractor.ts";
import { ACTIVE_PROMPT_RELEASE, PROMPT_REGISTRY } from "../prompts/registry.ts";
import { realtimeBus } from "../realtimeBus.ts";

export interface HealthAndEvalRouteDeps {
  evalRateLimiter: RequestHandler;
}

export function createHealthAndEvalRouter({
  evalRateLimiter,
}: HealthAndEvalRouteDeps): express.Router {
  const router = express.Router();

  // Explicit crawler & AI evaluator discovery files (served as text/plain before SPA fallback)
  router.get("/robots.txt", (_req, res) => {
    const robotsPath = path.resolve(process.cwd(), "public", "robots.txt");
    if (fs.existsSync(robotsPath)) {
      res.type("text/plain; charset=utf-8").sendFile(robotsPath);
      return;
    }
    res.type("text/plain; charset=utf-8").send("User-agent: *\nAllow: /\n");
  });

  router.get("/llms.txt", (_req, res) => {
    const llmsPath = path.resolve(process.cwd(), "public", "llms.txt");
    if (fs.existsSync(llmsPath)) {
      res.type("text/plain; charset=utf-8").sendFile(llmsPath);
      return;
    }
    res.status(404).type("text/plain; charset=utf-8").send("Not found");
  });

  // Liveness + AI pipeline, prompt registry, circuit breaker & cache status
  router.get("/api/health", (_req, res) => {
    const geminiConnected = hasGeminiApiKey();
    res.json({
      status: "ok",
      brand: "CrisisSense",
      version: "2.2.0",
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

  // Readiness probe for container orchestrators & Cloud Run (verifies live SQLite connectivity)
  router.get("/api/ready", (_req, res) => {
    const dbReady = checkDbHealth();
    if (!dbReady) {
      res.status(503).json({
        status: "not_ready",
        db: "error",
        uptime_s: Math.floor(process.uptime()),
      });
      return;
    }
    res.json({
      status: "ready",
      db: "ok",
      uptime_s: Math.floor(process.uptime()),
      realtime_clients: realtimeBus.getClientCount(),
    });
  });

  // Real-time Server-Sent Events stream with concurrent connection cap
  router.get("/api/events/stream", (req, res) => {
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

  // Simulate Night dataset endpoint
  router.get("/api/simulate/night", (_req, res) => {
    const filePath = path.resolve(process.cwd(), "data", "simulate-night.json");
    const messages = JSON.parse(fs.readFileSync(filePath, "utf8")) as SimulateNightMessage[];
    res.json({ messages });
  });

  // Trust & Evaluation benchmark endpoints (auto-upgrades cached runs to held-out benchmark)
  router.get("/api/eval/latest", async (_req, res) => {
    let summary = getLatestEvalSummary<EvalBenchmarkSummary>();
    if (!summary || !summary.confusion_matrix || summary.total_cases < 50) {
      summary = await runLabelledBenchmark("fallback", "heldout");
      saveEvalSummary(JSON.stringify(summary));
    }
    res.json(summary);
  });

  router.post("/api/eval/run", evalRateLimiter, async (req, res) => {
    const requestedMode = req.body?.mode === "gemini" && hasGeminiApiKey() ? "gemini" : "fallback";
    const splitRaw = req.body?.split;
    const split =
      splitRaw === "dev" || splitRaw === "heldout" || splitRaw === "all" ? splitRaw : "heldout";
    const summary = await runLabelledBenchmark(requestedMode, split);
    saveEvalSummary(JSON.stringify(summary));
    res.json(summary);
  });

  return router;
}
