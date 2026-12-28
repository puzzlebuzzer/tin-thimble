# Tin Thimble

**[Try the Live Interactive Demo →](https://puzzlebuzzer.github.io/tin-thimble/)** | **[View the V1 → V2 Code Diff (`v1.0.0...v2.0.0`) →](https://github.com/puzzlebuzzer/tin-thimble/compare/v1.0.0...v2.0.0)**

> **Unofficial Independent Concept:** Tin Thimble is an independently designed and built portfolio prototype inspired by Tin Can's publicly advertised product philosophy. V1 (`v1.0.0`) models a baseline grounded in advertised capabilities; V2 (`v2.0.0`) proposes one way to evolve that baseline with child-accessible, screen-free missed calls.

Tin Thimble demonstrates three things in one repository:
1. **Product Thinking (Kid + Parent):** Calm, screen-free independence for kids paired with immediate, authoritative parental controls.
2. **System Evolution (`v1.0.0` → `v2.0.0`):** A clean Git tag progression adding child-accessible missed calls via additive SQL migrations, zero breaking changes to V1 endpoints/tables, and comprehensive regression tests.
3. **Production-Shaped TypeScript Architecture:** One pure TypeScript domain package (`packages/core`) powering both a Fastify + SQLite HTTP API (`apps/api`) and a zero-install live web experience (`apps/web`) with Web Speech API audio prompts.

---

## Architecture

```mermaid
flowchart TB
    Web["apps/web\nReact + TS + Web Speech API\n(Phone UI, Parent Companion, V1/V2 Scenarios)"]
    Core["packages/core\nPure TypeScript\n(Models, evaluateCallRouting, V2 Grouping & PhoneAction Reducer)"]
    API["apps/api\nFastify + TS + SQLite\n(Parent/Device Auth Guards + SQL Migrations 001 & 002)"]

    Web --> Core
    API --> Core
```

### Repository Layout
```text
tin-thimble/
├── packages/core/       # Pure TS domain models, routing gate, V2 missed-call reducer, tests
├── apps/api/            # Fastify HTTP API, 001 + 002 SQL migrations, SQLite repo, API tests
├── apps/web/            # Tactile Phone UI, Parent Companion App, V1/V2 switcher, guided scenarios
└── docs/
    ├── SPEC.md          # Product & technical specification
    └── ARCHITECTURE_NOTES.md
```

---

## Quick Start

Requires **Node.js 22.5+** (tested on Node 26 using built-in `node:sqlite` — zero native builds or Docker required).

```bash
npm install
npm run build
npm run typecheck
npm test
```

### Run the Interactive Web Demo
```bash
npm run dev:web
```
Open `http://localhost:5173`. Toggle between **V1 Baseline** and **V2 Missed Calls** or click any of the **5 Guided Demo Scenarios**:
1. **Grandma Called 3× (Voicemail)** — grouped spoken summary + voicemail playback (`Press 4`).
2. **Permission Revoked Callback** — live server-side re-authorization blocks stale callbacks immediately.
3. **Quiet Hours Block** — enforces calling windows while keeping `911` emergency bypass active.
4. **Renamed Contact Continuity** — V2 announces the current name while V1 `call_records` keep the immutable historical snapshot.
5. **Speed Dial 4: Meet Rowan** — a short spoken/captioned intro.

### Run the Fastify HTTP API Locally
```bash
npm run dev:api
```
API listens on `http://localhost:3001` with role guards (`x-role: parent` vs `x-role: device`).

### Static Deployment (Vercel / Netlify / GitHub Pages)
`apps/web` runs `packages/core` directly in the browser with no backend required:
```bash
npm run build
# Deploy apps/web/dist
```

---

## Git Evolution Story
- `v1.0.0` — V1 Baseline: Parent-managed contacts, permissions, speed dials, calling hours, `911` bypass, call logs, `001_v1_baseline.sql`.
- `v2.0.0` — V2 Evolution: Additive `002_v2_missed_calls.sql` (`call_events`, `missed_call_reviews`), grouped missed-call read model, voice-ready `PhoneAction` reducer, live callback re-authorization, and V1/V2 web demo.
