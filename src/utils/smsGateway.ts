import { COASTAL_LANDMARKS } from "./reliefResources.ts";

export interface ParsedOfflineSms {
  raw_body: string;
  normalized_message: string;
  masked_sender: string;
  is_structured_code: boolean;
  detected_command: "SOS" | "HELP" | "MED" | "FLOOD" | null;
  parsed_location: string | null;
  parsed_people_count: number | null;
  parsed_injury: boolean;
  parsed_needs: string[];
  char_count: number;
  sms_segments: number;
  encoding: "GSM-7" | "UCS-2";
}

export interface OfflineSmsPreset {
  id: string;
  label: string;
  sender: string;
  body: string;
  note: string;
}

export const OFFLINE_SMS_PRESETS: OfflineSmsPreset[] = [
  {
    id: "compact-keypad",
    label: "Keypad Code (Haldia)",
    sender: "+919000012345",
    body: "SOS HALDIA P:6 INJ:Y NEED:BOAT,AMBULANCE Water 5ft ground floor elderly bleeding",
    note: "Compact structured offline SMS syntax (P:, INJ:, NEED:)",
  },
  {
    id: "bengali-romanized",
    label: "Banglish Flood (Contai)",
    sender: "+919434088192",
    body: "Contai bus stand er kache 5 jon chhad e atke achi jol barche boat pathan",
    note: "Romanized Bengali SMS with zero data connectivity",
  },
  {
    id: "hindi-coastal",
    label: "Hindi Surge (Digha)",
    sender: "+918902155704",
    body: "HELP DIGHA P:8 samudra ka paani ghar mein ghus gaya bacche phanse hain",
    note: "Code-switched Hindi coastal surge distress SMS",
  },
  {
    id: "unlocated-sms",
    label: "Unlocated SMS (Gate Test)",
    sender: "+917003199841",
    body: "SOS P:3 INJ:Y roof collapsing need rescue fast battery 2%",
    note: "No location mentioned — verifies zero-hallucination map withholding",
  },
];

const GSM7_BASIC_RE = /^[\u0020-\u007E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà]*$/;

