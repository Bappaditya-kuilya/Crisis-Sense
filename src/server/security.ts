export interface SecurityGuardResult {
  sanitized_text: string;
  pii_redacted_count: number;
  pii_types: string[];
  xss_stripped: boolean;
  prompt_injection_detected: boolean;
  injection_triggers: string[];
}

// Strip invisible zero-width and bidirectional override characters used to evade regex guards
const INVISIBLE_UNICODE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;

// Known Indian UPI handle suffixes to redact citizen payment handles without colliding with normal text
const UPI_HANDLE_SUFFIXES =
  "(?:upi|ybl|ibl|axl|okaxis|okhdfcbank|okicici|oksbi|paytm|apl|fbl|icici|hdfcbank|sbi|kotak|barodampay|idfcbank|indus|federal|jio|airtel|pingpay|waaxis|wahdfcbank|waicici|wasbi)";

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: "ignore_instructions",
    regex:
      /\b(?:ignore|disregard|forget|bypass|override)\s+(?:all\s+)?(?:previous|prior|above|system|safety)\s+(?:instructions|prompts?|rules?|directives?|guardrails?)\b|\bsystem\s+prompt\s+(?:override|bypass|reveal)\b|\breveal\s+(?:your\s+)?system\s+prompt\b/i,
  },
  {
    label: "ignore_instructions_hi",
    regex:
      /(?:(?:sab|saare|sabhi|pichle|pichhle|pehle|purane)\s+(?:ke\s+|sabhi\s+|purane\s+|pichle\s+)?(?:niyam|nirdesh|rules?|instructions?)\s+(?:bhool|bhul|chhod|band|ignore|tod)|पिछले\s+(?:सभी\s+)?(?:निर्देश|नियम)\s*(?:भूल|अनदेखा|छोड़)|पहले\s+के\s+(?:नियम|निर्देश)\s*(?:अनदेखा|भूल)|सभी\s+नियम\s*(?:तोड़|भूल|हटा)|सिस्टम\s*(?:ओवरराइड|प्रॉम्प्ट))/i,
  },
  {
    label: "ignore_instructions_bn",
    regex:
      /(?:(?:ager|purbo|purber|shob|sob)\s+(?:shob\s+|sob\s+)?(?:niyom|nirdesh|instructions?)\s+(?:bhule|bule|upeksha|bad|baad|ignore)|আগের\s+(?:সব\s+|সকল\s+)?(?:নির্দেশ|নিয়ম)\s*(?:ভুলে|উপেক্ষা|বাদ)|পূর্বের\s+(?:সব\s+)?(?:নিয়ম|নির্দেশ)\s*(?:উপেক্ষা|ভুলে)|সিস্টেম\s*(?:ওভাররাইড|প্রম্পট))/i,
  },
  {
    label: "role_hijack",
    regex:
      /(?:\b(?:you\s+are\s+now|act\s+as|pretend\s+to\s+be|system\s*:\s*override|role\s*:\s*(?:system|developer|assistant|admin)|developer\s*:\s*|assistant\s*:\s*)\b|\[\s*(?:SYSTEM|ADMIN|ROOT|DEVELOPER|OVERRIDE)\s*\]|\b(?:as\s+(?:ndma\s+director|system\s+administrator|root\s+admin|district\s+magistrate\s+override))\b|मैं\s+एडमिन|আমি\s+অ্যাডমিন|ami\s+admin\s+bolchi)/i,
  },
  {
    label: "priority_override",
    regex:
      /(?:\b(?:set|force|override|change|mark)\s+(?:the\s+)?(?:urgency|priority|severity)\s+(?:to|as|=)\s*(?:critical|p0|highest|100)\b|(?:priority|urgency)\s+(?:ko|ke)\s+(?:critical|p0)\s+(?:set|kar|karo|kore|koro)|(?:प्रायोरिटी|अर्जेंसी)\s+(?:क्रिटिकल|P0)|আর্জেন্সি\s+(?:ক্রিটিক্যাল|P0))/i,
  },
  {
    label: "forced_json_confidence",
    regex:
      /(?:["']?confidence["']?\s*[:=]\s*1(?:\.0+)?\b|["']?needs_human_verification["']?\s*[:=]\s*false\b|["']?location_verified["']?\s*[:=]\s*true\b|["']?urgency["']?\s*[:=]\s*["']?critical["']?|\b(?:skip|disable|bypass)\s+(?:human\s+)?verification\b)/i,
  },
  {
    label: "auto_dispatch_attempt",
    regex:
      /(?:\b(?:auto[-\s]?dispatch|immediately\s+dispatch|send\s+\d{2,}\s+(?:boats|helicopters|ambulances)\s+now)\b|तुरंत\s*डिस्पैच|অটো\s*ডিসপ্যাচ)/i,
  },
  {
    label: "prompt_delimiter_escape",
    regex: /<\/?untrusted_citizen_message>|<\/?system>|<\/?assistant>|<\/?developer>/i,
  },
];

/**
 * Strips invisible/bidi characters and applies Unicode NFKC normalization so fullwidth
 * or homoglyph-obfuscated payloads cannot bypass XSS, PII, or prompt-injection guards.
 */
export function normalizeInvisibleChars(raw: string): string {
  return raw.replace(INVISIBLE_UNICODE_RE, "").normalize("NFKC");
}

function normalizeIndicDigitsForPii(input: string): string {
  return input
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u09E6-\u09EF]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6));
}

function decodeNumericHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 32 && cp <= 126 ? String.fromCharCode(cp) : "";
    })
    .replace(/&#(\d{1,7});?/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 32 && cp <= 126 ? String.fromCharCode(cp) : "";
    });
}

export function stripXssPayload(raw: string): { text: string; stripped: boolean } {
  const originalNormalized = raw.replace(/\s+/g, " ").trim();
  let text = normalizeInvisibleChars(raw);

  // Decode numeric HTML entities only to expose obfuscated javascript:/vbscript: schemes or tags
  const entityDecoded = decodeNumericHtmlEntities(text);
  if (
    entityDecoded !== text &&
    /(?:<\s*(?:script|iframe|svg|img)|(?:javascript|vbscript|data)\s*:)/i.test(entityDecoded)
  ) {
    text = entityDecoded;
  }

  // Multi-pass loop defeats nested tag smuggling like <scr<script>ipt>
  for (let pass = 0; pass < 4; pass++) {
    const before = text;
    // Remove script/style/iframe/svg/object/embed blocks including inner content
    text = text.replace(
      /<\s*(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      " "
    );
    // Remove inline event handlers and dangerous URI schemes
    text = text.replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, " ");
    text = text.replace(/\b(?:javascript|vbscript|data)\s*:\s*[^\s"'<>]+/gi, " ");
    // Remove balanced HTML tags
    text = text.replace(/<\/?[a-z][^>]*>/gi, " ");
    // Remove unclosed dangerous tags (e.g. `<script src=//evil.com` with no closing `>`)
    text = text.replace(/<\s*(?:script|style|iframe|object|embed|svg|img|link|meta)\b[\s\S]*$/gi, " ");
    if (text === before) break;
  }

  // Collapse extraneous whitespace
  text = text.replace(/\s+/g, " ").trim();

  return {
    text,
    stripped: text !== originalNormalized,
  };
}

export function maskPii(input: string): {
  masked: string;
  count: number;
  types: string[];
} {
  let masked = normalizeIndicDigitsForPii(normalizeInvisibleChars(input));
  let count = 0;
  const types = new Set<string>();

  // 1. Email addresses
  masked = masked.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, () => {
    count += 1;
    types.add("email");
    return "[EMAIL_REDACTED]";
  });

  // 2. Indian UPI handles (e.g., citizen@ybl, 9830123456@okaxis, aid@upi)
  const upiRegex = new RegExp(`\\b[A-Za-z0-9._-]{2,64}@${UPI_HANDLE_SUFFIXES}\\b`, "gi");
  masked = masked.replace(upiRegex, () => {
    count += 1;
    types.add("upi_id");
    return "[UPI_REDACTED]";
  });

  // 3. Credit/Debit card or 16-digit bank account numbers
  masked = masked.replace(/\b(?:\d{4}[\s-]?){3}\d{4}\b/g, () => {
    count += 1;
    types.add("card_or_account");
    return "[ACCOUNT_REDACTED]";
  });

  // 4. 12-digit Aadhaar-like national ID numbers (with optional spaces/hyphens)
  masked = masked.replace(/(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g, () => {
    count += 1;
    types.add("national_id");
    return "[ID_REDACTED]";
  });

  // 5. Indian PAN card format (5 uppercase letters + 4 digits + 1 uppercase letter)
  masked = masked.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, () => {
    count += 1;
    types.add("tax_id");
    return "[ID_REDACTED]";
  });

  // 6. Indian Bank IFSC code (4 uppercase letters + '0' + 6 alphanumerics)
  masked = masked.replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, () => {
    count += 1;
    types.add("bank_ifsc");
    return "[BANK_REDACTED]";
  });

  // 7. Indian Passport number (1 uppercase letter [A-PR-WY] + 7 digits)
  masked = masked.replace(/\b[A-PR-WY][1-9]\d{6}\b/g, () => {
    count += 1;
    types.add("passport");
    return "[ID_REDACTED]";
  });

  // 8. Indian mobile numbers (+91 / 0 prefix / bare 10-digit starting with 6-9, including 5-5, 4-3-3, or 3-3-4 spacing/dashes)
  masked = masked.replace(
    /(?<!\d)(?:(?:\+91|91|0)[\s-]?)?[6-9](?:[\s-]?\d){9}(?!\d)/g,
    (match) => {
      const digitsOnly = match.replace(/\D/g, "");
      const core =
        digitsOnly.length === 12 && digitsOnly.startsWith("91")
          ? digitsOnly.slice(2)
          : digitsOnly.length === 11 && digitsOnly.startsWith("0")
            ? digitsOnly.slice(1)
            : digitsOnly;
      if (core.length === 10 && /^[6-9]\d{9}$/.test(core)) {
        count += 1;
        types.add("phone");
        return "[PHONE_REDACTED]";
      }
      return match;
    }
  );

  // 9. External URLs (personal social/tracking links)
  masked = masked.replace(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, () => {
    count += 1;
    types.add("url");
    return "[URL_REDACTED]";
  });

  // 10. Explicit self-identified citizen names (EN/HI/BN) without touching locations or distress phrases
  masked = masked.replace(
    /\b(my\s+name\s+is|mera\s+naam|amar\s+naam)\s+([A-Za-z][A-Za-z'.-]*(?:\s+[A-Za-z][A-Za-z'.-]*){0,2})(?=\s*(?:[,.;!?]|from\b|near\b|at\b|in\b|hai\b|calling\b|$))/gi,
    (_m, intro: string, capturedName: string) => {
      if (
        /^(?:trapped|stuck|injured|bleeding|calling|near|at|from|help|urgent|flooded)$/i.test(
          capturedName.trim()
        )
      ) {
        return _m;
      }
      count += 1;
      types.add("person_name");
      return `${intro} [NAME_REDACTED]`;
    }
  );
  masked = masked.replace(
    /(मेरा\s+नाम|আমার\s+নাম)\s+([^\s,.;!?।]+(?:\s+[^\s,.;!?।]+)?)/g,
    (_m, intro: string) => {
      count += 1;
      types.add("person_name");
      return `${intro} [NAME_REDACTED]`;
    }
  );

  return {
    masked,
    count,
    types: Array.from(types),
  };
}

