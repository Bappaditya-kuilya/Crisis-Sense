import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server";
import { isMapEligibleIncident } from "../src/types/incident";
import { timingSafeTokenEquals } from "../src/server/operatorAuth";

async function startServer(options?: { isProd?: boolean; trustProxyHops?: number | boolean }) {
  const app = createApp(options);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind ephemeral port");
  }
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

test("Strict Human-Verification Map Gate: newly triaged reports stay unmapped until operator confirms, and reopen/reject removes pin", async () => {
  const { server, baseUrl } = await startServer();
  try {
    // 1. Reset to seed and verify NO needs_verification seed incident is mapped
    const resetRes = await fetch(`${baseUrl}/api/incidents/reset`, { method: "POST" });
    assert.equal(resetRes.status, 200);
    const resetBody = (await resetRes.json()) as {
      clusters: Array<{
        id: string;
        location: string | null;
        location_verified: boolean;
        verification_status:
          "needs_verification" | "confirmed" | "edited" | "rejected" | "resolved";
        lat: number | null;
        lng: number | null;
      }>;
      stats: { verified_map_pins: number; withheld_from_map: number };
    };

    for (const c of resetBody.clusters) {
      if (c.verification_status === "needs_verification") {
        assert.equal(
          c.location_verified,
          false,
          `Seeded unverified incident ${c.id} must NOT have location_verified=true`,
        );
        assert.equal(
          isMapEligibleIncident(c),
          false,
          `Seeded unverified incident ${c.id} must NOT be map-eligible`,
        );
      }
    }

    const pinsBefore = resetBody.stats.verified_map_pins;

    // 2. Triage a brand-new message with a known gazetteer location (Haldia Sector B)
    const triageRes = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          "Floodwater waist high near Haldia Sector B primary school, 6 residents stranded on terrace.",
        ],
        source_channel: "WhatsApp",
        force_fallback: true,
      }),
    });
    assert.equal(triageRes.status, 201);
    const triageBody = (await triageRes.json()) as {
      processed: Array<{
        id: string;
        location: string | null;
        location_verified: boolean;
        verification_status:
          "needs_verification" | "confirmed" | "edited" | "rejected" | "resolved";
        needs_human_verification: boolean;
        lat: number | null;
        lng: number | null;
      }>;
      stats: { verified_map_pins: number; withheld_from_map: number };
    };

    const created = triageBody.processed[0];
    assert.ok(created, "Expected created incident");
    assert.equal(created.verification_status, "needs_verification");
    assert.equal(created.needs_human_verification, true);
    assert.equal(
      created.location_verified,
      false,
      "Newly triaged AI report must NEVER auto-pin before human confirmation",
    );
    assert.equal(created.lat, null, "Coordinates must remain null until operator confirms");
    assert.equal(created.lng, null, "Coordinates must remain null until operator confirms");
    assert.equal(isMapEligibleIncident(created), false);
    assert.equal(
      triageBody.stats.verified_map_pins,
      pinsBefore,
      "verified_map_pins must NOT increase before human verification",
    );

    // 3. Operator confirms the incident -> now gazetteer coords resolve and pin appears
    const confirmRes = await fetch(
      `${baseUrl}/api/incidents/${encodeURIComponent(created.id)}/verify`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          note: "Confirmed Haldia Sector B flood via ward volunteer callback.",
        }),
      },
    );
    assert.equal(confirmRes.status, 200);
    const confirmBody = (await confirmRes.json()) as {
      cluster: typeof created;
      stats: { verified_map_pins: number };
    };
    assert.equal(confirmBody.cluster.verification_status, "confirmed");
    assert.equal(confirmBody.cluster.location_verified, true);
    assert.equal(typeof confirmBody.cluster.lat, "number");
    assert.equal(typeof confirmBody.cluster.lng, "number");
    assert.equal(isMapEligibleIncident(confirmBody.cluster), true);
    assert.equal(confirmBody.stats.verified_map_pins, pinsBefore + 1);

    // 4. Operator reopens -> pin is immediately withheld again
    const reopenRes = await fetch(
      `${baseUrl}/api/incidents/${encodeURIComponent(created.id)}/verify`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reopen", note: "Location discrepancy reported." }),
      },
    );
    assert.equal(reopenRes.status, 200);
    const reopenBody = (await reopenRes.json()) as {
      cluster: typeof created;
      stats: { verified_map_pins: number };
    };
    assert.equal(reopenBody.cluster.verification_status, "needs_verification");
    assert.equal(reopenBody.cluster.location_verified, false);
    assert.equal(reopenBody.cluster.lat, null);
    assert.equal(isMapEligibleIncident(reopenBody.cluster), false);
    assert.equal(reopenBody.stats.verified_map_pins, pinsBefore);
  } finally {
    server.close();
  }
});

