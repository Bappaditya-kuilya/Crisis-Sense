import crypto from "crypto";

/**
 * Generates a cryptographically strong 128-bit per-request CSP nonce (base64).
 */
export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString("base64");
}

/**
 * Builds the Content-Security-Policy header.
 * - Production: strict per-request cryptographic nonce + 'strict-dynamic' (ZERO 'unsafe-inline' or 'unsafe-eval' in script-src).
 * - Development: permits Vite dev HMR/preamble scripts while retaining explicit allowlists.
 * Preserves preview iframe compatibility (no frame-ancestors block).
 */
export function buildCspHeader(options: { isProd: boolean; nonce: string }): string {
  const { isProd, nonce } = options;

  const scriptSrc = isProd
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com`
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com";

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://maps.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.openstreetmap.org https://*.googleusercontent.com https://maps.googleapis.com https://maps.gstatic.com https://*.ggpht.com",
    "connect-src 'self' https://*.googleapis.com https://maps.googleapis.com https://maps.gstatic.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.open-meteo.com ws: wss:",
    "worker-src 'self' blob:",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}

/**
 * Injects the per-request CSP nonce attribute into every <script> tag in served HTML.
 */
export function injectNonceIntoHtml(html: string, nonce: string): string {
  return html.replace(/<script\b(?![^>]*\bnonce=)/gi, `<script nonce="${nonce}"`);
}
