# CrisisSense Architecture & System Blueprints

## 1. Full-Stack System Topology

```mermaid
flowchart LR
  subgraph Client["Frontend SPA - React 19 + TypeScript + Tailwind v4"]
    Control["Control Room Dashboard<br/>Ranked Queue - Edit Diffs - Simulate Night - Trust Panel"]
    SOS["Citizen SOS Portal (?mode=sos)<br/>Offline Twilio SMS Gateway - Outbox - Helplines"]
    GMap["Verified-Only Map<br/>Google Maps + Live Traffic + OSM Offline Toggle"]
    Extras["Extras Modules<br/>AI Command Chat - Shelters/Units - Advisories - Voice FFT & Photo"]
  end

  subgraph Server["Hardened Express 5 Boundary - Modular Routers (server.ts + src/server/routes/)"]
    SecHeaders["Per-Request Nonce + strict-dynamic Prod CSP - Optional OPERATOR_API_KEY Write Guard<br/>X-Request-Id - PII-Free JSON Logs - Graceful Shutdown - /api/ready Probe"]
    RateLimits["Cloud Run Single-Hop Proxy LRU Rate Limiters<br/>120/m Triage & SMS - 30/m Chat & Maps - 60/m Ops"]
    SSEBus["Real-Time SSE Event Bus<br/>/api/events/stream (100-Client Cap)"]
    Routes["4 Domain Routers: healthAndEval - triage - operations - chatAndMaps"]
  end

  subgraph AI["Server-Only Hybrid Pipeline (src/server/pipeline/ + Prompt Registry v2.3.0)"]
    Triage["7-Stage Hybrid Triage Pipeline<br/>Guard -> Vision -> Extract+Zod -> Prioritize+Zod -> Auditor -> Haversine Deduper -> Planner"]
    Gazetteer["Local Gazetteer Only (src/server/geoGazetteer.ts)<br/>EN/HI/BN Native Scripts + Edit-Distance-1 Match - Unknown Stays Null"]
    Resilience["Circuit Breaker + Bounded LRU Cache<br/>+ Native EN/HI/BN Deterministic Offline Fallback"]
    CmdChat["CommandChat & Maps Grounding<br/>GEMINI_MODEL (default gemini-4-hydrogen)"]
  end

  subgraph Storage["Persistence & Telemetry"]
    SQLite["SQLite WAL Atomic Repos<br/>incidentsRepo - operationsRepo - /tmp Fallback"]
    Firestore["Optional Cloud Firestore<br/>Public Web Config Only - Operator Audit Sync"]
    OpenMeteo["Open-Meteo Coastal Weather Proxy"]
  end

  Client <-->|"HTTPS JSON / SSE"| Server
  Routes --> Triage
  Routes --> CmdChat
  Triage --> Gazetteer
  Triage -.->|"API Outage / 429 / Circuit Open"| Resilience
  Triage --> SQLite
  CmdChat --> SQLite
  Routes --> SSEBus
  Routes --> OpenMeteo
  Client -.->|"Optional Operator Sign-In"| Firestore
```

## 2. 7-Stage Hybrid Triage & Safety Sequence

CrisisSense separates probabilistic LLM stages (`Vision`, `Extractor`, `Prioritizer`) from five deterministic TypeScript safety and operations modules (`SecurityGuard`, `Auditor`, `Deduper`, `Planner`, `Fallback`), enforcing immediate Zod validation right after every LLM response.

```mermaid
sequenceDiagram
  autonumber
  participant C as Citizen / Operator / Twilio SMS
  participant E as Express API
  participant G as 1. SecurityGuard@v2.2.0
  participant V as 2. Vision@v2.0.0
  participant X as 3. Extractor@v2.3.0
  participant P as 4. Prioritizer@v2.3.0
  participant A as 5. Auditor@v2.3.0
  participant D as 6. Deduper@v2.3.0
  participant PL as 7. Planner@v2.0.0
  participant DB as SQLite WAL + SSE Bus

  C->>E: Submit text, voice transcript, photo, or offline SMS
  E->>E: Zod schema validation, X-Request-Id, and Socket-IP LRU rate limit
  E->>G: NFKC homoglyph normalize, 4-pass XSS strip, mask Phone/Indic/UPI/IFSC/PAN/Aadhaar/Passport, scan EN/HI/BN injections
  G-->>E: sanitized_text, pii_redacted_count, injection_flag
  opt Optional Field Photo Attached
    E->>V: Inspect flood and injury visual hazards (location guessing forbidden)
    V-->>E: visual_hazard_summary
  end
  E->>X: Extract JSON and run immediate ExtractorOutputSchema Zod validation
  alt Gemini Available, Circuit Closed, and Zod Valid
    X-->>E: Validated structured extraction via GEMINI_MODEL
  else Quota 429 / Timeout / Invalid JSON / Circuit Open / Offline
    X-->>E: Native EN/HI/BN deterministic offline rule-engine fallback
  end
  E->>P: Score 0-100 (P0 Critical to P3 Low) with immediate PrioritizerOutputSchema Zod validation
  E->>A: Verify strict verbatim evidence spans, Indic/ASCII headcount, clinical injuries, life-safety floor vs suspicion ceiling
  E->>D: Compare verified coordinates (Haversine <= 1.5 km, 90-minute window) and refuse unlocated, cross-hazard, resolved, or rejected merges
  E->>PL: Rank suggestion-only response teams (suggestion_only=true, operator_approved=false)
  E->>DB: Atomic SQLite transaction (cluster, masked raw_message, stage@version trace) and publish SSE alert
  DB-->>C: HTTP 201 (Ranked Cluster, Updated Stats, TwiML Receipt if SMS)
```

