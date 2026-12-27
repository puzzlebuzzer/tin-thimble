# Tin Thimble — Product & Technical Specification (V1 → V2)

> [!NOTE]
> **Unofficial Independent Concept:** Tin Thimble is an independently designed and built portfolio prototype inspired by Tin Can's publicly advertised product philosophy. V1 models a baseline grounded in advertised capabilities; V2 proposes one way to evolve that baseline. Exact schemas, APIs, and UX are our own design decisions — not claims about Tin Can's internal implementation or current feature gaps.

---

## 1. Goals & Positioning

Tin Thimble demonstrates three things at once in a calm, screen-free, low-stimulation experience:

1. **Product Thinking (Kid + Parent at once):** Balancing a child's independence on a screen-free phone with authoritative, immediate parental control.
2. **System Evolution (V1 → V2):** Establishing a working baseline first (`v1.0.0`), then extending its existing call history and permission system (`v2.0.0`) with additive migrations, zero breaking changes, and comprehensive tests.
3. **Production-Shaped TypeScript Architecture:** Shared TypeScript domain models and call-routing rules powering both a real HTTP API with relational SQL migrations and a zero-install live web demo with spoken audio prompts.

---

## 2. Hybrid Architecture

```mermaid
flowchart TB
    subgraph Web["apps/web (React + TS + Web Speech API)"]
        PhoneUI["Tin Thimble Phone UI\n(Keypad, Speed Dials, Audio Prompts)"]
        ParentUI["Parent Companion View\n(Contacts, Permissions, Hours, Call Logs)"]
        SimUI["Simulation Controls\n(V1/V2 Toggle, Guided Scenarios)"]
    end

    subgraph Core["packages/core (Pure TypeScript)"]
        Models["Domain Models & Types\n(Contacts, Permissions, Calls, Events, PhoneAction)"]
        Router["Call-Routing & Authorization Gate\n(evaluateCallRouting, requestCallback)"]
        Missed["V2 Missed-Call Read Model\n& Audio Menu Reducer"]
    end

    subgraph API["apps/api (Fastify + TS + SQL)"]
        ParentRoutes["Parent API (/api/v1/parent/*)\nParent Auth Guard"]
        DeviceRoutes["Device API (/api/v1/device/*, /api/v2/device/*)\nDevice Auth Guard"]
        DB["Relational DB (SQLite locally,\nPostgreSQL-compatible SQL migrations)"]
    end

    PhoneUI --> Core
    ParentUI --> Core
    SimUI --> Core
    Web -. "Local API mode (HTTP)" .-> API
    ParentRoutes --> Core
    DeviceRoutes --> Core
    API --> DB
```

### Why this hybrid structure works
- **1-click live demo for reviewers:** When deployed statically (e.g., Vercel, Netlify, or GitHub Pages), `apps/web` runs `packages/core` directly through an in-browser repository adapter seeded with realistic family data. No login, no Docker, no backend cold start — a hiring manager can click a link and hear Tin Thimble work in 10 seconds.
- **Real backend credibility in the repo:** Locally (and in automated integration tests), `apps/api` runs Fastify endpoints with distinct **Parent vs. Device authorization headers**, PostgreSQL-compatible SQL migrations (`001_v1_baseline.sql`, `002_v2_missed_calls.sql`) executed against embedded SQLite (zero Docker needed), and Vitest integration suites.
- **Direct parallel to Tin Can's stack:** Each Fastify route handler follows the same stateless shape as an AWS Lambda handler (`authenticate → validate → load authoritative DB state → call core domain service → persist → respond`).

### Planned Repository Layout

```text
tin-thimble/
├── package.json                 # npm workspaces
├── README.md                    # Story, architecture, V1→V2 notes, how to run
├── docs/
│   └── ARCHITECTURE_NOTES.md    # Key trade-offs & V1→V2 migration rationale
├── packages/
│   └── core/                    # Pure TS domain models, routing, V2 reducer, unit tests
├── apps/
│   ├── api/                     # Fastify HTTP API, SQL migrations, repo layer, API tests
│   └── web/                     # React + TS phone, parent app, simulation panel, TTS audio
└── .github/                     # Optional CI running typecheck + vitest on push
```

---

