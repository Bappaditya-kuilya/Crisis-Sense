import express, { type RequestHandler } from "express";
import {
  CreateAdvisorySchema,
  ToggleAdvisorySchema,
  UpdateRescueUnitSchema,
  UpdateResourceSchema,
} from "../../types/incident.ts";
import {
  createPublicAdvisory,
  listLiveReliefResources,
  listPublicAdvisories,
  listRescueUnits,
  togglePublicAdvisory,
  updateReliefResourceOccupancy,
  updateRescueUnitStatus,
} from "../db.ts";
import { realtimeBus } from "../realtimeBus.ts";
import { getCoastalWeatherSnapshot } from "../weatherProxy.ts";
import { runSecurityGuard } from "../security.ts";

// Bounded in-memory tile cache for OSM proxy
const tileCache = new Map<string, { data: Buffer; contentType: string; cachedAt: number }>();
const MAX_TILE_CACHE = 300;

export interface OperationsRouteDeps {
  mutationRateLimiter: RequestHandler;
  operatorWriteGuard: RequestHandler;
}

export function createOperationsRouter({
  mutationRateLimiter,
  operatorWriteGuard,
}: OperationsRouteDeps): express.Router {
  const router = express.Router();

  // Cached coastal meteorological proxy (Open-Meteo + coastal fallback)
  router.get("/api/weather/coastal", async (_req, res) => {
    const weather = await getCoastalWeatherSnapshot();
    res.json(weather);
  });

  // Multilingual Public Advisories & Evacuation Alerts
  router.get("/api/advisories", (req, res) => {
    const activeOnly = req.query.active === "true";
    res.json({ advisories: listPublicAdvisories(activeOnly) });
  });

  router.post("/api/advisories", mutationRateLimiter, operatorWriteGuard, (req, res) => {
    const parsed = CreateAdvisorySchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "Invalid advisory payload.", details: parsed.error.flatten() });
      return;
    }
    const cleanTitle = runSecurityGuard(parsed.data.title_en).sanitized_text;
    const cleanBody = runSecurityGuard(parsed.data.body_en).sanitized_text;
    const created = createPublicAdvisory({
      ...parsed.data,
      title_en: cleanTitle,
      body_en: cleanBody,
      title_hi: parsed.data.title_hi
        ? runSecurityGuard(parsed.data.title_hi).sanitized_text
        : undefined,
      title_bn: parsed.data.title_bn
        ? runSecurityGuard(parsed.data.title_bn).sanitized_text
        : undefined,
      body_hi: parsed.data.body_hi
        ? runSecurityGuard(parsed.data.body_hi).sanitized_text
        : undefined,
      body_bn: parsed.data.body_bn
        ? runSecurityGuard(parsed.data.body_bn).sanitized_text
        : undefined,
    });
    realtimeBus.publish({
      type: "advisory:published",
      severity: created.severity === "Red Evacuation" ? "critical" : "high",
      title: `${created.severity} · ${created.target_block}`,
      detail: created.title_en,
    });
    res.status(201).json({ advisory: created, advisories: listPublicAdvisories(false) });
  });

  router.patch("/api/advisories/:id", mutationRateLimiter, operatorWriteGuard, (req, res) => {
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
      title: updated.active
        ? `Advisory Re-Activated · ${updated.target_block}`
        : `Advisory Cleared · ${updated.target_block}`,
      detail: updated.title_en,
    });
    res.json({ advisory: updated, advisories: listPublicAdvisories(false) });
  });

  // Live Emergency Relief Resources (Hospitals, Flood Shelters, Supply Stations)
  router.get("/api/resources", (_req, res) => {
    res.json({ resources: listLiveReliefResources() });
  });

  router.patch("/api/resources/:id", mutationRateLimiter, operatorWriteGuard, (req, res) => {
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
  router.get("/api/units", (_req, res) => {
    res.json({ units: listRescueUnits() });
  });

  router.patch("/api/units/:id", mutationRateLimiter, operatorWriteGuard, (req, res) => {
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

  // OSM Tile Proxy with strict integer bounds validation & caching
  router.get("/api/tiles/osm/:z/:x/:y", async (req, res) => {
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
          "User-Agent":
            "CrisisSense-Emergency-Triage-Prototype/2.2 (contact: ops@crisissense.local)",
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

  return router;
}
