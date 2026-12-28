# Tin Thimble — Architecture Notes & V1 → V2 Rationale

This document captures the key engineering decisions behind Tin Thimble's evolution from `v1.0.0` (Parent-Managed Call History) to `v2.0.0` (Child-Accessible Missed Calls).

---

## 1. Authoritative Single Call-Routing Gate
Every inbound call, outbound keypad/speed-dial call, and V2 missed-call callback routes through a single pure function: `evaluateCallRouting(input)` in `packages/core/src/routing.ts`.

Why this matters:
- **Zero drift between V1 and V2:** V2 callbacks cannot accidentally skip quiet-hours checks or revoked permissions because they call the exact same authorization gate as V1 outbound calls.
- **Deterministic testing:** `now: Date` is injected as a parameter instead of reading `new Date()` internally, making quiet-hours and timezone edge cases 100% deterministic.
- **Stale client protection:** `POST /api/v2/device/callbacks` accepts only `{ callId }`, resolves the target contact from the authoritative database `call_records` row, and checks live `contact_permissions` and `calling_hours_rules`. A device holding a 10-minute-old missed-call list is still blocked immediately if a parent revoked permission.

---

## 2. Historical Integrity vs. Live Display
`call_records` stores **both**:
- `contact_id` (foreign reference for live resolution)
- `caller_number` + `caller_name_snapshot` (immutable record at call time)

Trade-off:
- Renaming `"Grandma Rose"` to `"Nana Rose"` **never mutates** historical `call_records`. Parent call logs preserve what happened at the time (while optionally showing a `"now Nana Rose"` pill).
- Meanwhile, the V2 missed-call read model (`buildMissedCallGroups`) resolves the live contact name so the child hears `"Nana Rose called at 3:42"` — matching how their family currently refers to her.

---

## 3. Decoupling Contacts, Permissions, and Speed Dials
Instead of putting `is_approved` or `speed_dial_slot` columns directly on `contacts`:
- `contact_permissions` is keyed by `(device_id, contact_id)` so a family with two kids can approve a friend on one phone without approving them on the other.
- `speed_dial_assignments` is keyed by `(device_id, slot)` so temporarily revoking a contact's permission **does not wipe out** their physical speed-dial button assignment; restoring permission immediately restores the button.

---

## 4. Additive V2 Migration (`002_v2_missed_calls.sql`)
To guarantee zero breaking changes for existing V1 data and endpoints:
- V1 `call_records` was **not altered** (`ALTER TABLE` avoided entirely).
- Heard state lives in `missed_call_reviews (call_id, device_id, heard_at)` with a composite primary key for idempotent `ON CONFLICT DO NOTHING` writes.
- Instrumentation lives in an append-only `call_events` ledger (`missed_history_opened`, `missed_item_heard`, `voicemail_played`, `callback_requested`, `callback_connected`, `callback_blocked`), enabling parent visibility and callback-connect metrics without bloating `call_records`.

---

## 5. Voice-Ready `PhoneAction` Input Boundary
The V2 audio menu state machine (`reduceMissedCallMenu`) consumes a typed discriminated union:
```ts
export type PhoneAction =
  | { type: "OPEN_MISSED_CALLS" }
  | { type: "CALL_BACK_CURRENT" }
  | { type: "NEXT_CALLER" }
  | { type: "REPEAT_CURRENT" }
  | { type: "PLAY_VOICEMAIL_NOTE" }
  | { type: "HANG_UP" };
```
In V2, physical phone keys (`Thimble`, `1`, `2`, `3`, `4`, hang-up) map into `PhoneAction`s. Adding voice commands later ("Call Grandma back", "Next") requires only a speech-to-action adapter — zero changes to menu state transitions or authorization logic.

---

## 6. Stateless Lambda-Shaped Handlers & SQL Portability
- Each Fastify handler in `apps/api/src/app.ts` follows the stateless pattern `roleGuard -> validate -> load DB state -> call TinThimbleService -> persist -> respond`, mapping cleanly to AWS Lambda + API Gateway if deployed to serverless infrastructure.
- SQL migrations use standard ANSI/PostgreSQL-compatible DDL (`TEXT`, `INTEGER`, `CHECK`, `ON CONFLICT (...) DO UPDATE`), running locally against Node's built-in `node:sqlite` (`DatabaseSync`) with zero Docker setup.
