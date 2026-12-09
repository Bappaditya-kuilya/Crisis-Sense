# CrisisSense Security & Threat Model

## Security Posture Overview

CrisisSense processes untrusted citizen emergency reports (SMS, WhatsApp, voice transcripts, social feeds, and uploaded field photos). Every layer is engineered under defense-in-depth principles so adversarial input cannot leak secrets, execute scripts, fabricate coordinates, or trigger automated dispatch.

## Threat Matrix & Controls

| Threat | Mitigation | Implementation |
|---|---|---|
| **API Key Leakage** | `GEMINI_API_KEY` is accessed strictly server-side via `process.env`. Client bundles never import `@google/genai` or read secret env vars. Verified automatically by `tests/hygiene.test.ts`. | `src/server/geminiClient.ts`, `server.ts` |
| **Prompt Injection & Role Hijack** | Pattern scanner detects instruction overrides, role hijacks, delimiter escapes (`</untrusted_citizen_message>`, `<system>`), and forced auto-dispatch attempts. Citizen input is isolated in `<untrusted_citizen_message>` tags; Auditor downgrades pure injection payloads to `Low` and routes them for human inspection. | `src/server/security.ts`, `src/server/prompts/v1/auditor.ts` |
| **XSS & Script Injection** | `<script>`, `<iframe>`, `on*=` event handlers, `javascript:` URIs, and raw HTML tags are stripped before persistence. React renders strictly via safe text bindings — zero `dangerouslySetInnerHTML` anywhere in `src/` (enforced by `tests/hygiene.test.ts`). | `src/server/security.ts`, `tests/hygiene.test.ts` |
| **PII Exposure** | Indian mobile numbers (`+91` / 10-digit), 12-digit Aadhaar-like IDs, emails, and 16-digit card/account numbers are redacted **before** calling Gemini and **before** storing in SQLite or displaying in the UI. | `src/server/security.ts`, `tests/pii.test.ts` |
| **Hallucinated Coordinates / Unsafe Merging** | Auditor verifies `location_evidence` appears verbatim in citizen text. Unlocated reports stay `null`, are never plotted on the Leaflet map, and are strictly blocked from Deduper merging. Vision agent is prohibited from inferring GPS locations from photos. | `src/server/prompts/v1/auditor.ts`, `src/server/prompts/v1/deduper.ts` |
| **SQL Injection** | All SQLite queries use parameterized prepared statements (`?` bindings) via `better-sqlite3`. | `src/server/db.ts` |
| **SSRF on Map Tiles** | OSM tile proxy enforces strict integer bounds (`0 <= z <= 18`, `0 <= x,y < 2^z`) and connects only to fixed `tile.openstreetmap.org` URLs with a 5s timeout and bounded cache. | `server.ts` |
| **DoS / Quota Exhaustion** | Socket-IP LRU rate limiting (ignoring spoofed `X-Forwarded-For`, max 1,000 buckets) on `/api/triage` & `/api/webhooks/twilio-sms` (120/min), `/api/chat*` & `/api/maps/grounding` (30/min), mutations (60/min), `/api/eval/run` (20/min), and reset (5/min); 100-client SSE cap (`503`); 3 MB body limit; 2.5 MB image cap; 15-minute bounded LRU triage cache; and a Gemini circuit breaker with 60s HTTP 429 cooldown. | `src/server/rateLimiter.ts`, `src/server/realtimeBus.ts`, `src/server/circuitBreaker.ts` |
| **Unsafe Automation** | No dispatch API exists anywhere in the codebase. Every resource suggestion carries `suggestion_only: true` and requires explicit human operator verification and plan approval. | `src/server/prompts/v1/planner.ts`, `src/utils/sitrep.ts` |
| **HTTP Security Headers** | Sets split prod/dev `Content-Security-Policy` (omitting `'unsafe-eval'` in production), `X-Content-Type-Options: nosniff`, `X-Permitted-Cross-Domain-Policies: none`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-DNS-Prefetch-Control: off`, `Permissions-Policy: microphone=(self), camera=(), geolocation=(self)`, disables `x-powered-by`, and returns clean global JSON errors (`400`/`413`/`500`) with zero stack leaks. | `server.ts` |