## 3. V1 Specification — Parent-Managed Call History (Baseline)

### 3.1 Product Scope
Recreate a realistic baseline modeled on Tin Can's advertised capabilities:
- **Approved contacts only:** Parents add contacts and control whether each contact is `approved` or `blocked`. Only approved contacts can call in or out.
- **Speed dial (4 slots):** Parents assign approved contacts to 4 colored speed-dial buttons on the phone.
- **Calling hours:** Parents configure allowed calling windows (e.g., `07:00–20:00`, plus a toggle to enable/disable quiet hours immediately for testing).
- **Emergency calling:** Dialing `911` bypasses contact and calling-hours restrictions (simulated safely with a clear notice).
- **Call logs & voicemail metadata (Parent App only):** Every call attempt (answered, missed, blocked) is recorded with direction, contact, timestamp, duration, outcome, block reason, and optional lightweight voicemail metadata (`hasVoicemail`, `voicemailText`).
- **Child phone in V1:** Can pick up handset, press speed-dial buttons or dial a known number, answer simulated incoming calls, hang up, and toggle speakerphone. **No child-facing missed-call browser exists in V1** — missed calls are reviewed in the Parent Companion view.

### 3.2 Domain Models (`packages/core`)

```mermaid
erDiagram
    FAMILY ||--o{ DEVICE : owns
    FAMILY ||--o{ CONTACT : has
    DEVICE ||--o{ CONTACT_PERMISSION : governs
    CONTACT ||--o{ CONTACT_PERMISSION : subject_of
    DEVICE ||--o{ SPEED_DIAL_ASSIGNMENT : maps
    CONTACT ||--o{ SPEED_DIAL_ASSIGNMENT : assigned_to
    DEVICE ||--|| CALLING_HOURS_RULE : enforces
    DEVICE ||--o{ CALL_RECORD : logs
    CONTACT ||--o{ CALL_RECORD : referenced_by
    CALL_RECORD ||--o{ CALL_EVENT : "emits (V2)"
```

Key TypeScript types:
- `PermissionStatus = "approved" | "blocked"` (per-device, separate from `Contact` so multiple devices/kids in a family can have independent permissions)
- `CallDirection = "inbound" | "outbound"`
- `CallOutcome = "answered" | "missed" | "blocked"`
- `BlockReason = "contact_not_approved" | "permission_revoked" | "outside_calling_hours" | "device_inactive"`
- `Contact`: `{ id, familyId, name, phoneNumber, relationship?, createdAt, updatedAt }`
- `ContactPermission`: `{ id, deviceId, contactId, status, updatedBy, updatedAt }`
- `SpeedDialAssignment`: `{ deviceId, slot: 1 | 2 | 3 | 4, contactId }` — separated from `Contact` so revoking permission does **not** destroy the speed-dial slot or mutate the contact record.
- `CallingHoursRule`: `{ deviceId, enabled, startMinuteOfDay, endMinuteOfDay, timezone }`
- `CallRecord`: `{ id, deviceId, contactId: string | null, callerNumber, callerNameSnapshot, direction, outcome, blockReason: BlockReason | null, startedAt, durationSeconds, hasVoicemail, voicemailText: string | null }`

> [!IMPORTANT]
> **Historical Integrity Rule:** `CallRecord` stores both `contactId` (foreign reference for live lookup) and `callerNumber` + `callerNameSnapshot` (immutable record of who called at the time). Renaming a contact or revoking permission never mutates or deletes past call records.

### 3.3 Shared Call-Routing Service (V1)
A single authoritative function — `evaluateCallRouting(input)` — gates **every** inbound and outbound call:
1. If outbound target is `911` → allow immediately (`emergency: true`).
2. Verify device is active; otherwise block (`device_inactive`).
3. Look up authoritative `Contact` and `ContactPermission` for `(deviceId, phoneNumber)` — never trust client-supplied permission flags.
4. If no contact exists → block (`contact_not_approved`).
5. If `permission.status !== "approved"` → block (`permission_revoked`).
6. Check `CallingHoursRule` against current clock (injectable `now` for deterministic tests & simulation time controls) → if outside window, block (`outside_calling_hours`).
7. Otherwise → allow.

