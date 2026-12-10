import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server";
import {
  CHAT_PERSONAS,
  buildOperationalContextBlock,
  buildSystemInstruction,
  classifyGeminiChatError,
  toGeminiChatHistory,
} from "../src/server/commandChat";
import {
  computeQueueStats,
  listIncidentClusters,
  listLiveReliefResources,
  listPublicAdvisories,
  listRescueUnits,
} from "../src/server/db";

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

test("Command Chat: personas configure distinct roles, system instructions, and approved Gemini models", () => {
  assert.equal(CHAT_PERSONAS.command_advisor.defaultModel, "gemini-4-hydrogen");
  assert.equal(CHAT_PERSONAS.advisory_drafter.defaultModel, "gemini-4-hydrogen");
  assert.equal(CHAT_PERSONAS.rapid_field_guide.defaultModel, "gemini-3.5-flash-lite");

  const sys = buildSystemInstruction("command_advisor", "LIVE SNAPSHOT: 2 Critical");
  assert.match(sys, /SUGGESTION-ONLY/i);
  assert.match(sys, /NEVER claim that a rescue unit or boat has been auto-dispatched/i);
  assert.match(sys, /LIVE SNAPSHOT: 2 Critical/);
});

test("Command Chat: operational context builder grounds incidents, unlocated gates, and open shelters", () => {
  const { promptBlock, summary } = buildOperationalContextBlock({
    clusters: listIncidentClusters({ include_rejected: false }),
    stats: computeQueueStats(),
    resources: listLiveReliefResources(),
    units: listRescueUnits(),
    advisories: listPublicAdvisories(true),
    weather: null,
  });

  assert.ok(summary.active_incidents > 0);
  assert.ok(summary.open_shelters > 0);
  assert.match(promptBlock, /LIVE CRISISSENSE OPERATIONAL SNAPSHOT/);
  assert.match(promptBlock, /Relief Hospitals, Shelters & Supply Depots/);
  assert.match(promptBlock, /Rescue Unit Readiness/);
});

test("Command Chat: history sanitizer masks PII/XSS in user turns and caps length at 24", () => {
  const longHistory = Array.from({ length: 30 }, (_, i) => ({
    role: (i % 2 === 0 ? "user" : "model") as "user" | "model",
    text: i === 28 ? "Call +919000012345 <script>alert(1)</script> at Haldia" : `Turn ${i}`,
  }));

  const normalized = toGeminiChatHistory(longHistory);
  assert.equal(normalized.length, 24);
  const sanitizedTurn = normalized[22]?.parts?.[0]?.text ?? "";
  assert.equal(sanitizedTurn.includes("9000012345"), false);
  assert.equal(sanitizedTurn.includes("<script>"), false);
  assert.match(sanitizedTurn, /Haldia/);
});

test("Command Chat: error classifier maps 403, 429, and 404 Gemini errors cleanly", () => {
  assert.equal(classifyGeminiChatError(new Error("403 PERMISSION_DENIED")).status, 403);
  assert.equal(classifyGeminiChatError(new Error("429 RESOURCE_EXHAUSTED")).status, 429);
  assert.equal(classifyGeminiChatError(new Error("404 NOT_FOUND")).status, 404);
  assert.equal(classifyGeminiChatError(new Error("upstream socket reset")).status, 502);
});

test("Express Chat API: GET /api/chat/personas returns 3 configured specialist roles", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/chat/personas`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(Array.isArray(data.personas), true);
    assert.equal(data.personas.length, 3);
    assert.equal(typeof data.gemini_connected, "boolean");
  } finally {
    server.close();
  }
});

test("Express Chat API: POST /api/chat and /api/chat/stream reject invalid or deprecated model payloads with 400 and rate-limit headers", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const emptyMsg = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "   " }),
    });
    assert.equal(emptyMsg.status, 400);
    assert.equal(emptyMsg.headers.get("x-ratelimit-limit"), "30");

    const deprecatedModel = await fetch(`${baseUrl}/api/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Summarize active incidents",
        model: "gemini-1.5-flash",
      }),
    });
    assert.equal(deprecatedModel.status, 400);
  } finally {
    server.close();
  }
});
