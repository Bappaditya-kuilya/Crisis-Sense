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
    SecHeaders["Split Prod/Dev CSP - X-Request-Id - PII-Free JSON Logs<br/>Graceful SIGTERM/SIGINT Shutdown - /api/ready Probe"]
    RateLimits["Socket-IP LRU Rate Limiters<br/>120/m Triage & SMS - 30/m Chat & Maps - 60/m Ops"]
    SSEBus["Real-Time SSE Event Bus<br/>/api/events/stream (100-Client Cap)"]
    Routes["4 Domain Routers: healthAndEval - triage - operations - chatAndMaps"]
  end

  subgraph AI["Server-Only AI & Safety Core (Prompt Registry v2.2.0)"]
    Triage["7-Stage Zero-Hallucination Triage<br/>Guard -> Vision -> Extract -> Prioritize -> Auditor -> Deduper -> Planner"]
    Gazetteer["Local Gazetteer Only (src/server/geoGazetteer.ts)<br/>EN/HI/BN Native Scripts + Edit-Distance-1 Match - Unknown Stays Null"]
    Resilience["Circuit Breaker + Bounded LRU Cache<br/>+ Native EN/HI/BN Deterministic Offline Fallback"]
    CmdChat["CommandChat & Maps Grounding<br/>GEMINI_MODEL (default gemini-4-hydrogen)"]
  end

  subgraph Storage["Persistence & Telemetry"]
    SQLite["SQLite WAL Modular Repos<br/>incidentsRepo - operationsRepo - /tmp Fallback"]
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

## 2. 7-Stage Zero-Hallucination Triage Sequence

```mermaid
sequenceDiagram
  autonumber
  participant C as Citizen / Operator / Twilio SMS
  participant E as Express API
  participant G as 1. SecurityGuard@v2.2.0
  participant V as 2. Vision@v2.0.0
  participant X as 3. Extractor@v2.0.0
  participant P as 4. Prioritizer@v2.2.0
  participant A as 5. Auditor@v2.2.0
  participant D as 6. Deduper@v2.2.0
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
  E->>X: Extract strict JSON (language, location + evidence, people, injuries, needs)
  alt Gemini Available and Circuit Closed
    X-->>E: Structured extraction via GEMINI_MODEL (default gemini-4-hydrogen)
  else Quota 429 / Timeout / Circuit Open / Offline
    X-->>E: Native EN/HI/BN deterministic offline rule-engine fallback
  end
  E->>P: Score 0-100 (P0 Critical to P3 Low) with plain-language reason and negation/landmark guards
  E->>A: Verify verbatim location, Indic/ASCII headcount grounding, clinical injury and resource evidence, local gazetteer coords only
  E->>D: Compare against open active clusters (typo/cross-script aware; refuse unlocated, cross-hazard, resolved, or rejected merges)
  E->>PL: Rank suggestion-only response teams (suggestion_only=true, operator_approved=false)
  E->>DB: Persist cluster, masked raw_message, agent@version trace and publish SSE alert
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
  Pipeline["7-Stage Triage Pipeline<br/>Persists as SMS channel - Masks sender PII - Withholds unlocated SMS from map"]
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
    TEXT location_evidence "Verbatim substring proof"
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
    TEXT audit_json "Includes agent@version trace"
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

## 7. Prompt Registry (`v2.1.0`) — Active & Deprecated Versions

Exposed live via `GET /api/health` (`prompt_registry`) and rendered in the **Trust & Eval** panel (`TrustAnalyticsView.tsx`):

| Agent Module | Active Version | Deprecated Versions | Source Module | Key Guardrail |
|---|---:|---|---|---|
| `SecurityGuard` | `v2.1.0` | `v1.0.0`, `v2.0.0` | `src/server/security.ts` | EN/HI/BN injection corpus (24/24 blocked), role-spoof & `confidence:1` override blocking, PII/PAN redaction, 4-pass XSS stripping. |
| `VisionHazardInspector` | `v2.0.0` | `v1.0.0` | `src/server/orchestrator.ts` | Inspects field photos for physical hazards only; strictly forbidden from guessing geographic location. |
| `Extractor` | `v2.0.0` | `v1.0.0` | `src/server/prompts/v1/extractor.ts` | Strict Zod JSON extraction; verbatim `location_evidence` required; Banglish/Hinglish idiom coverage. |
| `Prioritizer` | `v2.0.0` | `v1.0.0` | `src/server/prompts/v1/prioritizer.ts` | P0–P3 scoring rubric with plain-language reason on every card; caps pranks & injections at `Low`. |
| `Auditor` | `v2.1.0` | `v1.0.0`, `v2.0.0` | `src/server/prompts/v1/auditor.ts` | Verbatim location substring gate, local gazetteer-only coordinates (edit-distance-1 typo tolerant), numeric headcount grounding (strips water depth, gate/ward/NH numbers, clock times; uses range upper bound). |
| `Deduper` | `v2.0.0` | `v1.0.0` | `src/server/prompts/v1/deduper.ts` | Hard refusal to merge unlocated reports, cross-hazard incidents, or zero-token-overlap towns (0 / 3,000 unsafe merges). |
| `Planner` | `v2.0.0` | `v1.0.0` | `src/server/prompts/v1/planner.ts` | Ranks NDRF boats, trauma ambulances, and relief shelters with hard schema lock `suggestion_only: true`. |
