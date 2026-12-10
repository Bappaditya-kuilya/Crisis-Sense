import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server";

async function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind ephemeral port");
  }
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

test("Express API: /api/health returns CSP, hardened headers, no x-powered-by, and prompt_registry", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-powered-by"), null, "x-powered-by must be disabled");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-permitted-cross-domain-policies"), "none");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(res.headers.get("permissions-policy") ?? "", /microphone=\(self\)/);
    const csp = res.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(
      /frame-ancestors/.test(csp),
      false,
      "CSP must remain compatible with AI Studio preview iframe",
    );

    const body = await res.json();
    assert.equal(body.brand, "CrisisSense");
    assert.equal(body.prompt_version, "v2.3.0");
    assert.ok(body.active_model);
    assert.ok(body.prompt_registry);
    assert.ok(Array.isArray(body.prompt_registry.modules));
    assert.ok(body.prompt_registry.modules.length >= 7);
    assert.ok(body.circuit_breaker);
    assert.ok(body.triage_cache);
  } finally {
    server.close();
  }
});

test("Express API: /api/triage rejects invalid payloads with 400 and exposes rate-limit headers", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [] }),
    });
    assert.equal(res.status, 400);
    assert.ok(res.headers.get("x-ratelimit-limit"));
    assert.ok(res.headers.get("x-ratelimit-remaining"));
  } finally {
    server.close();
  }
});

test("Express API: /api/incidents/:id/verify enforces Zod validation (400) and missing ID (404) with rate limits", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const badAction = await fetch(`${baseUrl}/api/incidents/inc-nonexistent/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "auto_dispatch_now" }),
    });
    assert.equal(badAction.status, 400);
    assert.equal(badAction.headers.get("x-ratelimit-limit"), "60");

    const missingId = await fetch(`${baseUrl}/api/incidents/inc-does-not-exist-999/verify`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm" }),
    });
    assert.equal(missingId.status, 404);
  } finally {
    server.close();
  }
});

test("Express API: /api/advisories strips XSS payloads and validates bad inputs", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const invalidRes = await fetch(`${baseUrl}/api/advisories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_block: "", severity: "Invalid" }),
    });
    assert.equal(invalidRes.status, 400);

    const xssRes = await fetch(`${baseUrl}/api/advisories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_block: "Contai Block I",
        severity: "Orange Warning",
        title_en: "<script>alert(1)</script>Embankment water rising",
        body_en: "Move to nearest school shelter <img src=x onerror=alert(1)> immediately.",
      }),
    });
    assert.equal(xssRes.status, 201);
    const data = await xssRes.json();
    assert.equal(/<script/i.test(data.advisory.title_en), false);
    assert.equal(/onerror=/i.test(data.advisory.body_en), false);
    assert.match(data.advisory.title_en, /Embankment water rising/);

    // Clean up test advisory by toggling inactive
    await fetch(`${baseUrl}/api/advisories/${encodeURIComponent(data.advisory.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    });
  } finally {
    server.close();
  }
});

test("Express API: /api/tiles/osm rejects invalid/out-of-bounds tile coordinates with 400", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const [negRes, hugeZoomRes] = await Promise.all([
      fetch(`${baseUrl}/api/tiles/osm/9/-1/5`),
      fetch(`${baseUrl}/api/tiles/osm/99/1/1`),
    ]);
    assert.equal(negRes.status, 400);
    assert.equal(hugeZoomRes.status, 400);
  } finally {
    server.close();
  }
});

test("Express API: /api/incidents/reset enforces strict 5/min rate limit", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/incidents/reset`, { method: "POST" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-ratelimit-limit"), "5");
  } finally {
    server.close();
  }
});

test("Express API: /api/sitrep and /api/metrics/intake-rate return structured operational payloads", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const [sitrepRes, rateRes] = await Promise.all([
      fetch(`${baseUrl}/api/sitrep`),
      fetch(`${baseUrl}/api/metrics/intake-rate`),
    ]);

    assert.equal(sitrepRes.status, 200);
    const sitrep = await sitrepRes.json();
    assert.equal(typeof sitrep.markdown, "string");
    assert.match(sitrep.markdown, /SUGGESTION-ONLY/i);

    assert.equal(rateRes.status, 200);
    const rate = await rateRes.json();
    assert.equal(rate.points.length, 24);
  } finally {
    server.close();
  }
});
