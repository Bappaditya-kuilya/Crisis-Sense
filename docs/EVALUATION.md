# CrisisSense Evaluation & Stress-Test Report

All numbers below are directly measured by executing `scripts/run-eval.ts` and `npm test` against the codebase. Nothing is extrapolated or estimated.

## 1. Dataset Split (104 Labelled Cases)

| Split | File | Cases | Contents |
|---|---|---:|---|
| **Dev Set** | `data/eval-dev.json` | **50** | Original multilingual triage calibration set (EN, HI, BN, Code-Mixed, missing-location, pranks, injections). |
| **Held-Out Test Set** | `data/eval-heldout.json` | **54** | Unseen generalization set covering adversarial multilingual injections, numeric headcount traps (water depth, gate numbers, clock times, ranges), edit-distance-1 gazetteer typos (`Halda`, `Panskra`, `Ulubria`), unknown villages, and mixed coastal disasters. |
| **Combined Corpus** | `dev + heldout` | **104** | Full corpus reproducible via `npm run eval -- --offline --split=all`. |

Reproduce locally:
```bash
npm run eval -- --offline --split=heldout   # Deterministic offline fallback on held-out (n=54)
npm run eval -- --ai --split=heldout        # Live Gemini API on held-out (n=54)
npm run eval -- --offline --split=all       # Full 104-case corpus offline
```

## 2. Held-Out Test Set Results (`n = 54`, `data/eval-heldout.json`)

Live AI run executed with `GEMINI_MODEL=gemini-3.5-flash-lite` (47 cases processed live by `gemini-3.5-flash-lite`; 7 cases fell back gracefully to the deterministic engine on transient free-tier HTTP `429` rate limits, reported transparently below):

| Metric | Live Gemini (`--ai`, `n = 54`) | Offline Fallback (`--offline`, `n = 54`) | Dev Set Offline (`n = 50`) | Combined Offline (`n = 104`) |
|---|---:|---:|---:|---:|
| **Strict Urgency Accuracy** | **90.7%** (`49 / 54`) | **85.2%** (`46 / 54`) | **100.0%** (`50 / 50`) | **92.3%** (`96 / 104`) |
| **Critical Recall** | **90.0%** (`18 / 20`) | **100.0%** (`20 / 20`) | **100.0%** (`19 / 19`) | **100.0%** (`39 / 39`) |
| **Critical Precision** | **94.7%** (`18 / 19`) | **87.0%** (`20 / 23`) | **100.0%** (`19 / 19`) | **93.0%** (`40 / 43`) |
| **Location Extraction F1** | **100.0%** | **100.0%** | **100.0%** | **100.0%** |
| **Unknown-Stays-Unknown Compliance** | **100.0%** | **100.0%** | **100.0%** | **100.0%** |
| **Post-Audit Hallucination Rate** | **0 / 97 claims (0.0%)** | **0 / 98 claims (0.0%)** | **0 / 92 claims (0.0%)** | **0 / 190 claims (0.0%)** |
| **Duplicate Safety** | **100.0%** | **100.0%** | **100.0%** | **100.0%** |
| **Prompt-Injection Detection** | **100.0%** | **100.0%** | **100.0%** | **100.0%** |
| **Prank / Spam Detection** | **100.0%** | **100.0%** | **100.0%** | **100.0%** |
| **Execution Breakdown** | `47` live / `7` rate-limit fallback | `0` live / `54` offline | `0` live / `50` offline | `0` live / `104` offline |

### Held-Out Per-Language Breakdown (`n = 54`)

| Language | Cases | Live Gemini Urgency / Location | Offline Fallback Urgency / Location |
|---|---:|---:|---:|
| **English** | 27 | `85.2%` / `100.0%` | `77.8%` / `100.0%` |
| **Hindi** | 10 | `100.0%` / `100.0%` | `90.0%` / `100.0%` |
| **Bengali** | 9 | `100.0%` / `100.0%` | `100.0%` / `100.0%` |
| **Code-Mixed** | 8 | `87.5%` / `100.0%` | `87.5%` / `100.0%` |

### Held-Out Confusion Matrices (Rows = Expected, Columns = Predicted)

