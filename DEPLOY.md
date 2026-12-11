# Deploying CrisisSense

CrisisSense is a full-stack container app: one Express server serves the API
(`/api/*`, SSE at `/api/events/stream`) and the built frontend, with state in a
local SQLite file (`/app/data/crisissense.sqlite`). It therefore needs a
container host with a persistent disk — Vercel/Netlify serverless hosting does
not work for the whole app (ephemeral filesystem, function timeouts, no
long-lived SSE).

Environment variables:

| Variable                   | Required    | When                                |
| -------------------------- | ----------- | ----------------------------------- |
| `GEMINI_API_KEY`           | Yes         | Runtime (server-side Gemini triage) |
| `VITE_GOOGLE_MAPS_API_KEY` | For maps UI | Build time (baked into frontend)    |
| `OPERATOR_API_KEY`         | Optional    | Runtime (operator write guard)      |

## Option A — Fly.io (recommended, keeps SQLite persistent)

```bash
fly apps create crisissense-v2
fly volumes create crisissense_data --region sin --size 1
fly secrets set GEMINI_API_KEY=<your-key>
fly deploy --build-arg VITE_GOOGLE_MAPS_API_KEY=<your-key>
```

Live URL: `https://crisissense-v2.fly.dev` (config: `fly.toml`).

## Option B — Render Blueprint

1. Run `render login` (or sign in at dashboard.render.com).
2. Dashboard → **New → Blueprint** → select this repo → set `GEMINI_API_KEY`
   and `VITE_GOOGLE_MAPS_API_KEY` when prompted.

Live URL: `https://crisissense-v2.onrender.com` (config: `render.yaml`).

## Option C — Google Cloud Run

```bash
docker build --build-arg VITE_GOOGLE_MAPS_API_KEY=<your-key> \
  -t asia-southeast1-docker.pkg.dev/<PROJECT>/crisissense/crisissense-v2 .
docker push asia-southeast1-docker.pkg.dev/<PROJECT>/crisissense/crisissense-v2
gcloud run deploy crisissense-v2 \
  --image asia-southeast1-docker.pkg.dev/<PROJECT>/crisissense/crisissense-v2 \
  --region asia-southeast1 --port 3000 --allow-unauthenticated \
  --min-instances=1 --max-instances=1 \
  --set-env-vars NODE_ENV=production,GEMINI_API_KEY=<your-key>
```

Note: Cloud Run's local filesystem is ephemeral across revisions, so SQLite
state resets on redeploy (seed/demo data is recreated automatically). For
durable state use Fly.io/Render disks, or mount the data dir on GCS/FUSE.

## Option D — Any Docker host / VPS

```bash
docker build --build-arg VITE_GOOGLE_MAPS_API_KEY=<your-key> -t crisissense .
docker run -d -p 3000:3000 \
  -e GEMINI_API_KEY=<your-key> -e NODE_ENV=production \
  -v crisissense-data:/app/data crisissense
```

Health check: `GET /api/ready`.
