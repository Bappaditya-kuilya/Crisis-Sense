import "dotenv/config";
import crypto from "crypto";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { closeDb, getDb } from "./src/server/db.ts";
import { createRateLimiter } from "./src/server/rateLimiter.ts";
import { realtimeBus } from "./src/server/realtimeBus.ts";
import { createHealthAndEvalRouter } from "./src/server/routes/healthAndEvalRoutes.ts";
import { createTriageRouter } from "./src/server/routes/triageRoutes.ts";
import { createOperationsRouter } from "./src/server/routes/operationsRoutes.ts";
import { createChatAndMapsRouter } from "./src/server/routes/chatAndMapsRoutes.ts";

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";
const IS_TEST = process.env.NODE_ENV === "test" || process.argv.some((a) => a.includes(".test."));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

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

  // Mount domain-scoped route modules
  app.use(createHealthAndEvalRouter({ evalRateLimiter }));
  app.use(
    createTriageRouter({
      triageRateLimiter,
      mutationRateLimiter,
      resetRateLimiter,
    })
  );
  app.use(createOperationsRouter({ mutationRateLimiter }));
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