export function maskPhoneNumber(rawPhone: string | undefined | null): string {
  const trimmed = (rawPhone ?? "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 4) return "+91 ••••• •••••";
  const last3 = digits.slice(-3);
  let country = "+91";
  if (digits.length >= 12 && digits.startsWith("91")) {
    country = "+91";
  } else if (trimmed.startsWith("+") && digits.length >= 11 && digits.length <= 15) {
    country = `+${digits.slice(0, digits.length - 10)}`;
  }
  return `${country} ••••• ••${last3}`;
}

export function calculateSmsSegments(body: string): {
  char_count: number;
  sms_segments: number;
  encoding: "GSM-7" | "UCS-2";
} {
  const charCount = body.length;
  const isGsm = GSM7_BASIC_RE.test(body);
  const encoding: "GSM-7" | "UCS-2" = isGsm ? "GSM-7" : "UCS-2";
  if (charCount === 0) {
    return { char_count: 0, sms_segments: 0, encoding };
  }
  const singleLimit = isGsm ? 160 : 70;
  const multiLimit = isGsm ? 153 : 67;
  const segments = charCount <= singleLimit ? 1 : Math.ceil(charCount / multiLimit);
  return { char_count: charCount, sms_segments: segments, encoding };
}

function detectKnownCoastalLocation(text: string): string | null {
  const lower = text.toLowerCase();

  // Explicit LOC: tag (e.g., LOC:Haldia or LOC="Contai Bazar")
  const explicitLoc = text.match(
    /\bLOC(?:ATION)?\s*[:=]\s*(?:"([^"]{2,60})"|([A-Za-z][A-Za-z\s-]{1,40}))/i,
  );
  if (explicitLoc) {
    const candidate = (explicitLoc[1] || explicitLoc[2] || "").trim();
    if (candidate.length >= 2) {
      // Stop before another key:value token if unquoted
      return candidate.replace(/\s+(?:P|PEOPLE|INJ|INJURY|NEED|MED)\s*[:=].*$/i, "").trim();
    }
  }

  for (const lm of COASTAL_LANDMARKS) {
    const shortName = lm.name.split(",")[0].trim();
    const blockName = lm.block.trim();
    if (shortName && lower.includes(shortName.toLowerCase())) {
      return lm.name;
    }
    if (
      blockName &&
      new RegExp(`\\b${blockName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)
    ) {
      return lm.name;
    }
  }

  // Common extra coastal towns in Purba Medinipur / Howrah
  const extraTowns = [
    "Uluberia",
    "Tamluk",
    "Kanthi",
    "Nandigram",
    "Egra",
    "Mandarmani",
    "Haldia",
    "Digha",
    "Contai",
    "Kolaghat",
  ];
  for (const town of extraTowns) {
    if (new RegExp(`\\b${town}\\b`, "i").test(text)) {
      return `${town}, Purba Medinipur`;
    }
  }

  return null;
}

const NEED_MAP: Record<string, string> = {
  boat: "Rescue Boat",
  ndrf: "NDRF Rescue Boat",
  ambulance: "Medical Ambulance",
  med: "Medical Ambulance",
  medical: "Medical Ambulance",
  doctor: "Medical Ambulance",
  water: "Drinking Water",
  food: "Food & Dry Rations",
  shelter: "Flood Shelter",
  power: "Power Isolation",
};

/**
 * Parses compact offline SMS alerts (both structured keypad syntax like
 * `SOS HALDIA P:6 INJ:Y NEED:BOAT` and natural multilingual distress SMS)
 * into structured metadata and a clean normalized triage message.
 */
export function parseOfflineSmsPayload(params: { body: string; from?: string }): ParsedOfflineSms {
  const rawBody = params.body.trim().slice(0, 1600);
  const seg = calculateSmsSegments(rawBody);
  const maskedSender = maskPhoneNumber(params.from);

  // Command prefix (SOS / HELP / MED / FLOOD)
  const cmdMatch = rawBody.match(/^\s*(SOS|HELP|MED|FLOOD)\b/i);
  const detectedCommand = cmdMatch
    ? (cmdMatch[1].toUpperCase() as ParsedOfflineSms["detected_command"])
    : null;

  // People count: P:6, PEOPLE:6, PAX:6, 6ppl, 6 people, 6 jon
  let parsedPeopleCount: number | null = null;
  const peopleStructured = rawBody.match(/\b(?:P|PAX|PEOPLE|PPL)\s*[:=]\s*(\d{1,4})\b/i);
  const peopleInline = rawBody.match(
    /\b(\d{1,3})\s*(?:ppl|people|persons?|jon|log|bachche|children|adults?)\b/i,
  );
  const rawCount = peopleStructured?.[1] ?? peopleInline?.[1];
  if (rawCount) {
    const n = Number.parseInt(rawCount, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 10000) {
      parsedPeopleCount = n;
    }
  }

  // Injury / medical flag: INJ:Y / INJ:YES / INJ:1 / MED:Y or explicit injury keywords
  const injExplicitYes = /\b(?:INJ|INJURY|MED|MEDICAL)\s*[:=]\s*(?:Y|YES|TRUE|1)\b/i.test(rawBody);
  const injExplicitNo = /\b(?:INJ|INJURY)\s*[:=]\s*(?:N|NO|FALSE|0)\b/i.test(rawBody);
  const injKeyword =
    !injExplicitNo &&
    /\b(?:injured|bleeding|fracture|unconscious|fainted|heart|pregnant|ambulance|medical|chot|ghayal|rakto)\b/i.test(
      rawBody,
    );
  const parsedInjury = injExplicitYes || injKeyword;

  // Needs tags: NEED:BOAT,AMBULANCE or inline keywords
  const needsSet = new Set<string>();
  const needTagMatch = rawBody.match(/\b(?:NEED|NEEDS|REQ)\s*[:=]\s*([A-Za-z,/+_-]{2,80})/i);
  if (needTagMatch) {
    for (const token of needTagMatch[1].split(/[,/+]/)) {
      const key = token.trim().toLowerCase();
      if (NEED_MAP[key]) needsSet.add(NEED_MAP[key]);
      else if (key.length >= 3) needsSet.add(token.trim());
    }
  }
  for (const [kw, label] of Object.entries(NEED_MAP)) {
    if (new RegExp(`\\b${kw}\\b`, "i").test(rawBody)) {
      needsSet.add(label);
    }
  }
  const parsedNeeds = Array.from(needsSet).slice(0, 5);

  const parsedLocation = detectKnownCoastalLocation(rawBody);
  const isStructuredCode = Boolean(
    peopleStructured ||
    injExplicitYes ||
    injExplicitNo ||
    needTagMatch ||
    /\bLOC(?:ATION)?\s*[:=]/i.test(rawBody),
  );

  // Strip structured key:value tags to keep the human narrative crisp while preserving exact location text
  const strippedNarrative = rawBody
    .replace(/\b(?:P|PAX|PEOPLE|PPL)\s*[:=]\s*\d{1,4}\b/gi, " ")
    .replace(/\b(?:INJ|INJURY|MED|MEDICAL)\s*[:=]\s*(?:Y|YES|N|NO|TRUE|FALSE|1|0)\b/gi, " ")
    .replace(/\b(?:NEED|NEEDS|REQ)\s*[:=]\s*[A-Za-z,/+_-]{2,80}/gi, " ")
    .replace(/\bLOC(?:ATION)?\s*[:=]\s*(?:"([^"]{2,60})"|([A-Za-z][A-Za-z\s-]{1,40}))/gi, " $1$2 ")
    .replace(/\s+/g, " ")
    .trim();

  // Build normalized message preserving verbatim location wording (never inventing location if absent!)
  const parts: string[] = [];
  if (strippedNarrative) {
    parts.push(strippedNarrative);
  } else {
    parts.push(rawBody);
  }
  if (parsedPeopleCount !== null && !/\b(?:people|persons?|jon|log)\b/i.test(strippedNarrative)) {
    parts.push(`${parsedPeopleCount} people affected.`);
  }
  if (injExplicitYes && !/\b(?:injured|bleeding|medical|ambulance)\b/i.test(strippedNarrative)) {
    parts.push("Injured person requires urgent medical ambulance.");
  }
  if (needTagMatch && parsedNeeds.length > 0) {
    parts.push(`Requested via SMS: ${parsedNeeds.join(", ")}.`);
  }

  return {
    raw_body: rawBody,
    normalized_message: parts.join(" ").replace(/\s+/g, " ").trim(),
    masked_sender: maskedSender,
    is_structured_code: isStructuredCode,
    detected_command: detectedCommand,
    parsed_location: parsedLocation,
    parsed_people_count: parsedPeopleCount,
    parsed_injury: parsedInjury,
    parsed_needs: parsedNeeds,
    ...seg,
  };
}

export function escapeXmlText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates an XML-safe Twilio TwiML auto-reply receipt for simulated offline SMS confirmation.
 */
export function buildTwilioTwimlReceipt(params: {
  refId: string;
  urgency: string;
  location: string | null;
  needsVerification: boolean;
}): string {
  const locText = params.location
    ? `Loc: ${params.location}`
    : "Loc: Pending callback verification";
  const verifyNote = params.needsVerification
    ? " Operator verification requested."
    : " Logged in control room queue.";
  const body = `[SIMULATED SMS] CrisisSense Ref #${params.refId.slice(0, 8)} (${params.urgency}). ${locText}.${verifyNote} Prototype only — dial 112 or 1070 for official rescue.`;

  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Message>${escapeXmlText(body)}</Message>\n</Response>`;
}