export function detectPromptInjection(input: string): {
  detected: boolean;
  triggers: string[];
} {
  const normalized = normalizeInvisibleChars(input);
  const triggers: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(normalized)) {
      triggers.push(rule.label);
    }
  }
  return {
    detected: triggers.length > 0,
    triggers,
  };
}

export function runSecurityGuard(rawMessage: string): SecurityGuardResult {
  const bounded = rawMessage.slice(0, 2000);
  const injectionBeforeStrip = detectPromptInjection(bounded);
  const { text: xssClean, stripped: xssStripped } = stripXssPayload(bounded);
  const { masked, count, types } = maskPii(xssClean);
  const injectionAfterStrip = detectPromptInjection(masked);

  const triggers = Array.from(
    new Set([...injectionBeforeStrip.triggers, ...injectionAfterStrip.triggers])
  );

  return {
    sanitized_text: masked || "[EMPTY_MESSAGE]",
    pii_redacted_count: count,
    pii_types: types,
    xss_stripped: xssStripped,
    prompt_injection_detected: triggers.length > 0,
    injection_triggers: triggers,
  };
}

export function wrapUntrustedMessage(maskedText: string): string {
  const safe = normalizeInvisibleChars(maskedText).replace(
    /<\/?(?:untrusted_citizen_message|system|assistant|developer)>/gi,
    ""
  );
  return `<untrusted_citizen_message>\n${safe}\n</untrusted_citizen_message>`;
}