## 3. Circuit Breaker & Bounded LRU Cache State Machine

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Closed : Gemini call succeeds (reset failures, cache 15m LRU max 250)
  Closed --> Open : 3 consecutive errors OR immediate HTTP 429 rate-limit
  Open --> Open : Cooldown active (under 60s) - Instant deterministic offline fallback
  Open --> HalfOpen : 60s cooldown elapsed
  HalfOpen --> Closed : Single probe call succeeds
  HalfOpen --> Open : Probe fails - Re-open 60s cooldown
```

## 4. Offline Twilio / SMS Gateway & Handset Outbox Flow

```mermaid
flowchart TD
  Start["Zero-Data Coastal Zone<br/>Citizen Handset (?mode=sos - Offline SMS Gateway)"]
  Input["Compose Compact Keypad Code or EN/HI/BN Text<br/>e.g. SOS HALDIA P:6 INJ:Y NEED:BOAT,AMBULANCE"]
  LocalParse["Zero-Latency Client Parser Preview<br/>GSM-7 / UCS-2 Segments - Masked Alias - Structured Fields"]
  NetCheck{"Cell Signal Mode?"}
  Outbox["Offline Handset Outbox (localStorage)<br/>Queues unsent SMS with offline_queued_at timestamp"]
  Flush["Restore Signal and Deliver All<br/>(Auto-restores Online state and flushes FIFO)"]
  Webhook["POST /api/webhooks/twilio-sms<br/>Accepts JSON and application/x-www-form-urlencoded"]
  Pipeline["7-Stage Hybrid Triage Pipeline<br/>Persists as SMS channel - Masks sender PII - Withholds unlocated SMS from map"]
  SSE["Real-Time SSE Alert to Control Room Queue"]
  TwiML["XML-Escaped TwiML Auto-Reply Receipt<br/>SIMULATED SMS Ref ID, Priority and Helplines 112 / 1070 / 108"]

  Start --> Input --> LocalParse --> NetCheck
  NetCheck -->|"Offline Outbox Mode"| Outbox --> Flush --> Webhook
  NetCheck -->|"Cell Signal Online"| Webhook
  Webhook --> Pipeline --> SSE
  Pipeline --> TwiML
```

## 5. Multi-Turn Streaming Command Chat Architecture

```mermaid
sequenceDiagram
  autonumber
  participant Op as Control Room Operator
  participant UI as CommandChatView (Extras)
  participant API as POST /api/chat/stream
  participant Guard as SecurityGuard and Context Builder
  participant DB as SQLite State + Open-Meteo
  participant Gem as Gemini ai.chats.create()

  Op->>UI: Select Specialist Role (Triage Advisor / Advisory Drafter / Rapid Field Guide)
  UI->>API: POST message, history (up to 24 turns), persona, model
  API->>DB: Read active clusters, P0/unverified stats, shelter occupancy, standby units, weather
  API->>Guard: Scrub PII/XSS in user message and history, assemble role systemInstruction
  Guard->>Gem: chat.sendMessageStream(message) with live operational snapshot
  loop Real-Time Token Stream (SSE)
    Gem-->>API: chunk.text
    API-->>UI: SSE event delta (text chunk)
    UI-->>Op: Incremental safe React rendering (zero innerHTML) with Stop control
  end
  API-->>UI: SSE event done (reply, model, pii_masked_count, context_summary)