Every evaluated call persists a `CallRecord` reflecting `answered`, `missed`, or `blocked` (with `blockReason`).

### 3.4 V1 API Endpoints & Auth Boundaries

| Role / Guard | Method & Path | Purpose |
|---|---|---|
| Parent (`x-role: parent`) | `GET /api/v1/parent/devices/:id/overview` | Contacts, permissions, speed dials, calling hours |
| Parent | `POST /api/v1/parent/contacts` | Add contact + initial permission |
| Parent | `PATCH /api/v1/parent/contacts/:id` | Rename contact (tests historical snapshot vs. live display) |
| Parent | `PUT /api/v1/parent/devices/:id/permissions/:contactId` | Approve or revoke (`blocked`) immediately |
| Parent | `PUT /api/v1/parent/devices/:id/speed-dials/:slot` | Assign or clear speed-dial slot `1–4` |
| Parent | `PUT /api/v1/parent/devices/:id/calling-hours` | Update calling-hours rule |
| Parent | `GET /api/v1/parent/devices/:id/calls` | Full call log (filterable by missed calls) |
| Device (`x-role: device`) | `POST /api/v1/device/calls/outbound` | Place call via keypad or speed dial (gated by routing service) |
| Device / Simulator | `POST /api/v1/device/calls/inbound` | Simulate incoming call (gated by routing service; can ring, be answered, or go missed + optional voicemail note) |

**Auth boundary verified by test:** A `device`-authenticated request to `/api/v1/parent/...` returns `403 Forbidden`.

### 3.5 V1 Acceptance Criteria & Tests
- Only approved contacts can call in or out; unapproved/revoked contacts are blocked and logged.
- Calls outside configured calling hours are blocked (except `911`).
- Revoking a contact's permission preserves their speed-dial slot and historical `CallRecord`s, while immediately blocking new calls.
- Missed inbound calls from approved contacts appear in the Parent Companion call log (with optional voicemail tag).
- Device role cannot read parent call logs (`403`).

---

## 4. V2 Specification — Child-Accessible Missed Calls (Evolution)

### 4.1 What Changes vs. What Stays Unchanged
- **Unchanged:** All V1 tables, V1 `call_records` rows, V1 parent API endpoints, and the shared call-routing gate continue working identically.
- **Added in V2:**
  1. **Additive SQL migration (`002_v2_missed_calls.sql`)**:
     - `call_events` — append-only instrumentation & audit ledger (`id, call_id, device_id, event_type, metadata_json, occurred_at`).
     - `missed_call_reviews` — tracks which missed `call_record` IDs the child has already heard (`call_id, device_id, heard_at`) without altering the V1 `call_records` table.
  2. **Missed-Call Read Model (`buildMissedCallGroups`)**:
     - Queries V1 `call_records` where `direction = 'inbound' AND outcome = 'missed'`.
     - **Groups multiple missed calls by caller** (by `contactId` when present, falling back to `callerNumber`), ordered by most recent missed call first.
     - Resolves the **current** contact name when the contact has been renamed (falling back to `callerNameSnapshot`).
     - Tracks `callCount`, `latestCallId`, `latestCalledAt`, `unheardCount`, `hasVoicemail`, `latestVoicemailText`, and `callIds[]`.
     - Keeps revoked contacts in the missed-call history so the child receives a calm, clear explanation if they attempt a callback — while still re-checking live permissions server-side.
  3. **Typed `PhoneAction` Input Boundary** (voice-ready architecture):
     ```ts
     export type PhoneAction =
       | { type: "OPEN_MISSED_CALLS" }
       | { type: "CALL_BACK_CURRENT" }
       | { type: "NEXT_CALLER" }
       | { type: "REPEAT_CURRENT" }
       | { type: "PLAY_VOICEMAIL_NOTE" }
       | { type: "HANG_UP" };
     ```
     In V2, physical phone buttons map cleanly into `PhoneAction`s. Future speech recognition can dispatch the exact same actions without touching menu state or authorization logic.

