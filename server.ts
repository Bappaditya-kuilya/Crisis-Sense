import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { closeDb, getDb } from "./src/server/db.ts";
import { buildCspHeader, generateCspNonce, injectNonceIntoHtml } from "./src/server/csp.ts";
import { createOperatorWriteGuard } from "./src/server/operatorAuth.ts";
import { createRateLimiter } from "./src/server/rateLimiter.ts";
import { realtimeBus } from "./src/server/realtimeBus.ts";
import { createHealthAndEvalRouter } from "./src/server/routes/healthAndEvalRoutes.ts";
import { createTriageRouter } from "./src/server/routes/triageRoutes.ts";
import { createOperationsRouter } from "./src/server/routes/operationsRoutes.ts";
import { createChatAndMapsRouter } from "./src/server/routes/chatAndMapsRoutes.ts";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";
const IS_TEST = process.env.NODE_ENV === "test" || process.argv.some((a) => a.includes(".test."));

export function createApp(options: { isProd?: boolean; trustProxyHops?: number | boolean } = {}) {
  const isProd = options.isProd ?? IS_PROD;
  const app = express();
  app.disable("x-powered-by");

  // Trust exactly 1 reverse-proxy hop in production (Cloud Run / GCP HTTPS Load Balancer)
  // or when TRUST_PROXY=1 so per-client rate-limit buckets separate real users while
  // still blocking client-prepended X-Forwarded-For spoofing.
  const trustProxy =
    options.trustProxyHops !== undefined
      ? options.trustProxyHops
      : isProd || process.env.TRUST_PROXY === "1"
        ? 1
        : false;
  app.set("trust proxy", trustProxy);

  app.use(express.json({ limit: "3mb" }));
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));

  // Request correlation ID & PII-free structured JSON access log for API routes
  app.use((req, res, next) => {
    const incomingId = req.header("x-request-id");
    const requestId =
      incomingId && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
        ? incomingId
        : crypto.randomUUID().slice(0, 12);

    res.setHeader("X-Request-Id", requestId);
    const startedAt = Date.now();

    if (!IS_TEST && req.path.startsWith("/api/")) {
      res.on("finish", () => {
        // Log only metadata (method, path without query, status, duration) — never bodies or PII
        const record = {
          ts: new Date().toISOString(),
          level: res.statusCode >= 500 ? "error" : "info",
          request_id: requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          duration_ms: Date.now() - startedAt,
        };
        process.stdout.write(`${JSON.stringify(record)}\n`);
      });
    }

    next();
  });

  // Hardened security headers with per-request cryptographic nonce + 'strict-dynamic' in production
  // (zero 'unsafe-inline' in production script-src; preserves preview iframe compatibility).
  app.use((_req, res, next) => {
    const nonce = generateCspNonce();
    res.locals.cspNonce = nonce;
    res.setHeader("Content-Security-Policy", buildCspHeader({ isProd, nonce }));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    // strict-origin-when-cross-origin preserves origin for HTTP-referrer-restricted Google Maps API keys while hiding paths/queries
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=(self)");
    next();
  });

  // Scoped sliding-window rate limiters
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

  const operatorWriteGuard = createOperatorWriteGuard();

  // Mount domain-scoped route modules
  app.use(createHealthAndEvalRouter({ evalRateLimiter }));
  app.use(
    createTriageRouter({
      triageRateLimiter,
      mutationRateLimiter,
      resetRateLimiter,
      operatorWriteGuard,
    })
  );
  app.use(createOperationsRouter({ mutationRateLimiter, operatorWriteGuard }));
  app.use(
    createChatAndMapsRouter({
      mapsGroundingRateLimiter,
      chatRateLimiter,
    })
  );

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
    const indexHtmlPath = path.join(distDir, "index.html");
    const cachedIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, "utf8")
      : null;

    // Serve static assets without auto-serving index.html so every HTML response gets a fresh CSP nonce
    app.use(express.static(distDir, { index: false }));
    app.get("*", (_req, res) => {
      const nonce = typeof res.locals.cspNonce === "string" ? res.locals.cspNonce : generateCspNonce();
      const rawHtml = cachedIndexHtml ?? fs.readFileSync(indexHtmlPath, "utf8");
      res.setHeader("Cache-Control", "no-store");
      res.type("text/html; charset=utf-8").send(injectNonceIntoHtml(rawHtml, nonce));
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
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        event: "server_started",
        url: `http://0.0.0.0:${PORT}`,
        env: IS_PROD ? "production" : "development",
      })
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        event: "shutdown_initiated",
        signal,
      })
    );
    realtimeBus.closeAll();
    const forceTimer = setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 5_000);
    forceTimer.unref?.();

    httpServer.close(() => {
      closeDb();
      clearTimeout(forceTimer);
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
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
