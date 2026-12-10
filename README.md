# CrisisSense — Coastal Disaster Triage & Decision-Support Command Center

[![CrisisSense CI](https://github.com/Bappaditya-kuilya/Crisis-Sense/actions/workflows/ci.yml/badge.svg)](https://github.com/Bappaditya-kuilya/Crisis-Sense/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Multilingual (English, Hindi, Bengali) emergency intake triage, verified-only mapping, offline SMS gateway, and human-in-the-loop response staging for coastal cyclone and flood operations in Purba Medinipur, West Bengal.

> **Decision-Support Prototype Notice:** CrisisSense is an engineering prototype, **not** an official emergency dispatch service. Every AI urgency ranking and suggested rescue plan is strictly suggestion-only and requires human verification. For real emergencies in India, call **112**, **1070**, or **108**.

## Quickstart

```bash
npm ci && npm run dev             # Control Room: http://localhost:3000 | Citizen SOS: http://localhost:3000/?mode=sos
npm run check                     # TypeScript lint + 123 automated tests + code-split Vite build
npm run test:a11y                 # axe-core WCAG 2.1 Level A/AA audit across 4 views (0 violations)
npm run eval -- --offline --split=heldout   # Reproducible 54-case held-out benchmark (or --ai for live Gemini)
```

## 90-Second Judge Walkthrough

1. **0:00–0:25 · Offline SMS Demo (`/?mode=sos`):** Click **Citizen SOS Portal** (bottom-left sidebar) or open `/?mode=sos`. Toggle **Offline Outbox Mode**, send a compact keypad SMS (`SOS HALDIA P:6 INJ:Y NEED:BOAT`), verify it queues in `localStorage` with GSM-7 segment count and masked phone, then click **Restore Signal & Deliver All** to receive an XML-escaped TwiML receipt and push the alert live to the Control Room via SSE.
2. **0:25–0:45 · Ranked Queue, Audit Diffs & Human Verification:** Return to the Control Room (`/`). Notice the auto-seeded queue sorted `P0 Critical -> P3 Low` with an explainable reason on every card. Open any incident drawer to inspect `stage@version` trace entries, click **Edit** to save a change and view structured `before -> after` diffs, then test **Confirm**, **Resolve**, or **Reopen**.
3. **0:45–1:05 · Verified-Only Map & Simulate Night:** Open **Live Map** to see strictly human-confirmed local-gazetteer pins while unconfirmed and unlocated incidents stay in the **Withheld from Map** list until an operator clicks **Confirm**. Open **Simulate Night** and test **Play / Pause / Step / 1x–2x / Reset** live cyclone intake replay.
4. **1:05–1:30 · Trust & Eval Panel + Honest Fallback + Extras:** Open **Trust & Eval** to inspect the held-out/dev confusion matrix, per-language accuracy, and active + deprecated **Prompt Registry (`v2.3.0`)**. Toggle **Force Offline Fallback** under **Extras -> Settings** to verify the honest fallback banner appears whenever Gemini is off.

## Measured Evaluation & Safety Metrics (`v2.3.0`)

All metrics below come directly from running `npm run eval`, `npm test`, and `npm run test:a11y` under recorded `benchmark_config` (`prompt_release: v2.3.0`, `strict_verbatim_grounding: true`, `life_safety_floor: true`, `dedupe: 90m / 1.5km` — full logs in [`docs/EVALUATION.md`](./docs/EVALUATION.md)):

| Metric                                           | Measured Result                                                                              | Scope / Proof                                                                                                                                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Urgency accuracy (Held-Out, `n = 54`)**        | **100.0%** pure-live (`50/50`) + `4/4` fallback · **100.0%** offline (`54/54`)               | Live: `GEMINI_MODEL=gemini-3.5-flash-lite` (50 live + 4 fallback reported separately); Offline all 104: `100.0%` (`104/104`)                                                                |
| **Critical recall / precision (Held-Out)**       | **100.0% / 100.0%** live+fallback · **100.0% / 100.0%** offline                              | Deterministic life-safety floor active (`data/eval-heldout.json`, `n = 54`)                                                                                                                 |
| **Post-audit grounding errors**                  | **0 / 97 claims (0.0%)** live · **0 / 97 (0.0%)** offline                                    | Strict verbatim span check (`0 / 188` across all 104 cases, `src/server/prompts/v1/auditor.ts`)                                                                                             |
| **Unsafe dedup merges**                          | **0 / 3,000 pairs**                                                                          | Verified coordinates (`<= 1.5 km` Haversine) & `90 min` window; unlocated/cross-hazard/resolved refused (`tests/deduperStress.test.ts`, `tests/v23SafetyHardening.test.ts`)                 |
| **Human-gated Verified-Only Map**                | **0 auto-pinned AI reports**                                                                 | Every newly triaged incident persists `location_verified: false` & `lat/lng: null` until operator `confirm`/`edit` (`isMapEligibleIncident`, `tests/v24ComplianceHardening.test.ts`)        |
| **Multilingual injections, auth & nonce CSP**    | **24 / 24 + NFKC blocked**; nonce CSP; Cloud Run `trust proxy` + optional `OPERATOR_API_KEY` | Zero `'unsafe-inline'` in prod `script-src`; single-hop proxy rate limiting; constant-time operator write guard (`tests/securityHardening.test.ts`, `tests/v24ComplianceHardening.test.ts`) |
| **`axe-core` WCAG 2.1 A/AA & Bundle Efficiency** | **0 violations across 4 views** · **219 kB (`57 kB` gzip)** main JS entry                    | Lazy-loaded routes/modals + vendor chunk splitting (`App.tsx` slimmed from 1,114 to ~450 lines via `useControlRoomData`, `useOperatorAuth`, `useSimulationReplay`, `ActiveWorkspace`)       |
| **Automated tests & lockfile CI**                | **123 / 123 passing** (`29` test files) · `npm ci` + DB-hygiene gate                         | Deterministic `package-lock.json`, `npm run lint` (strict `tsc` + ESLint) + Prettier check + `npm test` + Vite build in CI                                                                  |

## Requirement Coverage Matrix

|   # | Requirement                                                                       | Implementation                                                                                                        | Test File                                                                                                        |
| --: | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
|   1 | Immediate Zod schema-validated extraction (single & bulk)                         | `src/server/prompts/v1/extractor.ts`, `src/server/orchestrator.ts`                                                    | `tests/v23SafetyHardening.test.ts`, `tests/schema.test.ts`, `tests/api.test.ts`                                  |
|   2 | Priority queue with reason on every card                                          | `src/components/IncidentQueue.tsx`, `src/server/prompts/v1/prioritizer.ts`                                            | `tests/queueLayout.test.ts`, `tests/fallback.test.ts`                                                            |
|   3 | Needs-human-verification (Confirm / Edit / Reject / Resolve / Reopen)             | `src/components/IncidentDetailDrawer.tsx`, `src/server/db/incidentsRepo.ts`                                           | `tests/operatorAuditDiff.test.ts`, `tests/api.test.ts`                                                           |
|   4 | 7-stage hybrid pipeline with versioned prompts & deprecated history               | `src/server/prompts/registry.ts`, `src/components/TrustAnalyticsView.tsx`                                             | `tests/operatorAuditDiff.test.ts`, `tests/api.test.ts`                                                           |
|   5 | Spatial Haversine (`<= 1.5 km`) & `90 min` location-gated dedup                   | `src/server/prompts/v1/deduper.ts`                                                                                    | `tests/v23SafetyHardening.test.ts`, `tests/deduperStress.test.ts`                                                |
|   6 | Suggestion-only resource planning (no automated dispatch)                         | `src/server/prompts/v1/planner.ts`, `src/types/incident.ts`                                                           | `tests/schema.test.ts`, `tests/reliefResources.test.ts`                                                          |
|   7 | Graceful fallback on API failure & honest fallback banner                         | `src/server/circuitBreaker.ts`, `src/server/fallbackTriage.ts`, `src/App.tsx`                                         | `tests/circuitBreaker.test.ts`, `tests/fallback.test.ts`                                                         |
|   8 | Simulate Night replay (auto-seeded + Play/Pause/Step/Speed/Reset)                 | `src/components/SimulationView.tsx`, `data/simulate-night.json`                                                       | `tests/goldenNight.test.ts`, `tests/api.test.ts`                                                                 |
|   9 | Trust panel with measured dev/held-out accuracy & benchmark config                | `src/server/evaluator.ts`, `src/components/TrustAnalyticsView.tsx`                                                    | `tests/v23SafetyHardening.test.ts`, `scripts/run-eval.ts`                                                        |
|  10 | Hindi / Bengali UI and voice input                                                | `src/i18n/translations.ts`, `src/components/IntakeWorkbench.tsx`                                                      | `tests/hygiene.test.ts`, `tests/audioWaveform.test.ts`                                                           |
|  11 | Human-verified-only map & local gazetteer-only coordinates                        | `src/types/incident.ts` (`isMapEligibleIncident`), `src/server/db/incidentsRepo.ts`, `src/components/VerifiedMap.tsx` | `tests/v24ComplianceHardening.test.ts`, `tests/gazetteer.test.ts`                                                |
|  12 | Strict verbatim grounding, numeric scrubbing & life-safety floor                  | `src/server/prompts/v1/auditor.ts`                                                                                    | `tests/v23SafetyHardening.test.ts`, `tests/auditorNumeric.test.ts`                                               |
|  13 | No keys in client or repo & optional `OPERATOR_API_KEY` write guard               | `src/server/geminiClient.ts`, `src/server/operatorAuth.ts`, `.github/workflows/ci.yml`                                | `tests/hygiene.test.ts`, `tests/v24ComplianceHardening.test.ts`                                                  |
|  14 | Prompt injection (EN/HI/BN + suspicion ceiling), Cloud Run rate limit & nonce CSP | `src/server/security.ts`, `src/server/csp.ts`, `server.ts`                                                            | `tests/multilingualInjection.test.ts`, `tests/securityHardening.test.ts`, `tests/v24ComplianceHardening.test.ts` |
|  15 | PII masking (phones, Indic digits, UPI, IFSC, PAN, Aadhaar, URL, names)           | `src/server/security.ts`, `src/utils/smsGateway.ts`                                                                   | `tests/pii.test.ts`, `tests/securityHardening.test.ts`, `tests/v22Hardening.test.ts`                             |
|  16 | Automated tests, deterministic `npm ci` & keyless WIF deploy                      | `.github/workflows/ci.yml`, `package-lock.json`, `Dockerfile`                                                         | `tests/*.test.ts` (`123/123`), `tests/hygiene.test.ts`                                                           |
|  17 | Accessibility (WCAG 2.1 Level A/AA across 4 views)                                | `src/hooks/useModalFocusTrap.ts`, `scripts/run-axe.mjs`                                                               | `tests/accessibility.test.ts`, `npm run test:a11y`                                                               |
|  18 | Visible decision-support disclaimer                                               | `src/App.tsx`, `src/components/CitizenSosPortal.tsx`                                                                  | `tests/accessibility.test.ts`, `tests/smsGateway.test.ts`                                                        |

## Documentation

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Mermaid topology, modular route layer (`src/server/routes/`), 7-stage hybrid pipeline (`v2.3.0`), circuit breaker, offline SMS gateway & atomic SQLite schemas.
- [`docs/API.md`](./docs/API.md) — Complete REST, readiness (`/api/ready`), SSE, and Twilio SMS webhook reference.
- [`docs/EVALUATION.md`](./docs/EVALUATION.md) — 104-case dev/held-out split methodology, recorded `benchmark_config`, live vs offline confusion matrices, per-language breakdown, and full mismatch logs.
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) — Cloud Run `--min-instances 1 --max-instances 1`, Docker `HEALTHCHECK`, `/api/ready`, graceful shutdown, keyless WIF setup, and Firebase config audit.
- [`SECURITY.md`](./SECURITY.md) — Security posture, CSP, socket-IP LRU rate limits, and threat model.
- [`LICENSE`](./LICENSE) — MIT License.
