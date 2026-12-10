import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server";
import {
  OFFLINE_SMS_PRESETS,
  maskPhoneNumber,
  calculateSmsSegments,
  parseOfflineSmsPayload,
  escapeXmlText,
  buildTwilioTwimlReceipt,
} from "../src/utils/smsGateway";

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

test("SMS Parser: parses structured compact keypad SMS with command, location, count, injury, and needs", () => {
  const preset = OFFLINE_SMS_PRESETS[0];
  const parsed = parseOfflineSmsPayload({
    body: preset.body,
    from: preset.sender,
  });

  assert.equal(parsed.is_structured_code, true);
  assert.equal(parsed.detected_command, "SOS");
  assert.ok(parsed.parsed_location && /Haldia/i.test(parsed.parsed_location));
  assert.equal(parsed.parsed_people_count, 6);
  assert.equal(parsed.parsed_injury, true);
  assert.ok(parsed.parsed_needs.includes("Rescue Boat"));
  assert.ok(parsed.parsed_needs.includes("Medical Ambulance"));
  assert.equal(parsed.encoding, "GSM-7");
  assert.equal(parsed.sms_segments, 1);
  assert.equal(parsed.masked_sender, "+91 ••••• ••345");
  assert.equal(parsed.masked_sender.includes("9000012"), false);
});

test("SMS Parser: parses Romanized Bengali natural SMS and preserves coastal location without structured tags", () => {
  const parsed = parseOfflineSmsPayload({
    body: "Contai bus stand er kache 5 jon chhad e atke achi jol barche boat pathan",
    from: "+919434088192",
  });

  assert.equal(parsed.is_structured_code, false);
  assert.equal(parsed.detected_command, null);
  assert.ok(parsed.parsed_location && /Contai/i.test(parsed.parsed_location));
  assert.equal(parsed.parsed_people_count, 5);
  assert.ok(parsed.parsed_needs.includes("Rescue Boat"));
  assert.equal(parsed.encoding, "GSM-7");
});

test("SMS Parser: never fabricates a location when an offline SMS contains no place name", () => {
  const parsed = parseOfflineSmsPayload({
    body: "SOS P:3 INJ:Y roof collapsing need rescue fast battery 2%",
    from: "+917003199841",
  });

  assert.equal(parsed.is_structured_code, true);
  assert.equal(parsed.detected_command, "SOS");
  assert.equal(parsed.parsed_location, null);
  assert.equal(parsed.parsed_people_count, 3);
  assert.equal(parsed.parsed_injury, true);
  assert.equal(parsed.normalized_message.includes("Haldia"), false);
  assert.equal(parsed.normalized_message.includes("Digha"), false);
});

test("SMS Segments & Phone Masking: detects UCS-2 for Devanagari/Bengali scripts and masks raw numbers", () => {
  const gsmSingle = calculateSmsSegments("SOS HALDIA P:4 NEED:BOAT");
  assert.equal(gsmSingle.encoding, "GSM-7");
  assert.equal(gsmSingle.sms_segments, 1);

  const gsmMulti = calculateSmsSegments("A".repeat(170));
  assert.equal(gsmMulti.encoding, "GSM-7");
  assert.equal(gsmMulti.sms_segments, 2);

  const ucs2 = calculateSmsSegments("হলদিয়া জল ঢুকছে নৌকা পাঠান তাড়াতাড়ি ".repeat(3));
  assert.equal(ucs2.encoding, "UCS-2");
  assert.ok(ucs2.sms_segments >= 2);

  assert.equal(maskPhoneNumber("+91 90000-12345"), "+91 ••••• ••345");
  assert.equal(maskPhoneNumber("+14155550199"), "+1 ••••• ••199");
  assert.equal(maskPhoneNumber("12"), "+91 ••••• •••••");
});

test("TwiML Generator: escapes XML special characters to prevent XML injection", () => {
  assert.equal(escapeXmlText(`<script>&"'>`), "&lt;script&gt;&amp;&quot;&apos;&gt;");

  const twiml = buildTwilioTwimlReceipt({
    refId: "inc-99887766",
    urgency: "Critical",
    location: `Haldia <Dock> & "Zone"`,
    needsVerification: true,
  });

  assert.match(twiml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(twiml, /<Response>/);
  assert.match(twiml, /<Message>/);
  assert.equal(twiml.includes("<Dock>"), false);
  assert.match(twiml, /&lt;Dock&gt; &amp; &quot;Zone&quot;/);
  assert.match(twiml, /SIMULATED SMS/);
});

test("Express Webhook: POST /api/webhooks/twilio-sms ingests JSON compact SMS, masks PII, and returns TwiML", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/webhooks/twilio-sms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: "+919000012345",
        Body: "SOS HALDIA P:6 INJ:Y NEED:BOAT,AMBULANCE Water 5ft ground floor elderly bleeding",
        force_fallback: true,
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.ok(data.cluster);
    assert.equal(data.cluster.urgency, "Critical");
    assert.ok(data.cluster.location && /Haldia/i.test(data.cluster.location));
    assert.equal(data.cluster.source_messages[0].source_channel, "SMS");
    assert.equal(
      data.cluster.source_messages[0].masked_text.includes("9000012345"),
      false,
      "Raw phone number must never be persisted in source_messages",
    );
    assert.match(data.cluster.source_messages[0].masked_text, /\+91 ••••• ••345/);
    assert.equal(data.parsed_sms.parsed_people_count, 6);
    assert.equal(data.gateway_meta.simulated, true);
    assert.match(data.gateway_meta.message_sid, /^SM[a-f0-9]{32}$/i);
    assert.match(
      data.twiml_reply,
      /<Response>[\s\S]*<Message>[\s\S]*<\/Message>[\s\S]*<\/Response>/,
    );
  } finally {
    server.close();
  }
});

test("Express Webhook: POST /api/webhooks/twilio-sms accepts application/x-www-form-urlencoded Twilio payloads and enforces null-location gate", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const form = new URLSearchParams({
      From: "+917003199841",
      Body: "SOS P:3 INJ:Y roof collapsing need rescue fast battery 2%",
      force_fallback: "true",
    });

    const res = await fetch(`${baseUrl}/api/webhooks/twilio-sms`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.cluster.location, null);
    assert.equal(data.cluster.location_verified, false);
    assert.equal(data.cluster.needs_human_verification, true);
    assert.equal(data.parsed_sms.parsed_location, null);
    assert.match(data.twiml_reply, /Pending callback verification/);
  } finally {
    server.close();
  }
});

test("Express Webhook: POST /api/webhooks/twilio-sms rejects invalid short SMS bodies with 400", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/webhooks/twilio-sms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: "+919000012345",
        Body: "hi",
      }),
    });
    assert.equal(res.status, 400);
    assert.ok(res.headers.get("x-ratelimit-limit"));
  } finally {
    server.close();
  }
});
