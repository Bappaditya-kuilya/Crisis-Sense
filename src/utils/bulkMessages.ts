export type BulkParseResult = { ok: true; messages: string[] } | { ok: false; error: string };

function extractMessageText(item: unknown): string {
  if (typeof item === "string") return item;
  if (typeof item === "object" && item !== null) {
    const record = item as Record<string, unknown>;
    if (typeof record.text === "string") return record.text;
    if (typeof record.message === "string") return record.message;
  }
  return "";
}

/**
 * Parses bulk-pasted citizen reports: either a JSON array of strings or
 * `{ text }` / `{ message }` objects, or one message per line.
 */
export function parseBulkMessages(raw: string): BulkParseResult {
  const trimmed = raw.trim();

  if (trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: "Invalid JSON array format. Fix syntax or paste one message per line.",
      };
    }
    if (!Array.isArray(parsed)) {
      return {
        ok: false,
        error: "Invalid JSON array format. Fix syntax or paste one message per line.",
      };
    }
    return { ok: true, messages: parsed.map(extractMessageText).filter(Boolean) };
  }

  return {
    ok: true,
    messages: trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  };
}