test("Cloud Run single-hop trust proxy isolates distinct client buckets while blocking leftmost X-Forwarded-For spoofing", async () => {
  const { server, baseUrl } = await startServer({ isProd: true });
  try {
    // Client A sends 5 resets (exhausting 5/min bucket) even while rotating spoofed leftmost XFF IPs
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/incidents/reset`, {
        method: "POST",
        headers: { "X-Forwarded-For": `10.99.0.${i}, 198.51.100.10` },
      });
      assert.equal(res.status, 200, `Attempt ${i + 1} for Client A should pass`);
    }

    // 6th request from Client A with a brand-new spoofed leftmost IP MUST be rate-limited (429)
    const spoofedBlocked = await fetch(`${baseUrl}/api/incidents/reset`, {
      method: "POST",
      headers: { "X-Forwarded-For": "203.0.113.250, 198.51.100.10" },
    });
    assert.equal(
      spoofedBlocked.status,
      429,
      "Prepending spoofed X-Forwarded-For IPs must NOT bypass Cloud Run single-hop rate limiter",
    );

    // Distinct real Client B behind the same Cloud Run LB gets its own fresh bucket (200)
    const clientB = await fetch(`${baseUrl}/api/incidents/reset`, {
      method: "POST",
      headers: { "X-Forwarded-For": "198.51.100.20" },
    });
    assert.equal(
      clientB.status,
      200,
      "Distinct Cloud Run client IP must NOT share rate-limit bucket with Client A",
    );
  } finally {
    server.close();
  }
});

test("Optional OPERATOR_API_KEY guards operator write routes with constant-time auth while keeping citizen triage open", async () => {
  assert.equal(timingSafeTokenEquals("secret-key-123", "secret-key-123"), true);
  assert.equal(timingSafeTokenEquals("secret-key-123", "secret-key-124"), false);
  assert.equal(timingSafeTokenEquals("", "secret-key-123"), false);

  const prevKey = process.env.OPERATOR_API_KEY;
  process.env.OPERATOR_API_KEY = "test-control-room-secret-2026";
  const { server, baseUrl } = await startServer();

  try {
    // Citizen distress triage stays open without operator key
    const citizenRes = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: ["Need drinking water at Contai bus stand, 4 people stranded."],
        source_channel: "Citizen SOS",
        force_fallback: true,
      }),
    });
    assert.equal(citizenRes.status, 201);
    const citizenBody = (await citizenRes.json()) as { processed: Array<{ id: string }> };
    const incId = citizenBody.processed[0].id;

    // Unauthenticated operator write actions MUST be rejected with 401
    const unauthVerify = await fetch(
      `${baseUrl}/api/incidents/${encodeURIComponent(incId)}/verify`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm" }),
      },
    );
    assert.equal(unauthVerify.status, 401);

    const unauthReset = await fetch(`${baseUrl}/api/incidents/reset`, { method: "POST" });
    assert.equal(unauthReset.status, 401);

    const unauthAdvisory = await fetch(`${baseUrl}/api/advisories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_block: "Haldia",
        severity: "Amber Watch",
        title_en: "Waterlogging alert",
        body_en: "Avoid low-lying roads near sector crossing.",
      }),
    });
    assert.equal(unauthAdvisory.status, 401);

    // Wrong token MUST be rejected with 401
    const wrongKeyRes = await fetch(
      `${baseUrl}/api/incidents/${encodeURIComponent(incId)}/verify`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Operator-Key": "wrong-token",
        },
        body: JSON.stringify({ action: "confirm" }),
      },
    );
    assert.equal(wrongKeyRes.status, 401);

    // Valid X-Operator-Key succeeds (200)
    const validKeyRes = await fetch(
      `${baseUrl}/api/incidents/${encodeURIComponent(incId)}/verify`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Operator-Key": "test-control-room-secret-2026",
        },
        body: JSON.stringify({ action: "confirm" }),
      },
    );
    assert.equal(validKeyRes.status, 200);

    // Valid Authorization: Bearer also succeeds (200)
    const validBearerReset = await fetch(`${baseUrl}/api/incidents/reset`, {
      method: "POST",
      headers: { Authorization: "Bearer test-control-room-secret-2026" },
    });
    assert.equal(validBearerReset.status, 200);
  } finally {
    if (prevKey === undefined) delete process.env.OPERATOR_API_KEY;
    else process.env.OPERATOR_API_KEY = prevKey;
    server.close();
  }
});