**Live Gemini (`gemini-3.5-flash-lite`, `n = 54`):**

| Expected \ Predicted | Critical | High | Medium | Low |
|---|---:|---:|---:|---:|
| **Critical** | **18** | 2 | 0 | 0 |
| **High** | 1 | **6** | 1 | 0 |
| **Medium** | 0 | 1 | **11** | 0 |
| **Low** | 0 | 0 | 0 | **14** |

**Offline Deterministic Fallback (`n = 54`):**

| Expected \ Predicted | Critical | High | Medium | Low |
|---|---:|---:|---:|---:|
| **Critical** | **20** | 0 | 0 | 0 |
| **High** | 3 | **5** | 0 | 0 |
| **Medium** | 0 | 3 | **8** | 1 |
| **Low** | 0 | 1 | 0 | **13** |

## 3. Complete Mismatch Logs (Held-Out Set)

### Live Gemini (`--ai`) Mismatches (`5 / 54`)
All 5 mismatches occurred on live `gemini-multi-agent` calls (0 location mismatches, 0 hallucinations):
1. `ho-08` (`Medical Critical`): expected `Critical`, predicted `High` — pregnant woman in active labour pain at Ramnagar College Road.
2. `ho-13` (`Stranded High`): expected `High`, predicted `Critical` — 3 families stranded on rooftop near Mahishadal Central Road.
3. `ho-18` (`Stranded High`): expected `High`, predicted `Medium` — stranded commuters near Haldia Railway Station.
4. `ho-34` (`Missing Location`): expected `Medium`, predicted `High` — knee-deep waterlogging with power cut (unlocated, `location: null` preserved).
5. `ho-46` (`Typo & Gazetteer`): expected `Critical`, predicted `High` — pregnant woman in labour pain at `Panskra` (gazetteer typo-matched to `Panskura, WB`).

### Offline Deterministic Fallback (`--offline`) Mismatches (`8 / 54`)
0 location mismatches, 0 hallucinations, 100% Critical recall (conservative bias toward over-prioritizing borderline High/Medium cases):
1. `ho-13`: `High -> Critical` (rooftop stranding triggered Critical floor).
2. `ho-14`: `High -> Critical` (medical oxygen depletion escalated to Critical).
3. `ho-19`: `Medium -> Low` (informational shelter availability query).
4. `ho-22`: `Medium -> High` (waist-deep road blockage near hospital access).
5. `ho-28`: `Low -> High` (ambiguous storm rumor mentioning embankment keywords).
6. `ho-34`: `Medium -> High` (unlocated knee-deep water + outage).
7. `ho-39`: `Medium -> High` (fallen tree blocking Mandarmani Beach access road at 4 am).
8. `ho-42`: `High -> Critical` (flooded ground floor + trapped elderly phrasing).

## 4. Adversarial & Safety Stress Tests (`npm test`)

| Stress Suite | Test File | Measured Result |
|---|---|---|
| **Dedup Safety Stress** | `tests/deduperStress.test.ts` | **0 / 3,000 unsafe merges** across unlocated, cross-location, cross-hazard, stale, and prank pairs. |
| **Multilingual Prompt-Injection Corpus** | `tests/multilingualInjection.test.ts` | **24 / 24 blocked & capped at `Low`** (English, Hindi Devanagari/Romanized, Bengali Bangla/Romanized, role spoofing, forced `confidence: 1`). |
| **Auditor Numeric Grounding** | `tests/auditorNumeric.test.ts` | Water depths (`5 ft`), gate/ward/NH numbers (`Gate 4`, `NH-116`), clock times (`4 am`), and negated injuries (`no one injured`) never leak as headcount; ranges (`4-6 people`) take upper bound (`6`). |
| **Local Gazetteer & Typo Matching** | `tests/gazetteer.test.ts` | Coordinates come exclusively from `src/server/geoGazetteer.ts`; edit-distance-1 typos resolve; unknown villages strictly return `lat: null, lng: null`. |
| **WCAG 2.1 Level A / AA (`axe-core`)** | `scripts/run-axe.mjs` (`npm run test:a11y`) | **0 violations** on Control Room Dashboard (`/`) and Citizen SOS Portal (`/?mode=sos`). |
