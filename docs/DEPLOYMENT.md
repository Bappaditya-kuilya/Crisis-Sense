# CrisisSense Deployment & Operations Runbook

## 1. Environment Variables & Verified Gemini Model Defaults

Configure `.env` (see `.env.example` — never commit real secrets):

| Variable                   | Default                       | Purpose                                                                                                   |
| -------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`           | _(unset -> offline fallback)_ | Server-only Google Gemini API key. Never exposed to the Vite browser bundle.                              |
| `GEMINI_MODEL`             | `gemini-4-hydrogen`           | Primary model for triage, vision hazard inspection, Maps Grounding, and Command Chat.                     |
| `GEMINI_FAST_MODEL`        | `gemini-3.5-flash-lite`       | Low-latency model for Rapid Field Guide chat persona.                                                     |
| `PORT`                     | `3000`                        | Express HTTP listener port (required by Cloud Run).                                                       |
| `CRISIS_DB_PATH`           | `./data/crisissense.db`       | SQLite WAL database path (automatically falls back to `/tmp/crisissense.db` on read-only filesystems).    |
| `VITE_GOOGLE_MAPS_API_KEY` | _(optional)_                  | Browser-restricted Google Maps JS key; falls back to offline OSM Leaflet tiles when absent or over quota. |

### Model Verification Notes

- Default model is `gemini-4-hydrogen` (`GEMINI_MODEL`) with `gemini-3.5-flash-lite` (`GEMINI_FAST_MODEL`) for low-latency field guidance.
- Both `gemini-4-hydrogen` and `gemini-3.5-flash-lite` can be overridden via environment variables without code changes.
- Deprecated legacy aliases (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-2.5-*`, `gemini-pro`) are rejected by `getGeminiModel()` in `src/server/geminiClient.ts` and fall back to `gemini-4-hydrogen`.

## 2. Cloud Run Deployment & Ephemeral SQLite Note

> **Important Persistence Note:** CrisisSense uses local SQLite (`better-sqlite3` in WAL mode) for zero-dependency single-node operation. On Google Cloud Run, the container filesystem is **ephemeral**—state resets whenever a revision restarts or redeploys. For judge demos, pin `--min-instances=1 --max-instances=1` so the demo instance stays warm across idle periods and avoids split-brain writes across replicas.

### Keyless CI/CD via Workload Identity Federation (`.github/workflows/deploy-cloudrun.yml`)

Pushes to `main` automatically deploy to Cloud Run when the following repository variables are set (no static JSON service-account keys required):

- `WIF_PROVIDER` (e.g. `projects/123456/locations/global/workloadIdentityPools/github/providers/repo`)
- `WIF_SERVICE_ACCOUNT` (e.g. `crisissense-deployer@<project>.iam.gserviceaccount.com`)
- `GCP_PROJECT_ID`
- Optional: `CLOUD_RUN_SERVICE` (default `crisissense`), `GCP_REGION` (default `asia-southeast1`), `GEMINI_MODEL`

### Manual Cloud Run Deploy Command

```bash
gcloud run deploy crisissense \
  --source . \
  --region asia-southeast1 \
  --port 3000 \
  --min-instances 1 \
  --max-instances 1 \
  --memory 1Gi \
  --cpu 1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,GEMINI_MODEL=gemini-4-hydrogen,GEMINI_FAST_MODEL=gemini-3.5-flash-lite
```

## 3. Firebase Config Security Verification

`firebase-applet-config.json` (used solely for optional operator Google Sign-In & Firestore audit mirroring) has been audited and contains **only public Firebase Web SDK identifiers** (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, `firestoreDatabaseId`). It contains **zero** service-account private keys or backend secrets, and `.github/workflows/ci.yml` enforces a CI secret-hygiene check on every push and PR.

## 4. Operational Readiness, Probes & Graceful Shutdown

- **Readiness Probe (`GET /api/ready`):** Executes a live `SELECT 1` SQLite connectivity check and returns `200 { status: "ready", db: "ok", uptime_s, realtime_clients }` (or `503` if storage is unavailable).
- **Liveness & Pipeline Status (`GET /api/health`):** Returns Prompt Registry (`v2.3.0`), active Gemini models, circuit-breaker snapshot, and LRU cache telemetry.
- **Container Healthcheck:** `Dockerfile` runs a built-in `HEALTHCHECK` against `http://127.0.0.1:${PORT}/api/ready` every 30s as non-root `USER node`.
- **PII-Free Structured Request Logging & Correlation IDs:** Every request receives an `X-Request-Id` header and emits single-line JSON metadata (`ts`, `level`, `request_id`, `method`, `path`, `status`, `duration_ms`) without logging request bodies, query strings, or citizen PII.
- **Graceful Shutdown:** `SIGTERM` and `SIGINT` handlers drain active SSE clients (`realtimeBus.closeAll()`), close the HTTP listener, and checkpoint/close the SQLite WAL cleanly (`closeDb()`).