### 4.2 Child Screen-Free Interaction Flow (V2)

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> AnnouncingSummary : Press Thimble/Missed Button\n(OPEN_MISSED_CALLS)
    AnnouncingSummary --> Idle : No missed calls\n("No missed calls right now.")
    AnnouncingSummary --> ReviewingCaller : Has missed calls\n(Announce caller #1)
    ReviewingCaller --> ReviewingCaller : Press 2 (NEXT_CALLER)\nor Press 3 (REPEAT_CURRENT)\nor Press 4 (PLAY_VOICEMAIL_NOTE)
    ReviewingCaller --> RequestingCallback : Press 1 (CALL_BACK_CURRENT)
    RequestingCallback --> Connected : Server authorizes\n(callback_connected)
    RequestingCallback --> ReviewingCaller : Server blocks\n(calm spoken reason +\ncallback_blocked)
    ReviewingCaller --> Idle : Hang up (HANG_UP)
    Connected --> Idle : Hang up
```

#### Keypad & Spoken Prompt Design (Calm, Concise, Non-Repetitive)
- **Visual cue (screen-free):** A gentle amber indicator dot next to the **Thimble / Missed Calls** button glows softly when `unheardCount > 0` (no flashing, no badges with red urgency counters).
- **Audio playback:** Uses browser **Web Speech API (`speechSynthesis`)** with a subtle, readable live caption bar in the demo pane so muted reviewers can still follow every spoken word.
- **Handset vs. Speakerphone:** Picking up the handset (or pressing the Missed Calls button while on speakerphone) plays prompts privately by default; a Speaker toggle lets the child share playback aloud.
- **Concise prompts (instructions spoken once on entry, abbreviated on subsequent items):**
  - *Entry with 1 caller (1 call):* `"Grandma called at 3:42. Press 1 to call back, or hang up when you're done."`
  - *Entry with repeated calls + voicemail:* `"You have 2 people who called. Grandma called 3 times, last at 3:42, and left a message. Press 1 to call back, 2 for next, 3 to repeat, or 4 to hear the message."`
  - *Next caller (abbreviated — avoids nagging):* `"Sam called at 2:15. Press 1 to call back, or 2 for next."`
  - *Callback blocked (permission revoked):* `"You can't call Grandma right now. Ask a grown-up if you'd like to call her."`
  - *Callback blocked (quiet hours):* `"It's quiet time right now. Try again during calling hours."`
  - *No missed calls:* `"No missed calls right now."`

### 4.3 V2 API Endpoints

| Role / Guard | Method & Path | Purpose |
|---|---|---|
| Device (`x-role: device`) | `GET /api/v2/device/missed-calls` | Grouped missed-call summary for the child's phone (no admin data, no raw phone numbers exposed to UI unnecessarily) |
| Device | `POST /api/v2/device/missed-calls/mark-heard` | Marks a caller group's missed calls as heard + logs `missed_item_heard` |
| Device | `POST /api/v2/device/callbacks` | Accepts `{ callId }` (never `{ allowed: true }`), re-verifies **live** permissions & calling hours via `evaluateCallRouting`, logs `callback_requested` + `callback_connected` or `callback_blocked`, and returns spoken outcome |
| Parent (`x-role: parent`) | `GET /api/v2/parent/devices/:id/events` | Structured event stream + lightweight metrics (missed-history opens, callback attempts, connect rate, blocked count) |

> [!TIP]
> **Key Architectural Invariant:** `POST /api/v2/device/callbacks` resolves the target from the stored `CallRecord`, then runs the **live** `evaluateCallRouting` check against current `contact_permissions` and `calling_hours`. Even if the phone UI holds a stale list from 10 minutes ago, a revoked permission takes effect immediately.

### 4.4 V2 Acceptance Criteria & Edge-Case Tests
1. **Backward compatibility:** Seeded V1 `call_records` work seamlessly in V2 missed-call queries and V1 parent call logs without data loss.
2. **Multiple & repeated callers:** 3 missed calls from Grandma + 1 from Sam produce 2 spoken groups (with `callCount: 3` and `callCount: 1`), while the Parent Companion view still shows all 4 individual call records.
3. **Revoked permission at callback time:** Missed call from approved Grandma → parent revokes Grandma → child presses `1` to call back → server returns `blocked` (`permission_revoked`), emits `callback_blocked`, and phone speaks the calm explanation. Restoring permission immediately allows the callback.
4. **Stale client state:** Direct callback API call referencing an old `callId` after permission revocation or quiet-hours activation is still rejected server-side.
5. **Renamed contact:** Parent renames `"Gram"` → `"Grandma Rose"` → V2 announces `"Grandma Rose"` while historical `callerNameSnapshot` remains preserved on the original `CallRecord`.
6. **Voicemail indicator:** Missed call with `hasVoicemail: true` announces `"and left a message"` and supports `PLAY_VOICEMAIL_NOTE`.
7. **Empty state & heard state:** Opening missed calls with 0 missed calls returns empty cleanly; reviewing a group marks it heard and turns off the indicator dot.
8. **Instrumentation:** Opening history, hearing an item, requesting a callback, blocking, and connecting each emit structured `CallEvent`s.

---

## 5. Interactive Web Experience & Demo Scenarios

### Visual Identity (Calm, Tactile, Screen-Free)
- **Tin Thimble** gets its own warm, cozy identity (not a clone of Tin Can's blue/green hardware) — e.g., warm cream/sage/terracotta tones, tactile soft-shadow physical buttons, a classic coiled cord illustration, and zero flashy animations or notification badges.
- **Two-column desktop layout (responsive on mobile):**
  - **Left: The Tin Thimble Phone** — Handset pick-up/hang-up toggle, 4 colored speed-dial buttons, the **Thimble** button (V2 missed calls, with subtle amber indicator dot; visually disabled/absent in V1 mode so the V1→V2 difference is unmistakable), standard `1–9 / * / 0 / #` keypad, speaker toggle, and a calm live audio caption strip.
  - **Right: Parent Companion App** — Tabs for **Call Logs** (with missed-call filter & V2 event metrics), **Contacts & Permissions** (instant Approve / Revoke toggles + Rename + Speed-Dial assignment), and **Calling Hours**.
  - **Top/Bottom Bar: Simulation Controls (Collapsible)** — **V1 / V2 Mode Switch**, simulated clock override (to test quiet hours effortlessly), manual "Simulate Incoming Call" trigger (with optional voicemail text), and **1-click Guided Demo Scenarios**:
    1. *Grandma Called 3 Times (with Voicemail)*
    2. *Permission Changed (Revoke & Try Callback)*
    3. *Quiet Hours Block*
    4. *Renamed Contact Continuity*
    5. **Speed Dial 4: "Meet Rowan"** — a short, warm 20-second spoken/captioned intro connecting your engineering & calm-tech story to Tin Can.

---

## 6. Delivery Plan & Git Story

To make the repository itself tell a compelling engineering story:

1. **Workspace & Toolchain Setup:** Install Node.js (LTS) + Git, create `C:\Users\rowan\Projects\tin-thimble`, and initialize Git.
2. **Milestone 1 — V1 Baseline (`tag: v1.0.0`):**
   - Build `packages/core` V1 models & call-routing service + unit tests.
   - Build `apps/api` V1 Fastify server + `001_v1_baseline.sql` + API auth/routing tests.
   - Build `apps/web` V1 UI (Phone + Parent Companion App + Simulation Controls).
   - Verify all tests & builds pass; commit & tag `v1.0.0`.
3. **Milestone 2 — V2 Evolution (`tag: v2.0.0`):**
   - Add `002_v2_missed_calls.sql` migration (`call_events`, `missed_call_reviews`).
   - Add `packages/core` V2 missed-call grouping, `PhoneAction` reducer, callback authorization, and event instrumentation + full edge-case tests.
   - Add `apps/api` V2 device/parent endpoints + backward-compatibility & stale-client integration tests.
   - Add `apps/web` V2 Missed Calls button, Web Speech API audio prompts, V1/V2 comparison switcher, and 1-click guided scenarios.
   - Verify all tests & builds pass; commit & tag `v2.0.0`.
4. **Milestone 3 — Guided TypeScript Walkthrough & Polish:**
   - Walk through the TypeScript models, discriminated unions (`PhoneAction`, `CallOutcome`), routing logic, Fastify handlers, and SQL migrations using direct PHP/MySQL parallels so you own every line before applying.
   - Prepare static build for 1-click deployment (Vercel / GitHub Pages / Netlify) + polished `README.md`.
