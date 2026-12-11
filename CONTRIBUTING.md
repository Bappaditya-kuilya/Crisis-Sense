# Contributing to CrisisSense

## Development setup

Requires Node.js 22+.

```bash
npm install        # use npm 10 if `npm ci` reports lockfile drift
cp .env.example .env   # set GEMINI_API_KEY (and optionally maps/operator keys)
npm run dev        # Express + Vite dev server on http://localhost:3000
```

## Checks (must all pass)

```bash
npm run lint         # strict TypeScript + ESLint (incl. React Compiler rules)
npm run format:check # Prettier
npm test             # node:test suite (132 tests, run serially — shared SQLite)
npm run build        # production Vite bundle
npm run eval -- --offline --split=heldout   # triage benchmark (54 cases)
npm run check        # lint + test + build in one go
```

CI (`.github/workflows/ci.yml`) runs the same gates plus an axe-core
accessibility audit on every push to `main`.

## Code standards

- **TypeScript strict mode is on** — no explicit `any`, no unused variables,
  no `@ts-ignore`. ESLint enforces this; don't add disable comments.
- **React Compiler clean**: refs are synced via `useLatestRef`/effects (never
  during render), prop-to-state sync uses render-phase adjustment, and
  `react-hooks` recommended-latest must report zero findings.
- **FFmpeg-free, framework-light**: prefer small pure utilities in `src/utils`
  (unit-tested) and focused hooks in `src/hooks` over logic inside components.
- **Server/client boundary**: `@google/genai` and secrets are server-only
  (`src/server/**`); the client talks to typed helpers in `src/lib/api.ts`.
- Format with Prettier (`npm run format`) before committing.

## Data & safety invariants

- AI output is suggestion-only: nothing auto-dispatches. Incident pins reach
  the map only after human verification (`isMapEligibleIncident` gate).
- PII is masked server-side before any model call; never log request bodies.
- The SQLite file lives under `data/` (gitignored) or `$DATA_DIR`.