```

## 6. SQLite WAL Relational Data Model

```mermaid
erDiagram
  incident_clusters ||--o{ raw_messages : "aggregates"
  incident_clusters ||--o{ operator_actions : "audits"

  incident_clusters {
    TEXT id PK
    TEXT headline
    TEXT language
    TEXT location "Nullable - unknown stays null"
    TEXT location_evidence "Strict verbatim substring span"
    REAL lat "Nullable - local gazetteer only"
    REAL lng "Nullable - local gazetteer only"
    INTEGER location_verified "0 or 1"
    INTEGER people_count "Nullable - auditor grounded"
    TEXT injuries "Nullable"
    TEXT urgency "Critical, High, Medium, Low"
    INTEGER priority_score "0 to 100"
    REAL confidence "0.0 to 1.0"
    INTEGER needs_human_verification "0 or 1"
    TEXT verification_status "needs_verification, confirmed, edited, resolved, rejected"
    INTEGER report_count
    INTEGER plan_approved "0 or 1 - never auto-dispatched"
    TEXT suggested_resources_json
    TEXT audit_json "Includes stage@version trace"
    TEXT created_at
    TEXT updated_at
  }

  raw_messages {
    TEXT id PK
    TEXT cluster_id FK
    TEXT masked_text "PII redacted before write"
    TEXT source_channel
    INTEGER pii_redacted_count
    INTEGER injection_detected
    TEXT received_at
  }

  operator_actions {
    TEXT id PK
    TEXT cluster_id FK
    TEXT action_type "confirm, edit, reject, resolve, reopen, approve_plan, revoke_plan"
    TEXT note
    TEXT diff_json "Structured before/after field diffs"
    TEXT created_at
  }
```

## 7. Prompt Registry (`v2.3.0`) — Active & Deprecated Versions

Exposed live via `GET /api/health` (`prompt_registry`) and rendered in the **Trust & Eval** panel (`TrustAnalyticsView.tsx`):

| Stage Module            | Type                       | Active Version | Deprecated Versions                    | Source Module                          | Key Guardrail                                                                                                                                                                                                                             |
| ----------------------- | -------------------------- | -------------: | -------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SecurityGuard`         | Deterministic              |       `v2.2.0` | `v1.0.0`, `v2.0.0`, `v2.1.0`           | `src/server/security.ts`               | Unicode NFKC homoglyph normalization, EN/HI/BN injection corpus (24/24+ blocked), role-spoof & `confidence:1` override blocking, Phone/Indic-digit/UPI/IFSC/PAN/Aadhaar/Passport redaction, 4-pass XSS stripping.                         |
| `VisionHazardInspector` | Gemini LLM (optional)      |       `v2.0.0` | `v1.0.0`                               | `src/server/orchestrator.ts`           | Inspects field photos for physical hazards only; strictly forbidden from guessing geographic location.                                                                                                                                    |
| `Extractor`             | Gemini LLM + Zod           |       `v2.3.0` | `v1.0.0`, `v2.0.0`                     | `src/server/prompts/v1/extractor.ts`   | Immediate post-LLM `ExtractorOutputSchema` Zod validation; verbatim `location_evidence` required; EN/HI/BN & Banglish/Hinglish idiom coverage.                                                                                            |
| `Prioritizer`           | Gemini LLM + Deterministic |       `v2.3.0` | `v1.0.0`, `v2.0.0`, `v2.2.0`           | `src/server/prompts/v1/prioritizer.ts` | Immediate `PrioritizerOutputSchema` Zod validation with deterministic fallback, negated-injury guard, Hospital-Road landmark disambiguation, and plain-language reason on every card.                                                     |
| `Auditor`               | Deterministic              |       `v2.3.0` | `v1.0.0`, `v2.0.0`, `v2.1.0`, `v2.2.0` | `src/server/prompts/v1/auditor.ts`     | Strict verbatim evidence spans (zero fuzzy token-overlap loophole), independent deterministic life-safety floor vs suspicion ceiling, local EN/HI/BN gazetteer-only coordinates, Indic/ASCII headcount & clinical injury/resource checks. |
| `Deduper`               | Deterministic              |       `v2.3.0` | `v1.0.0`, `v2.0.0`, `v2.2.0`           | `src/server/prompts/v1/deduper.ts`     | Verified-coordinate Haversine spatial gate (`<= 1.5 km`) & tight `90 min` window; hard refusal to merge unlocated, unverified-coordinate, cross-hazard, resolved, or rejected clusters (0 / 3,000 unsafe merges).                         |
| `Planner`               | Deterministic              |       `v2.0.0` | `v1.0.0`                               | `src/server/prompts/v1/planner.ts`     | Ranks NDRF boats, trauma ambulances, and relief shelters with hard schema lock `suggestion_only: true`.                                                                                                                                   |
