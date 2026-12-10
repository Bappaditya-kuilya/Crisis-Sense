# CrisisSense API, SSE & Webhook Reference

## Endpoint Matrix

| Endpoint                                  | Method               |  Rate Limit | Validation Schema            | Purpose                                                                                                                                                     |
| ----------------------------------------- | -------------------- | ----------: | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                             | `GET`                |           — | JSON                         | Live pipeline mode, active/fast Gemini models, `prompt_registry` (`v2.1.0`, active + deprecated versions), circuit breaker & cache status.                  |
| `/api/events/stream`                      | `GET`                | 100 SSE cap | `text/event-stream`          | Real-time SSE events (`incident:triaged`, `incident:verified`, `plan:approved`, `advisory:*`, `resource:*`, `unit:*`, `queue:reset`). Returns `503` at cap. |
| `/api/incidents`                          | `GET`                |           — | Query filters                | Ranked incident clusters (`Critical -> Low`) + aggregate `QueueStats`.                                                                                      |
| `/api/triage`                             | `POST`               | `120 / min` | `TriageRequestSchema`        | Single, bulk (up to 50), voice transcript, or multimodal field-photo triage through the 7-stage pipeline.                                                   |
| `/api/webhooks/twilio-sms`                | `POST`               | `120 / min` | `SimulatedTwilioSmsSchema`   | Accepts JSON & `application/x-www-form-urlencoded`; parses offline SMS, masks sender PII, persists as `SMS`, returns XML-escaped TwiML receipt.             |
| `/api/incidents/:id/verify`               | `PATCH`              |  `60 / min` | `VerifyActionSchema`         | Human operator `confirm` / `edit` / `reject` / `resolve` / `reopen` with structured `diffs` persisted in `operator_actions`.                                |
| `/api/incidents/:id/approve-plan`         | `PATCH`              |  `60 / min` | `ApprovePlanSchema`          | Human approval/revocation of suggestion-only resource plan (audit only; no automated dispatch).                                                             |
| `/api/incidents/reset`                    | `POST`               |   `5 / min` | —                            | Restores Purba Medinipur coastal disaster baseline seed data.                                                                                               |
| `/api/simulate/night`                     | `GET`                |           — | JSON                         | Purba Medinipur cyclone storm-night replay sequence (`data/simulate-night.json`).                                                                           |
| `/api/eval/latest` & `/api/eval/run`      | `GET`/`POST`         |  `20 / min` | JSON                         | Runs or retrieves dev (`n=50`), held-out (`n=54`), or combined (`n=104`) benchmark in `fallback` or `gemini` mode.                                          |
| `/api/chat/personas`                      | `GET`                |           — | JSON                         | Configured Gemini Command Chat specialist personas and model defaults.                                                                                      |
| `/api/chat` & `/api/chat/stream`          | `POST`               |  `30 / min` | `CommandChatRequestSchema`   | Multi-turn Gemini chat grounded in live SQLite/weather state (JSON or SSE token stream).                                                                    |
| `/api/maps/grounding`                     | `POST`               |  `30 / min` | `MapsGroundingRequestSchema` | Live Gemini Google Maps Grounding with strict `https:` Google Maps host allowlist.                                                                          |
| `/api/advisories` & `/api/advisories/:id` | `GET`/`POST`/`PATCH` |  `60 / min` | `CreateAdvisorySchema`       | Multilingual public evacuation advisories (XSS-sanitized, active toggle, SSE broadcast).                                                                    |
| `/api/resources` & `/api/resources/:id`   | `GET`/`PATCH`        |  `60 / min` | `UpdateResourceSchema`       | Hospital, flood shelter, and supply depot capacity tracking.                                                                                                |
| `/api/units` & `/api/units/:id`           | `GET`/`PATCH`        |  `60 / min` | `UpdateRescueUnitSchema`     | Standby NDRF/SDRF/ambulance readiness board (human-approved assignments only).                                                                              |
| `/api/sitrep`                             | `GET`                |           — | JSON + Markdown              | NDMA/NDRF District Emergency Situation Report generator.                                                                                                    |
| `/api/metrics/intake-rate`                | `GET`                |           — | JSON                         | Rolling 24-hour hourly distress volume by urgency tier.                                                                                                     |
| `/api/weather/coastal`                    | `GET`                |           — | JSON                         | Cached Open-Meteo coastal weather & flood/cyclone risk tier.                                                                                                |
| `/api/tiles/osm/:z/:x/:y`                 | `GET`                |           — | `image/png`                  | Cached OpenStreetMap tile proxy with integer coordinate validation (SSRF-safe).                                                                             |
| `/robots.txt` & `/llms.txt`               | `GET`                |           — | `text/plain`                 | Crawler and machine-readable evaluation manifests.                                                                                                          |

## Wire Payload Examples

### Simulated Twilio SMS Webhook (`POST /api/webhooks/twilio-sms`)

```bash
curl -X POST http://localhost:3000/api/webhooks/twilio-sms \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "From=+919000012345" \
  --data-urlencode "Body=SOS HALDIA P:6 INJ:Y NEED:BOAT,AMBULANCE Water 5ft ground floor elderly bleeding"
```

Returns `HTTP 201` with the ranked `cluster`, `parsed_sms` (`GSM-7`/`UCS-2` segment count + masked sender `+91 ••••• ••345`), and an XML-escaped `twiml_reply` containing official Indian helplines (`112`, `1070`, `108`).

### Operator Verification with Edit Diffs (`PATCH /api/incidents/:id/verify`)

```bash
curl -X PATCH http://localhost:3000/api/incidents/<cluster-id>/verify \
  -H "Content-Type: application/json" \
  -d '{"action":"edit","edits":{"location":"Haldia Station","urgency":"Critical","people_count":5},"note":"Confirmed via ward callback"}'
```

Persists structured before/after `diffs` (`[{ "field": "location", "before": null, "after": "Haldia Station" }, ...]`) and supports `"action": "resolve"` and `"action": "reopen"`.
