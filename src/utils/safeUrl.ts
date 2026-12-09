const ALLOWED_GOOGLE_MAPS_HOSTS = new Set([
  "maps.google.com",
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
]);

/**
 * Strictly validates an external Google Maps URI returned from Gemini Maps Grounding.
 * Prevents javascript:, data:, http:, credential injection, or open-redirect spoofing.
 */
export function sanitizeExternalMapsUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_GOOGLE_MAPS_HOSTS.has(host)) return null;

    // On generic google.com hosts, require a /maps path prefix
    if (
      (host === "www.google.com" || host === "google.com") &&
      !parsed.pathname.startsWith("/maps")
    ) {
      return null;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}
